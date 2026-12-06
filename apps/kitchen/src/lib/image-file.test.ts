import { describe, expect, it } from "vitest";
import { imageFileProblem, MAX_IMAGE_BYTES } from "./image-file";

describe("imageFileProblem", () => {
  it("accepts JPEG, PNG and WebP up to 10 MB", () => {
    expect(imageFileProblem({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(imageFileProblem({ type: "image/png", size: MAX_IMAGE_BYTES })).toBeNull();
    expect(imageFileProblem({ type: "image/webp", size: 1 })).toBeNull();
  });
  it("refuses other types (the bucket would)", () => {
    expect(imageFileProblem({ type: "image/gif", size: 1000 })).toMatch(/JPEG, PNG or WebP/);
    expect(imageFileProblem({ type: "image/heic", size: 1000 })).toMatch(/JPEG, PNG or WebP/);
    expect(imageFileProblem({ type: "application/pdf", size: 1000 })).toMatch(/JPEG, PNG or WebP/);
  });
  it("refuses files over 10 MB", () => {
    expect(imageFileProblem({ type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 })).toMatch(/over 10 MB/);
  });
});
