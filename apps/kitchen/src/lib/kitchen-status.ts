import type { Database } from "@cotto/shared";

export type VendorStatus = Database["public"]["Enums"]["vendor_status"];

/** Plain-language status, for the dashboard header and overview. */
export const STATUS_TEXT: Record<VendorStatus, { label: string; detail: string }> = {
  draft: { label: "Draft", detail: "Finish setting up your kitchen in the Cotto app to submit it for review." },
  pending_review: { label: "In review", detail: "Cotto is reviewing your kitchen. We'll email you when it's approved." },
  waitlisted: { label: "Waitlisted", detail: "Cotto isn't open in your area yet. We'll email you when it is." },
  active: { label: "Live", detail: "Customers can find your kitchen and order." },
  unpublished: { label: "Unpublished", detail: "Your kitchen is hidden from customers until you publish it." },
  suspended: { label: "Suspended", detail: "Your kitchen is hidden from customers. Contact Cotto support." },
};
