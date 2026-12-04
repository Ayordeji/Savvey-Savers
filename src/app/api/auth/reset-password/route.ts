import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { sendTemplatedEmail } from '@/lib/email';

const DEFAULT_SECURITY_QUESTIONS = [
  'What is the name of your favourite primary school teacher?',
  'What was the name of your first pet?',
  'In what city were you born?',
  'What is your mother’s maiden name?',
  'What was the make of your first car?',
];

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');

    if (!token) {
      return NextResponse.json({ valid: false, error: 'Missing reset token.' }, { status: 400 });
    }

    const user = await db.user.findFirst({
      where: { invitationId: token }
    });

    if (!user) {
      return NextResponse.json({ valid: false, error: 'This password reset link is invalid or has already been used.' }, { status: 400 });
    }

    if (user.invitationExpiresAt && new Date() > new Date(user.invitationExpiresAt)) {
      return NextResponse.json({ valid: false, error: 'This password reset link has expired. Please request a new one.' }, { status: 400 });
    }

    const savedQuestions = Array.isArray((user as any).securityQuestions)
      ? ((user as any).securityQuestions as Array<{ question: string; answer: string }>).filter(sq => sq?.question && sq?.answer)
      : [];

    const settingsSq = (await db.setting.findUnique({ where: { key: 'securityQuestions' } }))?.value;
    const availableQuestions = Array.isArray(settingsSq) && settingsSq.length > 0
      ? settingsSq.map(String)
      : DEFAULT_SECURITY_QUESTIONS;

    return NextResponse.json({
      valid: true,
      email: user.email,
      hasSecurityQuestions: savedQuestions.length > 0,
      questions: savedQuestions.map(sq => sq.question),
      availableQuestions
    });
  } catch (err: any) {
    console.error('Verify reset token error:', err);
    return NextResponse.json({ valid: false, error: 'Failed to verify reset link.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { token, password, securityAnswers, newSecurityQuestions } = await request.json();

    if (!token || !password) {
      return NextResponse.json({ error: 'Reset token and new password are required.' }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters long.' }, { status: 400 });
    }

    const user = await db.user.findFirst({
      where: { invitationId: token }
    });

    if (!user) {
      return NextResponse.json({ error: 'This password reset link is invalid or has already been used.' }, { status: 400 });
    }

    if (user.invitationExpiresAt && new Date() > new Date(user.invitationExpiresAt)) {
      return NextResponse.json({ error: 'This password reset link has expired. Please request a new one.' }, { status: 400 });
    }

    const savedQuestions = Array.isArray((user as any).securityQuestions)
      ? ((user as any).securityQuestions as Array<{ question: string; answer: string }>).filter(sq => sq?.question && sq?.answer)
      : [];

    const updateData: any = {
      passwordHash: await bcrypt.hash(password, 10),
      invitationId: null,
      invitationExpiresAt: null,
      isActive: true
    };

    if (savedQuestions.length > 0) {
      // Verify all saved security questions from onboarding
      if (!securityAnswers || typeof securityAnswers !== 'object') {
        return NextResponse.json({ error: 'Please answer your security questions to reset your password.' }, { status: 400 });
      }
      for (const sq of savedQuestions) {
        const provided = String(securityAnswers[sq.question] || '').trim().toLowerCase();
        const expected = String(sq.answer || '').trim().toLowerCase();
        if (!provided || provided !== expected) {
          return NextResponse.json({ error: 'One or more security question answers do not match our records.' }, { status: 400 });
        }
      }
    } else {
      // Legacy account without saved security questions — enforce setting 2 questions for future resets
      if (!Array.isArray(newSecurityQuestions) || newSecurityQuestions.length < 2) {
        return NextResponse.json({ error: 'Please select and answer two security questions.' }, { status: 400 });
      }
      const cleaned = newSecurityQuestions
        .filter((sq: any) => sq?.question && String(sq.answer || '').trim())
        .map((sq: any) => ({
          question: String(sq.question).trim(),
          answer: String(sq.answer).trim()
        }));
      if (cleaned.length < 2) {
        return NextResponse.json({ error: 'Please provide answers for both security questions.' }, { status: 400 });
      }
      updateData.securityQuestions = cleaned;
    }

    await db.user.update({
      where: { id: user.id },
      data: updateData
    });

    await db.auditLog.create({
      data: {
        action: 'USER_PASSWORD_RESET',
        details: `User ${user.email} completed password reset with security question verification.`,
        userId: user.id
      }
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Complete password reset error:', err);
    return NextResponse.json({ error: 'Failed to reset password.' }, { status: 500 });
  }
}


export async function POST(request: Request) {
  try {
    const { email } = await request.json();

    if (!email) {
      return NextResponse.json({ error: 'Email address is required.' }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if user exists in Database (case-insensitive)
    const user = await db.user.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive'
        }
      }
    });

    if (!user) {
      // Mitigate user enumeration by returning a success status even if email is not found
      return NextResponse.json({
        success: true,
        message: 'If this email is registered, a password reset link has been dispatched. Please check your inbox and Spam/Junk folder.'
      });
    }

    // Generate a unique reset token in the M-XXXXXX format
    const random6Digit = Math.floor(100000 + Math.random() * 900000).toString();
    const resetToken = `M-${random6Digit}`;
    
    // Set token to expire in 1 hour
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1);

    // Save token to user and invalidate existing password until reset is completed
    await db.user.update({
      where: { id: user.id },
      data: {
        invitationId: resetToken,
        invitationExpiresAt: expiresAt,
        passwordHash: 'reset_pending'
      }
    });

    const envAppUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
    let origin = envAppUrl;
    if (!origin) {
      const host = request.headers.get('host') || 'savveysavers.com';
      const protocol = request.headers.get('x-forwarded-proto') || 'https';
      origin = `${protocol}://${host}`;
    }
    
    const resetLink = `${origin}/reset-password?token=${resetToken}`;

    const sendResult = await sendTemplatedEmail("1", normalizedEmail, {
      name: user.name,
      reacturl: resetLink
    });

    if (!sendResult.success) {
      const errMsg = 'error' in sendResult ? (sendResult as any).error : 'Failed to send reset email';
      return NextResponse.json({ error: `Failed to send email: ${errMsg}` }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: `A password reset link has been dispatched to ${normalizedEmail}. Please check your inbox and Spam/Junk folder.`
    });

  } catch (err: any) {
    console.error('Password reset endpoint error:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
