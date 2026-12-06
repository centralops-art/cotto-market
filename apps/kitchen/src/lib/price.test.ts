import { describe, expect, it } from "vitest";
import { centsToPriceInput, parsePriceToCents } from "./price";

describe("parsePriceToCents", () => {
  it("reads dollar amounts exactly (no float rounding)", () => {
    expect(parsePriceToCents("12.50")).toBe(1250);
    expect(parsePriceToCents("12.5")).toBe(1250);
    expect(parsePriceToCents("12")).toBe(1200);
    expect(parsePriceToCents("12.")).toBe(1200);
    expect(parsePriceToCents("$4.99")).toBe(499);
    expect(parsePriceToCents(" 0.29 ")).toBe(29);
    expect(parsePriceToCents(".5")).toBe(50);
    expect(parsePriceToCents("0")).toBe(0);
    expect(parsePriceToCents("1.13")).toBe(113);
  });
  it("refuses anything else", () => {
    for (const bad of ["", "abc", "-2", "12.345", "1e3", "1,000", "12..5", "$"]) {
      expect(parsePriceToCents(bad)).toBeNull();
    }
  });
});

describe("centsToPriceInput", () => {
  it("shows two decimals", () => {
    expect(centsToPriceInput(1250)).toBe("12.50");
    expect(centsToPriceInput(5)).toBe("0.05");
  });
});
