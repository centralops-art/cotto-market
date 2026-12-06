"use client";

import {
  normalizeSocialLinks,
  parseSocialLinks,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  type SocialLinks,
  type SocialPlatform,
} from "@cotto/shared";
import { useState } from "react";
import { Button } from "@/components/button";
import { errorMessage, Field, inputClass, SaveStatus, Section } from "@/components/form";

export function SocialLinksSection({ value, onSave }: { value: unknown; onSave: (links: SocialLinks) => Promise<void> }) {
  const [inputs, setInputs] = useState<Partial<Record<SocialPlatform, string>>>(() => parseSocialLinks(value));
  const [errors, setErrors] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const result = normalizeSocialLinks(inputs);
    setErrors(result.errors);
    setError(null);
    setSaved(false);
    if (Object.keys(result.errors).length > 0) return;
    setSaving(true);
    try {
      await onSave(result.links);
      setInputs(result.links); // show the exact links customers will open
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section
      id="social"
      title="Social media"
      description="Add a username or profile link. These show on your storefront for everyone to see. Leave one blank to hide it."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {SOCIAL_PLATFORMS.map((platform) => (
            <Field key={platform} label={SOCIAL_PLATFORM_LABELS[platform]} error={errors[platform]}>
              <input
                className={inputClass}
                placeholder="Username or link"
                autoCapitalize="none"
                autoCorrect="off"
                maxLength={300}
                disabled={saving}
                value={inputs[platform] ?? ""}
                onChange={(e) => {
                  const text = e.target.value;
                  setSaved(false);
                  setInputs((prev) => ({ ...prev, [platform]: text }));
                  setErrors((prev) => ({ ...prev, [platform]: undefined }));
                }}
              />
            </Field>
          ))}
        </div>
        <SaveStatus error={error} saved={saved} />
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save social media"}
        </Button>
      </form>
    </Section>
  );
}
