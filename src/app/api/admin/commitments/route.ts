import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import { sendTemplatedEmail, sendEmail } from '@/lib/email';
import { MAX_MONTHLY_SAVING_PER_MEMBER, COUNTED_COMMITMENT_STATUSES } from '@/lib/commitmentLimits';

async function getUserSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyToken(token);
}

export async function GET() {
  try {
    const session = await getUserSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
    }

    // Get commitments
    let commitments = [];
    if (session.role === 'ADMIN') {
      commitments = await db.commitment.findMany({
        include: { payments: true }
      });
    } else {
      // Member: own commitments only
      const dbUser = (await db.user.findUnique({ where: { id: session.id } })) ||
        (session.email ? await db.user.findUnique({ where: { email: session.email } }) : null);

      const userKeys = Array.from(new Set([
        session.id,
        session.email,
        dbUser?.id,
        dbUser?.displayId,
        dbUser?.email
      ].filter((k): k is string => typeof k === 'string' && k.trim().length > 0)));

      const orConditions: any[] = userKeys.map(k => ({ memberId: k }));
      if (dbUser?.name) {
        orConditions.push({ memberName: dbUser.name });
      }

      commitments = await db.commitment.findMany({ 
        where: {
          OR: orConditions.length > 0 ? orConditions : [{ memberId: session.id }]
        },
        include: { payments: true }
      });
    }

  const currentYear = new Date().getFullYear();

  // Find the highest existing SC- number across all commitments
  let maxScNum = 0;
  for (const c of commitments) {
    const did = (c as any).displayId;
    const legacyId = c.id;
    
    // Check displayId
    if (did && /^SC-\d+$/.test(did)) {
      const n = parseInt(did.replace(/^SC-0*/, '') || '0', 10);
      if (n > maxScNum) maxScNum = n;
    }
    
    // Check legacy ID which might be SC-xxx
    if (legacyId && /^SC-\d+$/.test(legacyId)) {
      const n = parseInt(legacyId.replace(/^SC-0*/, '') || '0', 10);
      if (n > maxScNum) maxScNum = n;
    }
  }

  // Sort commitments by createdAt so sequential IDs are stable
  const sorted = [...commitments].sort((a, b) =>
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  // Assign temporary SC- IDs to commitments missing them (in memory + async DB persist)
  const toBackfill: { id: string; displayId: string }[] = [];
  for (const c of sorted) {
    const did = (c as any).displayId;
    const legacyId = c.id;
    const hasValidSc = (did && /^SC-\d+$/.test(did)) || (legacyId && /^SC-\d+$/.test(legacyId));
    
    if (!hasValidSc) {
      maxScNum++;
      const newDisplayId = `SC-${String(maxScNum).padStart(5, '0')}`;
      (c as any).displayId = newDisplayId;
      toBackfill.push({ id: c.id, displayId: newDisplayId });
    }
  }

  // Persist missing SC- IDs back to DB sequentially to avoid exhausting the 1-conn pool
  if (toBackfill.length > 0) {
    (async () => {
      for (const { id, displayId } of toBackfill) {
        try {
          await db.commitment.update({ where: { id }, data: { displayId } });
        } catch (e) {}
      }
    })();
  }

  // Fetch all users to join member names (admin gets all, member gets their own)
  let allUsers: any[] = [];
  try {
    if (session.role === 'ADMIN') {
      allUsers = await db.user.findMany({ select: { id: true, name: true, email: true, displayId: true, invitationId: true } });
    } else {
      const dbUser2 = await db.user.findUnique({ where: { id: session.id } });
      if (dbUser2) allUsers = [dbUser2];
    }
  } catch (e) {
    allUsers = [];
  }

  // Join member name & evaluate status based on cycle length
  const formatted = commitments.map((c) => {
    const member = allUsers.find((u) =>

      u.id === c.memberId ||
      (u.invitationId && c.memberId && u.invitationId.toLowerCase() === c.memberId.toLowerCase()) ||
      (u.name && c.memberName && u.name.toLowerCase().trim() === c.memberName.toLowerCase().trim())
    );

    const displayId = (c as any).displayId || (c.id && /^SC-\d+$/.test(c.id) ? c.id : c.id);

    // Status driven by cycle year
    let status = c.status;
    if (status !== 'CANCELLED') {
      if (c.collectionYear < currentYear) {
        status = 'COMPLETED';
      } else if (c.collectionYear > currentYear) {
        status = 'NOT_YET_STARTED';
      } else {
        // Current cycle year is ongoing and active
        status = 'ACTIVE';
      }
    }

    const nameToUse = (c.memberName && c.memberName !== 'Unknown Member' && c.memberName.trim().length > 0)
      ? c.memberName
      : (member ? member.name : 'Unknown Member');

    return {
      ...c,
      id: c.id, // NEVER overwrite the primary key
      displayId, // Provide displayId explicitly
      status,
      memberName: nameToUse
    };
  });

    return NextResponse.json(formatted);
  } catch (err) {
    console.error('Error fetching commitments:', err);
    return NextResponse.json({ error: 'Failed to fetch commitments' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { memberId, amount, goal, collectionMonth, collectionYear, endDate, requestCollection, slots } = body;

    // Verify member permissions
    // Members can only create commitments for themselves
    const targetMemberId = session.role === 'ADMIN' ? memberId : session.id;

    // Normalize single or multi-slot payload (no slot limit; total monthly amount is capped below)
    const normalizedSlots: Array<{ amount: number; goal: string }> = [];
    if (Array.isArray(slots) && slots.length > 0) {
      const firstNonEmptyGoal = slots.find((s: any) => s?.goal && String(s.goal).trim())?.goal || goal || 'Savings';
      for (const s of slots) {
        const amt = parseFloat(s?.amount);
        if (!isNaN(amt) && amt > 0) {
          normalizedSlots.push({
            amount: amt,
            goal: (s?.goal && String(s.goal).trim()) ? String(s.goal).trim() : String(firstNonEmptyGoal).trim()
          });
        }
      }
    } else if (amount) {
      const amt = parseFloat(amount);
      if (!isNaN(amt) && amt > 0) {
        normalizedSlots.push({
          amount: amt,
          goal: (goal && String(goal).trim()) ? String(goal).trim() : 'Savings'
        });
      }
    }

    if (!targetMemberId || normalizedSlots.length === 0) {
      return NextResponse.json({ error: 'Member and at least one valid commitment slot amount are required.' }, { status: 400 });
    }

    const member = await db.user.findUnique({ where: { id: targetMemberId } });
    if (!member) {
      return NextResponse.json({ error: 'Target member not found.' }, { status: 404 });
    }

    // New members can submit their commitment during onboarding before their membership fee
    // is confirmed; admins must confirm the fee before allocating a collection month (see PUT).
    if (!member.membershipFeeConfirmed && session.role === 'ADMIN') {
      return NextResponse.json({ error: 'Membership payment has not yet been confirmed.' }, { status: 403 });
    }

    const startMonth = session.role === 'MEMBER'
      ? 'To be allocated'
      : (collectionMonth || 'January');
    const startYear = session.role === 'MEMBER'
      ? (parseInt(collectionYear) || 2027)
      : (parseInt(collectionYear) || new Date().getFullYear());

    // Enforce the per-member monthly saving cap for this cycle year
    const existingForYear = await db.commitment.findMany({
      where: { memberId: targetMemberId, collectionYear: startYear, status: { in: COUNTED_COMMITMENT_STATUSES } },
      select: { amount: true },
    });
    const existingMonthly = existingForYear.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const newMonthly = normalizedSlots.reduce((sum, s) => sum + s.amount, 0);
    if (existingMonthly + newMonthly > MAX_MONTHLY_SAVING_PER_MEMBER) {
      const remaining = Math.max(0, MAX_MONTHLY_SAVING_PER_MEMBER - existingMonthly);
      return NextResponse.json({
        error: `The maximum a member can save is £${MAX_MONTHLY_SAVING_PER_MEMBER.toLocaleString('en-GB')} per month. ${remaining > 0 ? `Up to £${remaining.toLocaleString('en-GB')} per month can still be added for ${startYear}.` : `The ${startYear} limit has already been reached.`}`
      }, { status: 400 });
    }

    const currentYear = new Date().getFullYear();
    let status = 'ACTIVE';
    if (startYear < currentYear) {
      status = 'COMPLETED';
    } else if (startYear > currentYear) {
      status = 'NOT_YET_STARTED';
    } else if (requestCollection) {
      status = 'PENDING';
    }

    // Generate sequential SC-XXXXX displayId
    const existingCommitments = await db.commitment.findMany({
      select: { id: true, displayId: true }
    });
    let maxScNum = 0;
    for (const ec of existingCommitments) {
      if (ec.displayId && /^SC-\d+$/.test(ec.displayId)) {
        const num = parseInt(ec.displayId.replace(/^SC-0*/, '') || '0', 10);
        if (num > maxScNum) maxScNum = num;
      }
      if (ec.id && /^SC-\d+$/.test(ec.id)) {
        const num = parseInt(ec.id.replace(/^SC-0*/, '') || '0', 10);
        if (num > maxScNum) maxScNum = num;
      }
    }

    const createdCommitments: any[] = [];

    for (const slot of normalizedSlots) {
      maxScNum++;
      const nextScId = `SC-${String(maxScNum).padStart(5, '0')}`;

      const newCommitment = await db.commitment.create({ data: {
        id: nextScId,
        displayId: nextScId,
        memberId: targetMemberId,
        amount: slot.amount,
        goal: slot.goal,
        collectionMonth: startMonth,
        collectionYear: startYear,
        endDate: endDate ? new Date(endDate) : new Date(startYear, 11, 31),
        status,
        memberName: member.name || ''
      } });

      createdCommitments.push(newCommitment);

      // Only create a placeholder payment if a real collection month is allocated
      if (startMonth !== 'To be allocated') {
        await db.payment.create({ data: {
          commitmentId: newCommitment.id,
          userId: targetMemberId,
          amount: newCommitment.amount,
          month: startMonth,
          year: startYear,
          status: 'PENDING'
        } });
      }

      if (requestCollection && startMonth !== 'To be allocated') {
        await db.submittedRequest.create({ data: {
          userId: targetMemberId,
          commitmentId: newCommitment.id,
          requestedMonth: startMonth,
          requestedYear: startYear,
          status: 'PENDING'
        } });
      }
    }

    const totalMonthlyAmount = normalizedSlots.reduce((sum, s) => sum + s.amount, 0);
    const slotCount = createdCommitments.length;
    const slotSummaryText = slotCount > 1
      ? `${slotCount} savings commitment slots (£${totalMonthlyAmount.toLocaleString('en-GB')}/mo total)`
      : `£${totalMonthlyAmount.toLocaleString('en-GB')}/mo (${normalizedSlots[0].goal})`;

    // In-app notification for Member
    await db.notification.create({ data: {
      userId: member.id,
      message: startMonth === 'To be allocated'
        ? `Your ${slotCount > 1 ? `${slotCount} new savings commitment slots` : 'new savings commitment'} (${slotSummaryText}) for ${startYear} ${slotCount > 1 ? 'have' : 'has'} been created. An administrator will allocate your collection month(s) shortly.`
        : `New savings commitment of ${slotSummaryText} created for ${startMonth} ${startYear}.`,
      type: 'COMMITMENT_CREATED',
      isRead: false
    } });

    // In-app & Email notifications for Admins
    const admins = await db.user.findMany({ where: { role: 'ADMIN', isActive: true } });
    for (const admin of admins) {
      await db.notification.create({ data: {
        userId: admin.id,
        message: `${member.name} created ${slotSummaryText} for ${startYear}${startMonth === 'To be allocated' ? ' — please allocate collection month(s).' : ` (${startMonth}).`}`,
        type: startMonth === 'To be allocated' ? 'COLLECTION_REQUESTED' : 'COMMITMENT_CREATED',
        isRead: false
      } });

      if (admin.email && admin.id !== member.id) {
        try {
          await sendTemplatedEmail("5", admin.email, {
            memberName: member.name
          });
        } catch (emailErr) {
          console.warn('Admin commitment email error:', emailErr);
        }
      }
    }

    // Email confirmation to Member (Template 6)
    if (member.email) {
      const host = request.headers.get('host') || 'savveysavers.com';
      const protocol = request.headers.get('x-forwarded-proto') || 'https';
      const loginUrl = `${protocol}://${host}/login`;
      try {
        await sendTemplatedEmail("6", member.email, {
          memberName: member.name,
          loginUrl
        });
      } catch (emailErr) {
        console.warn('Member commitment email error:', emailErr);
      }
    }

    // Audit log
    await db.auditLog.create({ data: {
      action: 'COMMITMENT_ADD',
      details: `Savings commitment (${slotSummaryText}) for ${member.name} (${startYear}) created. Collection month: ${startMonth}.`,
      userId: session.id
    } });

    return NextResponse.json({
      success: true,
      commitment: createdCommitments[0],
      commitments: createdCommitments
    });

  } catch (err: any) {
    console.error('Create commitment error:', err);
    const errMsg = err?.message || '';
    if (errMsg.includes('EMAXCONNSESSION') || errMsg.toLowerCase().includes('timeout') || errMsg.includes('Connection terminated')) {
      return NextResponse.json({ error: 'Database connection limit reached. Please try again in a few seconds.' }, { status: 503 });
    }
    return NextResponse.json({ error: 'Failed to create commitment.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  // Admin only edit details
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const { id, amount, goal, collectionMonth, collectionYear, status } = await request.json();

    const cmt = await db.commitment.findUnique({ where: { id } });
    if (!cmt) {
      return NextResponse.json({ error: 'Commitment not found.' }, { status: 404 });
    }

    // Enforce the per-member monthly cap when an admin changes the amount or moves the commitment to another year
    const newAmount = amount ? parseFloat(amount) : Number(cmt.amount);
    const newYear = collectionYear ? parseInt(collectionYear) : cmt.collectionYear;
    const newStatus = status || cmt.status;
    if (COUNTED_COMMITMENT_STATUSES.includes(String(newStatus))) {
      const others = await db.commitment.findMany({
        where: { memberId: cmt.memberId, collectionYear: newYear, status: { in: COUNTED_COMMITMENT_STATUSES }, id: { not: cmt.id } },
        select: { amount: true },
      });
      const othersTotal = others.reduce((sum, c) => sum + Number(c.amount || 0), 0);
      if (othersTotal + newAmount > MAX_MONTHLY_SAVING_PER_MEMBER) {
        return NextResponse.json({
          error: `The maximum a member can save is £${MAX_MONTHLY_SAVING_PER_MEMBER.toLocaleString('en-GB')} per month. This member already has £${othersTotal.toLocaleString('en-GB')} per month in other ${newYear} commitments.`
        }, { status: 400 });
      }
    }

    const isAllocatingMonth =
      !!collectionMonth &&
      collectionMonth !== 'To be allocated' &&
      cmt.collectionMonth === 'To be allocated';

    const cmtMember = isAllocatingMonth ? await db.user.findUnique({ where: { id: cmt.memberId } }) : null;
    if (isAllocatingMonth && cmtMember && !cmtMember.membershipFeeConfirmed) {
      return NextResponse.json({
        error: `Please confirm ${cmtMember.name}'s membership fee before allocating a collection month.`
      }, { status: 400 });
    }

    // Update
    await db.commitment.update({
      where: { id },
      data: {
        amount: amount ? parseFloat(amount) : cmt.amount,
        goal: goal || cmt.goal,
        collectionMonth: collectionMonth || cmt.collectionMonth,
        collectionYear: collectionYear ? parseInt(collectionYear) : cmt.collectionYear,
        status: status || cmt.status
      }
    });

    await db.auditLog.create({ data: {
      action: 'ADMIN_COMMITMENT_UPDATE',
      details: `Admin updated savings commitment record ${id}.`,
      userId: session.id || session?.id
    } });

    // Tell the member their collection month has been allocated
    if (isAllocatingMonth && cmtMember) {
      const yr = collectionYear ? parseInt(collectionYear) : cmt.collectionYear;
      const ref = cmt.displayId || cmt.id;
      try {
        await db.notification.create({ data: {
          userId: cmtMember.id,
          message: `Your collection month for commitment ${ref} has been allocated: ${collectionMonth} ${yr}.`,
          type: 'COLLECTION_ALLOCATED',
          isRead: false
        } });
        const firstName = cmtMember.firstName || cmtMember.name?.split(' ')[0] || 'Member';
        await sendEmail({
          to: cmtMember.email,
          subject: `Your collection month has been allocated - ${collectionMonth} ${yr}`,
          body: `Dear <b>${firstName}</b>,\n\nGood news! Your collection (harvest payout) month for savings commitment <b>${ref}</b> has been allocated to <b>${collectionMonth} ${yr}</b>.\n\nYour personalised dashboard is now ready. Log in to view your savings arrangement:\n<a href="https://www.savveysavers.com/login" style="color: #0E4F45; font-weight: 600;">Log in to Savvey Savers</a>\n\nKind Regards,\n<b>Savvey Savers Network Support</b>`,
        });
      } catch (notifyErr) {
        console.warn('Allocation notification failed:', notifyErr);
      }
    }

    return NextResponse.json({ success: true });

  } catch (err: any) {
    console.error('Update commitment error:', err);
    return NextResponse.json({ error: 'Failed to update commitment.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  // Admin only cancel/delete commitment
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id') || searchParams.get('ids');

    if (!idParam) {
      return NextResponse.json({ error: 'Commitment ID(s) are required.' }, { status: 400 });
    }

    const ids = idParam.split(',').map((id) => id.trim()).filter(Boolean);

    for (const rawId of ids) {
      // Find the commitment. We query all to bypass Prisma's strict UUID validation
      // if rawId happens to be a displayId like 'SC-00001'.
      const all = await db.commitment.findMany();
      
      let resolvedId = rawId;
      if (rawId.startsWith('SCC-')) {
        const legacyId = `cmt_${rawId.substring(4)}`;
        if (all.some((c: any) => c.id === legacyId)) {
          resolvedId = legacyId;
        }
      }

      const found = all.find((c: any) => c.id === rawId || c.displayId === rawId || c.id === resolvedId || c.displayId === resolvedId);
      
      if (!found) continue;

      const finalCmt = found;
      resolvedId = found.id; // use the actual UUID for DB updates

      if (finalCmt.status === 'CANCELLED') {
        // Hard delete
        await db.commitment.delete({
          where: { id: resolvedId }
        });
        
        await db.auditLog.create({ data: {
          action: 'ADMIN_COMMITMENT_DELETE',
          details: `Admin permanently deleted savings commitment ${resolvedId} for member ${finalCmt.memberId}.`,
          userId: session.id
        } });
      } else {
        // Archive by setting status to CANCELLED instead of deleting permanently
        await db.commitment.update({ 
          where: { id: resolvedId },
          data: { status: 'CANCELLED' }
        });

        await db.auditLog.create({ data: {
          action: 'ADMIN_COMMITMENT_CANCEL',
          details: `Admin cancelled and archived savings commitment ${resolvedId} for member ${finalCmt.memberId}.`,
          userId: session.id
        } });
      }

      // Admin Notification
      await db.notification.create({ data: {
        userId: session.id,
        message: `You successfully cancelled the commitment for member ID ${finalCmt.memberId} (Commitment ID: ${resolvedId}).`,
        type: 'SYSTEM',
        isRead: false
      } });
    }

    return NextResponse.json({ success: true, count: ids.length });

  } catch (err: any) {
    console.error('Delete commitment error:', err);
    return NextResponse.json({ error: `Failed to archive commitment. Details: ${err.message || String(err)}` }, { status: 500 });
  }
}
