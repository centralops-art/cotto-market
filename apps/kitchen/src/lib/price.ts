/** "12.50" -> 1250. Null for anything that isn't a plain non-negative dollar
 * amount with at most two decimals ("$12.5" and "12." are fine, "1e3",
 * "-2", "12.345" and "" aren't). */
export function parsePriceToCents(input: string): number | null {
  const s = input.trim().replace(/^\$/, "");
  if (!/^\d{1,6}(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
  const [whole = "0", frac = ""] = s.split(".");
  return Number(whole || "0") * 100 + Number(frac.padEnd(2, "0"));
}

export function centsToPriceInput(cents: number): string {
  return (cents / 100).toFixed(2);
}
