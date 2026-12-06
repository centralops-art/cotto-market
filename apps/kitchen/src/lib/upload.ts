import { imageFileProblem } from "./image-file";
import { supabase } from "./supabase";

/** Uploads to the public vendor-media bucket under the kitchen's folder (same
 * paths as the app's uploadVendorImage) and returns the public URL. Storage
 * policies only allow the kitchen's owner to write there. */
export async function uploadVendorImage(vendorId: string, file: File, subfolder?: string): Promise<string> {
  const problem = imageFileProblem(file);
  if (problem) throw new Error(problem);
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[file.type] ?? "jpg";
  const path = `${vendorId}/${subfolder ? `${subfolder}/` : ""}${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from("vendor-media").upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw error;
  return supabase.storage.from("vendor-media").getPublicUrl(path).data.publicUrl;
}
