"use client";

import { businessBasicsSchema, VENDOR_TYPE_LABELS, VENDOR_TYPES, type VendorType } from "@cotto/shared";
import { useState } from "react";
import { Button } from "@/components/button";
import { Chip, errorMessage, SaveStatus, Section } from "@/components/form";

export function VendorTypesSection({ value, onSave }: { value: string[]; onSave: (types: VendorType[]) => Promise<void> }) {
  const [selected, setSelected] = useState<VendorType[]>(() => VENDOR_TYPES.filter((t) => value.includes(t)));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(type: VendorType) {
    setSaved(false);
    setError(null);
    setSelected((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  }

  async function onSubmit() {
    setSaved(false);
    const result = businessBasicsSchema.shape.vendorTypes.safeParse(selected);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Choose at least one vendor type");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(VENDOR_TYPES.filter((t) => result.data.includes(t)));
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section
      id="types"
      title="Vendor type"
      description="Choose every way you sell. Customers can filter by these when browsing, so keep them current as your business changes."
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Vendor types">
        {VENDOR_TYPES.map((type) => (
          <Chip key={type} on={selected.includes(type)} disabled={saving} onClick={() => toggle(type)}>
            {VENDOR_TYPE_LABELS[type]}
          </Chip>
        ))}
      </div>
      <SaveStatus error={error} saved={saved} />
      <Button type="button" disabled={saving} onClick={onSubmit}>
        {saving ? "Saving..." : "Save vendor type"}
      </Button>
    </Section>
  );
}
