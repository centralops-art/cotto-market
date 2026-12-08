import { describe, expect, it } from "vitest";
import {
  CustomizationError,
  OPTION_TEMPLATES,
  customizationKey,
  customizationSummary,
  defaultPicks,
  groupFromTemplate,
  groupRuleText,
  optionGroupsProblem,
  resolveCustomization,
  type MenuOptionGroup,
} from "./menu-options";
import fixture from "./menu-options-cases.json";

const groupsFor = (key: string) => (fixture.groups as unknown as Record<string, MenuOptionGroup[]>)[key] ?? [];

describe("resolveCustomization (shared cases with migration 0089)", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const run = () => resolveCustomization(groupsFor(c.groups), c.note, c.input);
      if ("error" in c && c.error) {
        expect(run).toThrow(CustomizationError);
        expect(run).toThrow(c.error);
      } else {
        const out = run();
        expect(out.upcharge_cents).toBe(c.upcharge);
        expect(customizationSummary(out)).toEqual(c.summary);
        // Resolving the stored result again gives the same result.
        expect(resolveCustomization(groupsFor(c.groups), c.note, out)).toEqual(out);
      }
    });
  }
});

describe("optionGroupsProblem (shared cases with migration 0089)", () => {
  for (const c of fixture.groupProblems) {
    it(c.name, () => {
      const value = "groups" in c && c.groups ? groupsFor(c.groups) : (c as { value: unknown }).value;
      expect(optionGroupsProblem(value)).toBe(c.problem);
    });
  }
});

describe("templates", () => {
  it("are all valid groups", () => {
    for (const t of OPTION_TEMPLATES) expect(optionGroupsProblem([groupFromTemplate(t)])).toBeNull();
  });
  it("include the founder's list, with one protein doneness", () => {
    expect(OPTION_TEMPLATES.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        "Condiments", "Condiment amount", "Protein doneness", "Eggs", "Spice level", "Bread / bun", "Sides",
        "Dressings", "Cheese", "Add protein", "Remove ingredients", "Size", "Dietary swaps", "Drink options",
      ])
    );
    expect(OPTION_TEMPLATES).toHaveLength(14);
  });
});

describe("customizationKey", () => {
  it("ignores order and removed defaults", () => {
    const a = { v: 1, groups: { b: [{ option_id: "y" }, { option_id: "x" }], a: [{ option_id: "k", level: "none" }] } };
    const b = { v: 1, groups: { a: [], b: [{ option_id: "x" }, { option_id: "y" }] } };
    expect(customizationKey(a)).toBe(customizationKey(b));
  });
  it("tells notes and levels apart", () => {
    const base = { v: 1, groups: { a: [{ option_id: "k", level: "regular" }] } };
    expect(customizationKey(base)).not.toBe(customizationKey({ ...base, note: "hi" }));
    expect(customizationKey(base)).not.toBe(customizationKey({ v: 1, groups: { a: [{ option_id: "k", level: "extra" }] } }));
  });
});

describe("helpers", () => {
  it("defaultPicks starts amounts at Regular", () => {
    expect(defaultPicks(groupsFor("burger"))).toEqual({
      size: [{ option_id: "reg" }],
      cond: [{ option_id: "ketchup", level: "regular" }],
      addons: [],
    });
  });
  it("groupRuleText", () => {
    expect(groupRuleText({ min: 1, max: 1 })).toBe("Required · pick 1");
    expect(groupRuleText({ min: 0, max: null })).toBe("Optional");
    expect(groupRuleText({ min: 0, max: 2 })).toBe("Optional · pick up to 2");
  });
});

