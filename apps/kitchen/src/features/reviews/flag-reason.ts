/** Reasons a kitchen can give when it flags a review. */
export const FLAG_REASONS = [
  "Offensive or abusive",
  "Fake or spam",
  "Meant for a different order or kitchen",
  "Shares private information",
  "Something else",
] as const;

export type FlagReason = (typeof FLAG_REASONS)[number];

/** Keeps the whole text under report_review's 500-character cap. */
export const FLAG_DETAILS_MAX = 400;

/** What's wrong with the form, or null when it can be sent. */
export function flagFormError(reason: FlagReason | "", details: string): string | null {
  if (!reason) return "Pick a reason.";
  if (reason === "Something else" && !details.trim()) return "Tell us what's wrong with this review.";
  return null;
}

/** Text Central Ops sees in the admin's Flagged reviews list, which already
 * labels it as the kitchen's flag (0092). */
export function flagReasonText(reason: FlagReason, details: string): string {
  const extra = details.trim().slice(0, FLAG_DETAILS_MAX);
  return `${reason}${extra ? `. ${extra}` : ""}`;
}
