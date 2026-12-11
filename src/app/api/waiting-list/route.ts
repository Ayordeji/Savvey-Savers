import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendEmail, sendTemplatedEmail } from '@/lib/email';
import { normalizeUkPhone } from '@/lib/phone';

export async function POST(request: Request) {
  try {
    const { name, email, phone: rawPhone, monthlySavingsCommitment, referredBy } = await request.json();

    // Automatically convert UK numbers to +44 format (e.g. 07541221030 -> +447541221030)
    const phone = normalizeUkPhone(rawPhone) || String(rawPhone || '').trim();

    if (!name || !email || !phone) {
      return NextResponse.json(
        { error: 'Name, email, and phone number are required.' },
        { status: 400 }
      );
    }

    // Input length validation
    if (
      name.length > 100 ||
      email.length > 100 ||
      phone.length > 30 ||
      (referredBy && referredBy.length > 100)
    ) {
      return NextResponse.json(
        { error: 'Input fields exceed maximum allowed length limits.' },
        { status: 400 }
      );
    }

    // Input format validation: Email regex check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    // Input format validation: must be a valid UK number once normalised
    if (!normalizeUkPhone(rawPhone)) {
      return NextResponse.json(
        { error: 'Please enter a valid UK mobile number (e.g. 07700 900022).' },
        { status: 400 }
      );
    }

    // The form sends a range label such as "£500 - £1,000". Store the lower bound as the number
    // (previously every digit was concatenated, turning "£500 - £1000" into 5001000).
    const amountLabel = String(monthlySavingsCommitment || '').trim();
    const firstNumber = amountLabel.match(/\d[\d,]*(?:\.\d+)?/);
    const commitmentVal = firstNumber ? parseFloat(firstNumber[0].replace(/,/g, '')) || 0 : 0;
    const amountText = amountLabel || (commitmentVal > 0 ? `£${commitmentVal}` : '');

    const normalizedEmail = email.toLowerCase().trim();

    // Check if email already on waiting list
    const existingWaiting = await db.waitingList.findFirst({ where: { email: normalizedEmail } });
    if (existingWaiting) {
      return NextResponse.json(
        { error: 'You are already on our waiting list! We will reach out shortly.' },
        { status: 400 }
      );
    }

    // Check if email already a registered member
    const existingUser = await db.user.findFirst({
      where: { email: normalizedEmail }
    });
    if (existingUser) {
      return NextResponse.json(
        { error: 'This email is already registered as a member on the platform.' },
        { status: 400 }
      );
    }

    let finalReferredBy = referredBy ? String(referredBy).trim() : undefined;
    if (finalReferredBy) {
      const allUsers = await db.user.findMany();
      const matchedUser = allUsers.find(u =>
        u.id.toLowerCase() === finalReferredBy!.toLowerCase() ||
        (u.displayId && u.displayId.toLowerCase() === finalReferredBy!.toLowerCase()) ||
        (u.invitationId && u.invitationId.toLowerCase() === finalReferredBy!.toLowerCase()) ||
        (u.email && u.email.toLowerCase() === finalReferredBy!.toLowerCase())
      );
      if (matchedUser) {
        finalReferredBy = matchedUser.id;
      }
    }

    // Save waiting list entry
    const entry = await db.waitingList.create({ data: { name,
      email: normalizedEmail,
      phone,
      monthlySavingsCommitment: commitmentVal,
      isReferred: !!finalReferredBy,
      referredBy: finalReferredBy,
    } });

    // Create notifications for all admins and audit log (non-blocking side-effects)
    try {
      const admins = await db.user.findMany({ where: { role: 'ADMIN' } });
      for (const admin of admins) {
        try {
          await db.notification.create({ data: {
            userId: admin.id,
            message: commitmentVal > 0 
              ? `New prospect ${name} signed up on the waiting list. Intended amount: ${amountText}.`
              : `New prospect ${name} signed up on the waiting list.`,
            type: 'WAITING_LIST_SIGNUP',
            isRead: false,
          } });

          await sendEmail({
            to: admin.email,
            subject: 'Savvey Savers - New Waiting List Signup',
            body: `Hello ${admin.name},\n\nA new prospect has registered on the Savvey Savers waiting list.\n\nDetails:\n- Name: ${name}\n- Email: ${email}\n- Phone: ${phone}\n${amountText ? `- Intended Monthly Savings: ${amountText}\n` : ''}${referredBy ? `- Referred By: ${referredBy}\n` : ''}\nYou can review and approve this signup inside your coordinator dashboard.\n\nBest regards,\nSavvey Savers Team`
          });
        } catch (adminErr) {
          console.warn(`Failed notification for admin ${admin.email}:`, adminErr);
        }
      }

      await db.auditLog.create({ data: {
        action: 'WAITING_LIST_ADD',
        details: `Prospect ${name} (${email}) added to waiting list.`,
        userId: 'system',
      } });
    } catch (sideEffectErr) {
      console.warn('Waiting list side-effects warning:', sideEffectErr);
    }

    // Send the prospect the waiting list confirmation using Template 26
    const fName = name.split(' ')[0] || '';
    const lName = name.split(' ').slice(1).join(' ') || '';
    await sendTemplatedEmail("26", normalizedEmail, {
      first_name: fName,
      last_name: lName,
      email: normalizedEmail,
      phone: phone,
      savings_commitment: amountText.replace(/^£/, ''),
      referred_by: referredBy || 'N/A'
    });

    return NextResponse.json({
      success: true,
      message: 'Successfully registered on the waiting list!',
    });
  } catch (err: any) {
    console.error('Waiting list error:', err);
    return NextResponse.json(
      { error: 'Failed to register on the waiting list.' },
      { status: 500 }
    );
  }
}
