import { describe, expect, it } from "vitest";
import { summarizeUnread } from "./unread-summary";

const me = "me";
const row = (so: string, opts: { customer?: string | null; owner?: string | null; bundle?: string | null; hidden?: boolean }) => ({
  vendor_suborder_id: so,
  vendor_suborders: opts.hidden
    ? null
    : {
        delivery_bundle_id: opts.bundle ?? null,
        orders: opts.customer === null ? null : { customer_profile_id: opts.customer ?? "someone" },
        vendors: opts.owner === null ? null : { owner_profile_id: opts.owner ?? "cook" },
      },
});

describe("summarizeUnread", () => {
  it("puts each message on the right tab", () => {
    const u = summarizeUnread(
      [
        row("a", { customer: me }), // I ordered: Orders
        row("b", { owner: me }), // my kitchen's order: Kitchen
        row("b", { owner: me }),
        row("c", { customer: null, owner: null, bundle: "B1" }), // RLS hid order + kitchen: I'm the driver
        row("d", { hidden: true }), // suborder hidden entirely: Orders
      ],
      me
    );
    expect(u.tabs).toEqual({ orders: 2, kitchen: 2, deliveries: 1 });
    expect([...u.suborderIds].sort()).toEqual(["a", "b", "c", "d"]);
    expect([...u.bundleIds]).toEqual(["B1"]);
  });
  it("is empty with no messages", () => {
    expect(summarizeUnread([], me).tabs).toEqual({ orders: 0, kitchen: 0, deliveries: 0 });
  });
});
