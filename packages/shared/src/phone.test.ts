import { describe, expect, it } from "vitest";
import { formatUsPhone, needsPhoneVerification, usPhoneToE164 } from "./phone";

describe("usPhoneToE164", () => {
  it("accepts common US formats", () => {
    for (const input of ["(847) 555-1234", "847.555.1234", "8475551234", "1 847 555 1234", "+1 (847) 555-1234", " 847-555-1234 "]) {
      expect(usPhoneToE164(input), input).toBe("+18475551234");
    }
  });
  it("refuses numbers that can't be US mobile numbers", () => {
    for (const input of ["555-1234", "047 555 1234", "847 155 1234", "+44 20 7946 0958", "2 847 555 1234", "", "abc"]) {
      expect(usPhoneToE164(input), input).toBeNull();
    }
  });
});

describe("formatUsPhone", () => {
  it("formats stored numbers for display", () => {
    expect(formatUsPhone("+18475551234")).toBe("(847) 555-1234");
    expect(formatUsPhone("847-555-1234")).toBe("(847) 555-1234");
    expect(formatUsPhone("12345")).toBe("12345");
    expect(formatUsPhone(null)).toBe("");
  });
});

describe("needsPhoneVerification", () => {
  it("asks new and changed numbers, not existing exempt ones", () => {
    expect(needsPhoneVerification({ phone: null })).toBe(true);
    expect(needsPhoneVerification({ phone: "+18475551234", phone_verified_at: null, phone_verification_exempt: false })).toBe(true);
    expect(needsPhoneVerification({ phone: "+18475551234", phone_verified_at: "2026-12-06T00:00:00Z", phone_verification_exempt: false })).toBe(false);
    expect(needsPhoneVerification({ phone: "847-555-1234", phone_verified_at: null, phone_verification_exempt: true })).toBe(false);
  });
  it("doesn't block anyone before the columns exist", () => {
    expect(needsPhoneVerification({ phone: "847-555-1234" })).toBe(false);
  });
});
