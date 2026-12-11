/**
 * Date of Birth helpers. Stored as a DD/MM/YYYY string on User.dateOfBirth.
 */

/** Auto-formats typed digits into DD/MM/YYYY as the user types. */
export function formatDobInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Returns an error message, or null if the value is a real past date in DD/MM/YYYY. */
export function validateDob(value: string | null | undefined): string | null {
  const v = (value || '').trim();
  if (!v) return 'Date of Birth is required.';
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  if (!m) return 'Please enter your Date of Birth as DD/MM/YYYY.';
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return 'Please enter a valid Date of Birth.';
  }
  if (year < 1900 || d.getTime() > Date.now()) {
    return 'Please enter a valid Date of Birth.';
  }
  return null;
}
