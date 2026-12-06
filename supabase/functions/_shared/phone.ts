// Same rule as packages/shared/src/phone.ts usPhoneToE164 (keep in step;
// edge functions don't import that package, HANDOFF.md §6).
export function usPhoneToE164(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10) return null;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(ten)) return null;
  return `+1${ten}`;
}
