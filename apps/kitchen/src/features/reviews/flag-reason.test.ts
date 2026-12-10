import { describe, expect, it } from "vitest";
import { FLAG_REASONS, flagFormError, flagReasonText } from "./flag-reason";

describe("flagFormError", () => {
  it("needs a reason", () => {
    expect(flagFormError("", "rude")).not.toBeNull();
    expect(flagFormError("Fake or spam", "")).toBeNull();
  });
  it("needs details for something else", () => {
    expect(flagFormError("Something else", "  ")).not.toBeNull();
    expect(flagFormError("Something else", "Not our dish")).toBeNull();
  });
});

describe("flagReasonText", () => {
  it("joins the reason and details", () => {
    expect(flagReasonText("Fake or spam", " ")).toBe("Fake or spam");
    expect(flagReasonText("Fake or spam", " Never ordered ")).toBe("Fake or spam. Never ordered");
  });
  it("fits report_review's 500 characters", () => {
    for (const r of FLAG_REASONS) expect(flagReasonText(r, "x".repeat(2000)).length).toBeLessThanOrEqual(500);
  });
});
