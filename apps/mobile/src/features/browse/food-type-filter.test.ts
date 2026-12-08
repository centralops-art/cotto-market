import { describe, expect, it } from "vitest";
import { buildFoodTypeOptions, matchesFoodTypes } from "./food-type-filter";

describe("buildFoodTypeOptions", () => {
  it("lists only tags in use, most kitchens first, with counts", () => {
    const options = buildFoodTypeOptions([
      { food_tags: ["Mexican", "Desserts"] },
      { food_tags: ["mexican", "Birria"] },
      { food_tags: [] },
      { food_tags: null },
    ]);
    expect(options).toEqual([
      { key: "mexican", label: "Mexican", count: 2 },
      { key: "birria", label: "Birria", count: 1 },
      { key: "desserts", label: "Desserts", count: 1 },
    ]);
  });

  it("uses a default's spelling, else the most common custom spelling", () => {
    const options = buildFoodTypeOptions([{ food_tags: ["bbq"] }, { food_tags: ["Birria Tacos"] }, { food_tags: ["Birria Tacos"] }, { food_tags: ["birria tacos"] }]);
    expect(options.map((o) => o.label)).toEqual(["Birria Tacos", "BBQ"]);
  });

  it("counts a kitchen once even if it repeats a tag", () => {
    expect(buildFoodTypeOptions([{ food_tags: ["Vegan", "vegan"] }])).toEqual([{ key: "vegan", label: "Vegan", count: 1 }]);
  });
});

describe("matchesFoodTypes", () => {
  const v = { food_tags: ["Korean", "Dumplings"] };
  it("matches everything when nothing is picked", () => {
    expect(matchesFoodTypes(v, [])).toBe(true);
    expect(matchesFoodTypes({ food_tags: null }, [])).toBe(true);
  });
  it("matches any picked type, case-insensitively", () => {
    expect(matchesFoodTypes(v, ["vegan", "korean"])).toBe(true);
    expect(matchesFoodTypes(v, ["vegan"])).toBe(false);
    expect(matchesFoodTypes({ food_tags: null }, ["korean"])).toBe(false);
  });
});
