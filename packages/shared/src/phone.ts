// US phone numbers (HANDOFF.md §61 group E). Verified numbers are stored in
// E.164 (+18475551234), which Twilio needs. Keep usPhoneToE164 in step with
// supabase/functions/_shared/phone.ts (edge functions don't import this package).

/** "+18475551234" from "(847) 555-1234", "847.555.1234", "1 847 555 1234" or "+1 847...", else null. */
export function usPhoneToE164(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10) return null;
  // NANP: area code and exchange can't start with 0 or 1.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(ten)) return null;
  return `+1${ten}`;
}

/** "(847) 555-1234" for a US number, otherwise the input unchanged. */
export function formatUsPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const e164 = usPhoneToE164(phone);
  if (!e164) return phone;
  const d = e164.slice(2);
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export const PHONE_CODE_LENGTH = 6;

/** Whether the app should send this account to verify its phone first. */
export function needsPhoneVerification(profile: {
  phone: string | null;
  phone_verified_at?: string | null;
  phone_verification_exempt?: boolean | null;
}): boolean {
  if (!profile.phone) return true;
  // Columns missing (before 0086 is applied): don't block anyone.
  if (profile.phone_verification_exempt === undefined) return false;
  return !profile.phone_verified_at && !profile.phone_verification_exempt;
}
