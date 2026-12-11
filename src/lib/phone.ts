/**
 * Normalises a UK phone number to E.164 format (+44XXXXXXXXXX).
 * Accepts 07541 221030, 7541221030, 447541221030, 00447541221030,
 * +44 (0)7541 221030, etc. Returns null if it can't be a UK number.
 */
export function normalizeUkPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = String(raw).trim().replace(/\(0\)/g, '');
  const hadPlus = s.startsWith('+');
  let digits = s.replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('0044')) digits = digits.slice(4);
  else if (digits.startsWith('44') && (hadPlus || digits.length >= 12)) digits = digits.slice(2);
  else if (hadPlus) return null; // another country code
  if (digits.startsWith('0')) digits = digits.slice(1);

  // UK national numbers (without the leading 0) are 9 or 10 digits and never start with 0
  if (!/^[1-9]\d{8,9}$/.test(digits)) return null;
  return `+44${digits}`;
}
