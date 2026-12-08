"use client";

import {
  FOOD_TAG_GROUPS,
  MAX_FOOD_TAG_LENGTH,
  MAX_FOOD_TAGS,
  canonicalFoodTag,
  cleanFoodTags,
  foodTagKey,
  foodTagProblem,
  foodTagsProblem,
} from "@cotto/shared";
import { useState } from "react";
import { Button } from "@/components/button";
import { Chip, errorMessage, inputClass, SaveStatus, Section } from "@/components/form";

/** Food tags (HANDOFF.md §63 group 2), same rules as the app's section. The
 * database re-checks every rule on save (0087). */
export function FoodTagsSection({ value, onSave }: { value: string[]; onSave: (tags: string[]) => Promise<void> }) {
  const [selected, setSelected] = useState<string[]>(() => cleanFoodTags(value));
  const [custom, setCustom] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedKeys = new Set(selected.map(foodTagKey));
  const full = selected.length >= MAX_FOOD_TAGS;

  function changed(next: string[]) {
    setSaved(false);
    setError(null);
    setSelected(next);
  }

  function toggle(tag: string) {
    const key = foodTagKey(tag);
    if (selectedKeys.has(key)) changed(selected.filter((t) => foodTagKey(t) !== key));
    else if (!full) changed([...selected, tag]);
  }

  function addCustom(event?: React.FormEvent) {
    event?.preventDefault();
    const tag = canonicalFoodTag(custom);
    const problem = foodTagProblem(tag);
    if (problem) return setCustomError(problem);
    if (selectedKeys.has(foodTagKey(tag))) return setCustomError("You already have that tag.");
    if (full) return setCustomError(`You can have up to ${MAX_FOOD_TAGS} tags. Remove one first.`);
    setCustomError(null);
    setCustom("");
    changed([...selected, tag]);
  }

  async function onSubmit() {
    const problem = foodTagsProblem(selected);
    if (problem) return setError(problem);
    setSaving(true);
    setSaved(false);
    try {
      await onSave(cleanFoodTags(selected));
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section
      id="food-tags"
      title="Food tags"
      description={`Pick up to ${MAX_FOOD_TAGS} tags for the food you offer. They show on your Browse card and help customers find you in search and filters.`}
    >
      <div>
        <p className="text-sm font-semibold">
          Your tags ({selected.length}/{MAX_FOOD_TAGS})
        </p>
        {selected.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">No tags yet.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Your food tags">
            {selected.map((tag) => (
              <Chip key={foodTagKey(tag)} on disabled={saving} onClick={() => toggle(tag)} aria-label={`Remove ${tag}`}>
                {tag} ✕
              </Chip>
            ))}
          </div>
        )}
      </div>

      {FOOD_TAG_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="text-sm font-semibold">{group.title}</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={group.title}>
            {group.tags.map((tag) => {
              const on = selectedKeys.has(foodTagKey(tag));
              return (
                <Chip key={tag} on={on} disabled={saving || (!on && full)} onClick={() => toggle(tag)}>
                  {tag}
                </Chip>
              );
            })}
          </div>
        </div>
      ))}

      <form onSubmit={addCustom} className="space-y-1">
        <label className="block text-sm font-semibold" htmlFor="custom-food-tag">
          Add your own
        </label>
        <div className="flex gap-2">
          <input
            id="custom-food-tag"
            className={inputClass}
            placeholder="Birria"
            value={custom}
            maxLength={MAX_FOOD_TAG_LENGTH + 5}
            disabled={saving}
            onChange={(e) => {
              setCustom(e.target.value);
              setCustomError(null);
            }}
          />
          <Button type="submit" variant="outline" disabled={saving || !custom.trim()}>
            Add
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Up to {MAX_FOOD_TAG_LENGTH} characters.</p>
        {customError && (
          <p role="alert" className="text-sm text-destructive">
            {customError}
          </p>
        )}
      </form>

      <SaveStatus error={error} saved={saved} />
      <Button type="button" disabled={saving} onClick={onSubmit}>
        {saving ? "Saving..." : "Save food tags"}
      </Button>
    </Section>
  );
}
