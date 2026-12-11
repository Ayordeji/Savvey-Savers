import crypto from 'crypto';
import { db } from '@/lib/db';

/**
 * One-time passcodes (OTP) sent by email. State is kept in the Setting table under
 * `otp:<purpose>:<userId>` so no schema change is needed. Only a hash of the code is stored.
 */

export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;

type OtpRecord = { hash: string; expiresAt: string; attempts: number };

const key = (purpose: string, userId: string) => `otp:${purpose}:${userId}`;

function hashCode(code: string, userId: string): string {
  const pepper = process.env.JWT_SECRET || 'savvey-otp';
  return crypto.createHmac('sha256', pepper).update(`${userId}:${code}`).digest('hex');
}

/** Creates (or replaces) a 6-digit code for this user and purpose and returns it. */
export async function createOtp(purpose: string, userId: string): Promise<string> {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const record: OtpRecord = {
    hash: hashCode(code, userId),
    expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString(),
    attempts: 0,
  };
  await db.setting.upsert({
    where: { key: key(purpose, userId) },
    create: { key: key(purpose, userId), value: record },
    update: { value: record },
  });
  return code;
}

export type OtpCheck = 'ok' | 'invalid' | 'expired' | 'too_many_attempts' | 'missing';

/** Checks a code. A correct code is consumed; wrong codes count towards the attempt limit. */
export async function verifyOtp(purpose: string, userId: string, code: string): Promise<OtpCheck> {
  const row = await db.setting.findUnique({ where: { key: key(purpose, userId) } });
  const record = row?.value as OtpRecord | undefined;
  if (!record?.hash) return 'missing';

  if (new Date(record.expiresAt).getTime() < Date.now()) {
    await db.setting.delete({ where: { key: key(purpose, userId) } }).catch(() => {});
    return 'expired';
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS) return 'too_many_attempts';

  const expected = Buffer.from(record.hash, 'hex');
  const actual = Buffer.from(hashCode(String(code || '').trim(), userId), 'hex');
  const match = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (!match) {
    await db.setting.update({
      where: { key: key(purpose, userId) },
      data: { value: { ...record, attempts: record.attempts + 1 } },
    });
    return record.attempts + 1 >= OTP_MAX_ATTEMPTS ? 'too_many_attempts' : 'invalid';
  }

  await db.setting.delete({ where: { key: key(purpose, userId) } }).catch(() => {});
  return 'ok';
}

export function otpErrorMessage(result: OtpCheck): string {
  switch (result) {
    case 'expired':
      return 'This code has expired. Please request a new one.';
    case 'too_many_attempts':
      return 'Too many incorrect attempts. Please request a new code.';
    case 'missing':
      return 'No active code found. Please request a new one.';
    default:
      return 'That code is incorrect. Please check it and try again.';
  }
}
