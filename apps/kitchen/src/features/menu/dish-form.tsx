"use client";

import {
  ALLERGEN_LABELS,
  ALLERGENS,
  menuItemSchema,
  optionGroupsProblem,
  readOptionGroups,
  type Allergen,
  type Database,
  type MenuOptionGroup,
} from "@cotto/shared";
import { useRef, useState } from "react";
import { Button } from "@/components/button";
import { Chip, errorMessage, Field, inputClass } from "@/components/form";
import { centsToPriceInput, parsePriceToCents } from "@/lib/price";
import { uploadVendorImage } from "@/lib/upload";
import { OptionsSection } from "./options-section";

type MenuItem = Database["public"]["Tables"]["menu_items"]["Row"];
type MenuCategory = Database["public"]["Tables"]["menu_categories"]["Row"];

const MAX_IMAGES = 5; // same as the app

export interface DishValues {
  name: string;
  description: string | null;
  ingredients: string | null;
  priceCents: number;
  allergens: Allergen[];
  imageUrls: string[];
  categoryId: string | null;
  optionGroups: MenuOptionGroup[];
  allowSpecialInstructions: boolean;
}

interface Props {
  vendorId: string;
  categories: MenuCategory[];
  categoryId: string | null;
  existing?: MenuItem;
  onCancel: () => void;
  onSave: (values: DishValues) => Promise<void>;
}

/** Same fields as the app's ItemForm (menu-builder/item-form.tsx), plus a
 * category picker so a dish can move (or be put back after its category was
 * deleted). */
export function DishForm({ vendorId, categories, categoryId: initialCategory, existing, onCancel, onSave }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [ingredients, setIngredients] = useState(existing?.ingredients ?? "");
  const [price, setPrice] = useState(existing ? centsToPriceInput(existing.price_cents) : "");
  const [allergens, setAllergens] = useState<Allergen[]>(
    () => ALLERGENS.filter((a) => (existing?.allergens ?? []).includes(a))
  );
  const [imageUrls, setImageUrls] = useState<string[]>(existing?.image_urls ?? []);
  const [categoryId, setCategoryId] = useState<string | null>(initialCategory);
  const [optionGroups, setOptionGroups] = useState<MenuOptionGroup[]>(() => readOptionGroups(existing?.option_groups));
  const [allowNote, setAllowNote] = useState(existing?.allow_special_instructions ?? true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPickImages(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_IMAGES - imageUrls.length);
    e.target.value = "";
    if (!files.length) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of files) {
        const url = await uploadVendorImage(vendorId, file, "menu-items");
        setImageUrls((prev) => [...prev, url]);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  function moveImage(index: number, direction: -1 | 1) {
    setImageUrls((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const priceCents = parsePriceToCents(price);
    if (priceCents === null) {
      setError("Enter a price in dollars, like 12.50.");
      return;
    }
    const parsed = menuItemSchema.safeParse({ name, description, ingredients, priceCents, allergens });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the dish details.");
      return;
    }
    // Trim names first, so stray spaces never block a save.
    const cleanGroups = optionGroups.map((g) => ({
      ...g,
      name: g.name.trim(),
      options: g.options.map((o) => ({ ...o, name: o.name.trim() })),
    }));
    const optionsProblem = optionGroupsProblem(cleanGroups);
    if (optionsProblem) {
      setError(optionsProblem);
      return;
    }
    setSaving(true);
    try {
      await onSave({
        name: parsed.data.name,
        description: parsed.data.description || null,
        ingredients: parsed.data.ingredients || null,
        priceCents: parsed.data.priceCents,
        allergens: parsed.data.allergens,
        imageUrls,
        categoryId,
        optionGroups: cleanGroups,
        allowSpecialInstructions: allowNote,
      });
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-lg border border-primary/40 bg-background p-4">
      <h4 className="font-bold">{existing ? `Edit ${existing.name}` : "New dish"}</h4>

      <div>
        <p className="mb-2 text-sm font-semibold">Photos</p>
        <div className="flex flex-wrap gap-3">
          {imageUrls.map((url, i) => (
            <div key={url} className="w-24 space-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element -- user image from storage */}
              <img src={url} alt={`Photo ${i + 1}`} className="h-24 w-24 rounded-lg object-cover" />
              <div className="flex justify-between text-xs">
                <button type="button" className="font-semibold disabled:opacity-30" disabled={i === 0} onClick={() => moveImage(i, -1)} aria-label={`Move photo ${i + 1} earlier`}>
                  ←
                </button>
                <button
                  type="button"
                  className="font-semibold text-destructive"
                  onClick={() => setImageUrls((prev) => prev.filter((u) => u !== url))}
                  aria-label={`Remove photo ${i + 1}`}
                >
                  Remove
                </button>
                <button type="button" className="font-semibold disabled:opacity-30" disabled={i === imageUrls.length - 1} onClick={() => moveImage(i, 1)} aria-label={`Move photo ${i + 1} later`}>
                  →
                </button>
              </div>
            </div>
          ))}
          {imageUrls.length < MAX_IMAGES && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex h-24 w-24 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              {uploading ? "Uploading..." : "+ Photo"}
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPickImages} />
        <p className="mt-1 text-xs text-muted-foreground">Up to {MAX_IMAGES} photos. The first one is the main photo. JPEG, PNG or WebP, up to 10 MB each.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <Field label="Name">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Price ($)">
          <input className={inputClass} inputMode="decimal" placeholder="12.50" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      <Field label="Description">
        <textarea className={inputClass} rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label="Ingredients">
        <textarea className={inputClass} rows={2} maxLength={500} value={ingredients} onChange={(e) => setIngredients(e.target.value)} />
      </Field>
      <div>
        <p className="mb-2 text-sm font-semibold">Allergens</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Allergens">
          {ALLERGENS.map((a) => (
            <Chip
              key={a}
              on={allergens.includes(a)}
              onClick={() => setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : ALLERGENS.filter((x) => x === a || prev.includes(x))))}
            >
              {ALLERGEN_LABELS[a]}
            </Chip>
          ))}
        </div>
      </div>
      {categories.length > 0 && (
        <Field label="Category" className="max-w-xs">
          <select className={inputClass} value={categoryId ?? ""} onChange={(e) => setCategoryId(e.target.value || null)}>
            {categoryId === null && <option value="">No category (the app won&apos;t show it)</option>}
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <OptionsSection groups={optionGroups} onChange={setOptionGroups} allowNote={allowNote} onAllowNoteChange={setAllowNote} />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || uploading}>
          {saving ? "Saving..." : "Save dish"}
        </Button>
      </div>
    </form>
  );
}
