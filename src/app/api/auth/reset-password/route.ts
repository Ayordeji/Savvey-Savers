import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email';
import { createOtp, verifyOtp, otpErrorMessage, OTP_TTL_MINUTES } from '@/lib/otp';

/**
 * Password reset by one-time code sent to the member's email.
 *  POST { email }                  -> emails a 6-digit code (always answers with a generic message)
 *  PUT  { email, code, password }  -> checks the code and sets the new password
 *  PUT  { token, password }        -> legacy reset links sent before the switch to codes
 *  GET  ?token=                    -> checks a legacy link
 * Requesting a reset never changes the current password, so nobody can lock a member out.
 */

const OTP_PURPOSE = 'reset';
const GENERIC_MESSAGE =
  'If an account exists for that email, we have sent a 6-digit code to it. The code is valid for 10 minutes.';

function passwordError(password: string): string | null {
  if (!password || password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) return 'Password must include uppercase and lowercase letters.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number.';
  if (!/[^A-Za-z0-9\s]/.test(password)) return 'Password must include at least one special character.';
  return null;
}

const findUserByEmail = (email: string) =>
  db.user.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' } } });

const isActivated = (passwordHash: string | null) => !!passwordHash && passwordHash !== 'pending_activation';

async function setPassword(userId: string, email: string, password: string, how: string) {
  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.update({
    where: { id: userId },
    data: { passwordHash, invitationId: null, invitationExpiresAt: null },
  });
  await db.auditLog.create({
    data: { action: 'PASSWORD_RESET', details: `User ${email} reset their password (${how}).`, userId },
  });
}

export async function GET(request: Request) {
  try {
    const token = new URL(request.url).searchParams.get('token');
    if (!token) return NextResponse.json({ valid: false, error: 'Missing reset token.' }, { status: 400 });

    const user = await db.user.findFirst({ where: { invitationId: token } });
    if (!user || !isActivated(user.passwordHash)) {
      return NextResponse.json({ valid: false, error: 'This password reset link is invalid or has already been used.' }, { status: 400 });
    }
    if (user.invitationExpiresAt && new Date() > new Date(user.invitationExpiresAt)) {
      return NextResponse.json({ valid: false, error: 'This password reset link has expired. Please request a new code.' }, { status: 400 });
    }
    return NextResponse.json({ valid: true, email: user.email });
  } catch (err) {
    console.error('Verify reset token error:', err);
    return NextResponse.json({ valid: false, error: 'Failed to verify reset link.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { email } = await request.json();
    if (!email || typeof email !== 'string') {
      return NextResponse.json({ error: 'Please enter your email address.' }, { status: 400 });
    }

    const user = await findUserByEmail(email);
    // Only activated, active accounts get a code. The answer is the same either way so the
    // form can't be used to find out which emails are registered.
    if (user && user.isActive !== false && isActivated(user.passwordHash)) {
      const code = await createOtp(OTP_PURPOSE, user.id);
      const name = user.firstName || user.name?.split(' ')[0] || 'Member';
      const resetUrl = `https://www.savveysavers.com/reset-password?email=${encodeURIComponent(user.email)}`;
      const body = `Hi ${name},

We received a request to reset your Savvey Savers password.

Your verification code is: ${code}

Enter this code on the password reset page to choose a new password: ${resetUrl}

The code expires in ${OTP_TTL_MINUTES} minutes and can only be used once. If you didn't ask to reset your password, you can ignore this email: your password has not been changed.

Savvey Savers Collective`;
      const html = `<div style="font-family:Arial,sans-serif;color:#1e293b;line-height:1.6;max-width:520px">
<p>Hi ${name},</p>
<p>We received a request to reset your Savvey Savers password. Your verification code is:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:8px;color:#1F5E3B;margin:20px 0">${code}</p>
<p>Enter this code on the <a href="${resetUrl}" style="color:#1F5E3B">password reset page</a> to choose a new password.</p>
<p style="color:#64748b;font-size:13px">The code expires in ${OTP_TTL_MINUTES} minutes and can only be used once. If you didn't ask to reset your password, you can ignore this email: your password has not been changed.</p>
<p>Savvey Savers Collective</p></div>`;
      await sendEmail({ to: user.email, subject: `${code} is your Savvey Savers verification code`, body, html });
      await db.auditLog.create({
        data: { action: 'PASSWORD_RESET_REQUESTED', details: `Password reset code sent to ${user.email}.`, userId: user.id },
      });
    }

    return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
  } catch (err) {
    console.error('Password reset request error:', err);
    return NextResponse.json({ error: 'Failed to send the reset code. Please try again.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { email, code, token, password } = await request.json();

    const pwError = passwordError(String(password || ''));
    if (pwError) return NextResponse.json({ error: pwError }, { status: 400 });

    // Legacy reset links emailed before codes were introduced.
    if (token) {
      const user = await db.user.findFirst({ where: { invitationId: String(token) } });
      if (!user || !isActivated(user.passwordHash)) {
        return NextResponse.json({ error: 'This password reset link is invalid or has already been used.' }, { status: 400 });
      }
      if (user.invitationExpiresAt && new Date() > new Date(user.invitationExpiresAt)) {
        return NextResponse.json({ error: 'This password reset link has expired. Please request a new code.' }, { status: 400 });
      }
      await setPassword(user.id, user.email, password, 'email link');
      return NextResponse.json({ success: true });
    }

    if (!email || !code) {
      return NextResponse.json({ error: 'Please enter your email and the 6-digit code.' }, { status: 400 });
    }
    const user = await findUserByEmail(String(email));
    if (!user || !isActivated(user.passwordHash)) {
      return NextResponse.json({ error: otpErrorMessage('missing') }, { status: 400 });
    }

    const result = await verifyOtp(OTP_PURPOSE, user.id, String(code).replace(/\s/g, ''));
    if (result !== 'ok') return NextResponse.json({ error: otpErrorMessage(result) }, { status: 400 });

    await setPassword(user.id, user.email, password, 'email code');
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Password reset error:', err);
    return NextResponse.json({ error: 'Failed to reset password. Please try again.' }, { status: 500 });
  }
}
