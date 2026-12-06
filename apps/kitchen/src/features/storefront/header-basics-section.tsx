"use client";

import { storefrontBasicsSchema } from "@cotto/shared";
import { useRef, useState } from "react";
import { Button } from "@/components/button";
import { errorMessage, Field, inputClass, SaveStatus, Section } from "@/components/form";
import { uploadVendorImage } from "@/lib/upload";

interface Props {
  vendorId: string;
  headerImageUrl: string | null;
  storefrontName: string;
  tagline: string | null;
  onSaveBasics: (values: { storefrontName: string; tagline: string }) => Promise<void>;
  onHeaderImageUploaded: (url: string) => Promise<void>;
}

export function HeaderBasicsSection(props: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(props.storefrontName);
  const [tagline, setTagline] = useState(props.tagline ?? "");
  const [fieldErrors, setFieldErrors] = useState<{ storefrontName?: string; tagline?: string }>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function onPickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setSaved(null);
    setUploading(true);
    try {
      const url = await uploadVendorImage(props.vendorId, file, "header");
      await props.onHeaderImageUploaded(url);
      setSaved("Header image updated.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(null);
    const parsed = storefrontBasicsSchema.safeParse({ storefrontName: name, tagline });
    if (!parsed.success) {
      const errs: typeof fieldErrors = {};
      for (const issue of parsed.error.issues) errs[issue.path[0] as keyof typeof errs] ??= issue.message;
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      await props.onSaveBasics({ storefrontName: parsed.data.storefrontName, tagline: parsed.data.tagline ?? "" });
      setSaved("Saved.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section id="header" title="Header" description="Your storefront's name, tagline and header image.">
      {props.headerImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- user image from storage, any size
        <img src={props.headerImageUrl} alt="Your header image" className="h-40 w-full rounded-lg object-cover" />
      )}
      <div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPickImage} />
        <Button type="button" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? "Uploading..." : props.headerImageUrl ? "Replace header image" : "Upload header image"}
        </Button>
        <p className="mt-1 text-xs text-muted-foreground">JPEG, PNG or WebP, up to 10 MB.</p>
      </div>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Storefront name" error={fieldErrors.storefrontName}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Tagline" error={fieldErrors.tagline}>
          <input className={inputClass} value={tagline} onChange={(e) => setTagline(e.target.value)} />
        </Field>
        <SaveStatus error={error} saved={!!saved} savedText={saved ?? undefined} />
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save header & basics"}
        </Button>
      </form>
    </Section>
  );
}
