import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { adminChangeProblem, assignableLevels, canEditRegion, canManageAdmins, parseViewFilter, type AdminChange } from "./admin-access";

const actor = (level: AdminChange["level"], is_founder = false) => ({ id: "me", level, is_founder });
const change = (over: Partial<AdminChange>): AdminChange => ({ level: "local_view", region_ids: [], zip_codes: ["60201"], is_active: true, ...over });
const target = (over: Partial<AdminChange>, is_founder = false) => ({ id: "them", is_founder, ...change(over) });
const zips = { actorZips: new Set(["60201", "60202"]), servedZips: new Set(["60201", "60202", "60601"]) };

describe("what each level may edit", () => {
  it("lets only Regional Admin Edit change their own regions", () => {
    expect(canEditRegion({ level: "global", region_ids: [] }, "r1")).toBe(true);
    expect(canEditRegion({ level: "regional_edit", region_ids: ["r1"] }, "r1")).toBe(true);
    expect(canEditRegion({ level: "regional_edit", region_ids: ["r1"] }, "r2")).toBe(false);
    expect(canEditRegion({ level: "regional_view", region_ids: ["r1"] }, "r1")).toBe(false);
    expect(canEditRegion({ level: "local_view", region_ids: [] }, "r1")).toBe(false);
  });

  it("limits who can manage admins, and to which levels", () => {
    expect(canManageAdmins({ level: "regional_view" })).toBe(false);
    expect(canManageAdmins({ level: "local_view" })).toBe(false);
    expect(assignableLevels(actor("regional_edit"))).toEqual(["local_view"]);
    expect(assignableLevels(actor("regional_view"))).toEqual([]);
    expect(assignableLevels(actor("global"))).not.toContain("global");
    expect(assignableLevels(actor("global", true))).toContain("global");
  });
});

describe("adminChangeProblem", () => {
  it("lets Regional Admin Edit add a local admin in their ZIPs only", () => {
    expect(adminChangeProblem({ actor: actor("regional_edit"), target: null, next: change({}), ...zips })).toBeNull();
    expect(adminChangeProblem({ actor: actor("regional_edit"), target: null, next: change({ zip_codes: ["60201", "60601"] }), ...zips })).toMatch(/60601/);
    expect(
      adminChangeProblem({ actor: actor("regional_edit"), target: null, next: change({ level: "regional_view", region_ids: ["r1"], zip_codes: [] }), ...zips })
    ).toMatch(/Local Admin/);
  });

  it("leaves a shared local admin's other ZIPs alone", () => {
    const shared = target({ zip_codes: ["60201", "60601"] });
    expect(adminChangeProblem({ actor: actor("regional_edit"), target: shared, next: change({ zip_codes: ["60202", "60601"] }), ...zips })).toBeNull();
    expect(adminChangeProblem({ actor: actor("regional_edit"), target: shared, next: change({ zip_codes: ["60201"] }), ...zips })).toMatch(/60601/);
    expect(
      adminChangeProblem({ actor: actor("regional_edit"), target: shared, next: change({ zip_codes: ["60201", "60601"], is_active: false }), ...zips })
    ).toMatch(/60601/);
  });

  it("stops a regional admin demoting or taking over other admins", () => {
    const regional = target({ level: "regional_view", region_ids: ["r1"], zip_codes: [] });
    expect(adminChangeProblem({ actor: actor("regional_edit"), target: regional, next: change({}), ...zips })).toMatch(/local admins/);
    expect(adminChangeProblem({ actor: actor("regional_view"), target: null, next: change({}), ...zips })).toMatch(/can't manage/);
  });

  it("protects founders, other global admins and your own access", () => {
    const global: Partial<AdminChange> = { level: "global", zip_codes: [] };
    expect(adminChangeProblem({ actor: actor("global", true), target: target(global, true), next: change({}), ...zips })).toMatch(/founder/);
    expect(adminChangeProblem({ actor: actor("global"), target: target(global), next: change({}), ...zips })).toMatch(/founder/);
    expect(adminChangeProblem({ actor: actor("global", true), target: target(global), next: change({}), ...zips })).toBeNull();
    expect(adminChangeProblem({ actor: actor("global"), target: null, next: change(global), ...zips })).toMatch(/founder/);
    expect(adminChangeProblem({ actor: actor("global"), target: { ...target(global), id: "me" }, next: change({}), ...zips })).toMatch(/your own/);
  });

  it("needs a scope that fits the level", () => {
    const founder = actor("global", true);
    expect(adminChangeProblem({ actor: founder, target: null, next: change({ zip_codes: [] }), ...zips })).toMatch(/ZIP/);
    expect(adminChangeProblem({ actor: founder, target: null, next: change({ zip_codes: ["99999"] }), ...zips })).toMatch(/Not in any region/);
    expect(adminChangeProblem({ actor: founder, target: null, next: change({ level: "regional_edit", zip_codes: [] }), ...zips })).toMatch(/region/);
  });
});

describe("parseViewFilter", () => {
  it("accepts only a region or admin id", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(parseViewFilter(`region:${id}`)).toEqual({ kind: "region", id });
    expect(parseViewFilter(`admin:${id}`)).toEqual({ kind: "admin", id });
    for (const bad of ["", undefined, id, `zip:${id}`, `region:${id}x`, "region:1"]) expect(parseViewFilter(bad)).toBeNull();
  });
});

// Every page and route uses the service role, which skips row-level security,
// so one that forgets its check shows everything to everyone.
describe("every admin route and dashboard page is guarded", () => {
  const app = join(__dirname, "../app");
  const files = (dir: string, name: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const path = join(dir, f);
      return statSync(path).isDirectory() ? files(path, name) : f === name ? [path] : [];
    });
  const rel = (f: string) => f.slice(app.length + 1).replace(/\\/g, "/");
  const SIGN_IN = ["api/admin/request-login/route.ts", "api/admin/verify-code/route.ts"];

  it.each(files(join(app, "api/admin"), "route.ts").map(rel).filter((f) => !SIGN_IN.includes(f)))("%s", (file) => {
    const src = readFileSync(join(app, file), "utf8");
    expect(src).toMatch(
      /requireGlobalAdmin\(\)|canAccessVendor\(admin|canAccessCustomer\(admin|canRefundOrder\(admin|canEditRegion\(admin|resolveApplication\(admin|resolveReview\(|checkAdminChange\(admin|"admin_claim_item"/
    );
  });

  it.each(files(join(app, "dashboard"), "page.tsx").map(rel))("%s", (file) => {
    const src = readFileSync(join(app, file), "utf8");
    expect(src).toMatch(/requireGlobalAdmin\(\)|admin\.(view|scope)|canAccess\w+\(admin|canViewRegion\(admin|canManageAdmins\(admin/);
  });
});
