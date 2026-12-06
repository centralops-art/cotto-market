// vendor-media bucket limits (migration 0029): checked before uploading so the
// cook gets a clear message instead of a storage error.
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Problem with a picked image file, or null if it can be uploaded. */
export function imageFileProblem(file: { type: string; size: number }): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return "Use a JPEG, PNG or WebP image.";
  if (file.size > MAX_IMAGE_BYTES) return "That image is over 10 MB. Use a smaller one.";
  return null;
}
