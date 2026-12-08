import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_FOOD_TAGS,
  FOOD_TAG_GROUPS,
  MAX_FOOD_TAG_LENGTH,
  blockedTermCandidates,
  canonicalFoodTag,
  cleanFoodTags,
  containsBlockedTerm,
  foodTagProblem,
  foodTagsProblem,
  normalizeFoodTag,
} from "./food-tags";
import { sha256Hex } from "./sha256";

const hash = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

describe("sha256Hex", () => {
  it("matches node:crypto", () => {
    for (const s of ["", "a", "abc", "korean bbq", "x".repeat(55), "x".repeat(56), "y".repeat(130), "Crème brûlée", "日本"]) {
      expect(sha256Hex(s)).toBe(hash(s));
    }
  });
});

describe("default tags", () => {
  it("are all valid, unique and short enough", () => {
    expect(new Set(DEFAULT_FOOD_TAGS.map((t) => t.toLowerCase())).size).toBe(DEFAULT_FOOD_TAGS.length);
    for (const tag of DEFAULT_FOOD_TAGS) {
      expect(foodTagProblem(tag), tag).toBeNull();
      expect(tag.length).toBeLessThanOrEqual(MAX_FOOD_TAG_LENGTH);
    }
    expect(FOOD_TAG_GROUPS.length).toBeGreaterThan(5);
  });
});

describe("normalizing", () => {
  it("trims, collapses spaces and straightens apostrophes", () => {
    expect(normalizeFoodTag("  Grandma’s   Pies ")).toBe("Grandma's Pies");
  });

  it("uses a default's spelling when it matches one", () => {
    expect(canonicalFoodTag("korean")).toBe("Korean");
    expect(canonicalFoodTag("bbq")).toBe("BBQ");
    expect(canonicalFoodTag("Detroit pizza")).toBe("Detroit pizza");
  });

  it("capitalizes a tag typed all in lowercase, keeps typed capitals", () => {
    expect(canonicalFoodTag("birria tacos")).toBe("Birria Tacos");
    expect(canonicalFoodTag("detroit-style pizza")).toBe("Detroit-Style Pizza");
    expect(canonicalFoodTag("mom's recipes")).toBe("Mom's Recipes");
    expect(canonicalFoodTag("BBQ ribs")).toBe("BBQ ribs");
  });

  it("drops case-insensitive duplicates and keeps the first", () => {
    expect(cleanFoodTags(["Korean", "korean ", "Birria", "birria"])).toEqual(["Korean", "Birria"]);
  });
});

describe("foodTagProblem", () => {
  it("accepts ordinary custom tags, accents included", () => {
    for (const tag of ["Birria", "Detroit-Style Pizza", "Mom's Recipes", "Crème Brûlée", "Açaí Bowls", "St. Louis BBQ", "7 Layer Dip"]) {
      expect(foodTagProblem(tag), tag).toBeNull();
    }
  });

  it("enforces length, characters and a letter", () => {
    expect(foodTagProblem("a")).toMatch(/at least 2/);
    expect(foodTagProblem("x".repeat(21))).toMatch(/up to 20/);
    expect(foodTagProblem("Tacos!")).toMatch(/letters, numbers/);
    expect(foodTagProblem("Pizza 🍕")).toMatch(/letters, numbers/);
    expect(foodTagProblem("123")).toMatch(/one letter/);
  });

  it("doesn't block food words that contain or resemble blocked words", () => {
    // Whole-word matching: no Scunthorpe problem.
    for (const tag of ["Cocktails", "Hoecakes", "Hell's Kitchen", "Grass-Fed Beef", "Assam Tea", "Shiitake", "Spices & Rubs", "Nigerian", "Sauerkraut", "Crackers", "Dim Sum", "Bass", "Scunthorpe Pies"]) {
      expect(containsBlockedTerm(tag), tag).toBe(false);
    }
  });

  it("blocks disguised forms of a blocked word", () => {
    // Built from pieces so the word isn't spelled out in this file.
    const w = ["sh", "it"].join("");
    for (const tag of [w, `${w}ty food`, `${w.toUpperCase()} Tacos`, "sh1t", "shiiiit", w.split("").join(" "), `${w}s`]) {
      expect(containsBlockedTerm(tag), tag).toBe(true);
      expect(foodTagProblem(tag)).toMatch(/isn't allowed/);
    }
  });

  it("forms candidates like the database function does", () => {
    // 3 -> e; 8 isn't mapped, so it splits words.
    expect(blockedTermCandidates("Gr8 B33f Pies")).toEqual(["gr", "beef", "bef", "pies", "pie", "grbeefpies", "grbefpies", "grbeefpie"]);
  });
});

describe("foodTagsProblem", () => {
  it("allows up to 10 tags", () => {
    expect(foodTagsProblem(DEFAULT_FOOD_TAGS.slice(0, 10))).toBeNull();
    expect(foodTagsProblem(DEFAULT_FOOD_TAGS.slice(0, 11))).toMatch(/up to 10/);
  });

  it("counts duplicates once", () => {
    expect(foodTagsProblem([...DEFAULT_FOOD_TAGS.slice(0, 10), "american"])).toBeNull();
  });
});

describe("blocked list", () => {
  it("is the same in the migration", () => {
    const source = readFileSync(new URL("./food-tags.ts", import.meta.url), "utf8");
    const sql = readFileSync(new URL("../../../supabase/migrations/0087_vendor_food_tags.sql", import.meta.url), "utf8");
    const fromTs = [...source.matchAll(/"([0-9a-f]{64})"/g)].map((m) => m[1]).sort();
    const fromSql = [...sql.matchAll(/'([0-9a-f]{64})'/g)].map((m) => m[1]).sort();
    expect(fromTs.length).toBeGreaterThan(50);
    expect(fromSql).toEqual(fromTs);
  });
});
