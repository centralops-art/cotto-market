"use client";

import { defaultWeekHours, WEEKDAYS, weekHoursSchema, type WeekHours } from "@cotto/shared";
import { useState } from "react";
import { Button } from "@/components/button";
import { errorMessage, inputClass, SaveStatus, Section } from "@/components/form";
import { cn } from "@/lib/utils";

const DAY_LABELS: Record<(typeof WEEKDAYS)[number], string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

function coerce(value: unknown): WeekHours {
  const parsed = weekHoursSchema.safeParse(value);
  return parsed.success ? parsed.data : defaultWeekHours();
}

export function HoursSection({
  id,
  title,
  description,
  value,
  onSave,
}: {
  id: string;
  title: string;
  description?: string;
  value: unknown;
  onSave: (hours: WeekHours) => Promise<void>;
}) {
  const [hours, setHours] = useState<WeekHours>(() => coerce(value));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateDay(day: keyof WeekHours, patch: Partial<WeekHours[keyof WeekHours]>) {
    setSaved(false);
    setHours((prev) => ({ ...prev, [day]: { ...prev[day], ...patch } }));
  }

  async function onSubmit() {
    setSaved(false);
    const parsed = weekHoursSchema.safeParse(hours);
    if (!parsed.success) {
      setError("Enter an opening and closing time for every open day.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(parsed.data);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section id={id} title={title} description={description}>
      <div className="divide-y divide-border">
        {WEEKDAYS.map((day) => {
          const d = hours[day];
          return (
            <div key={day} className="flex flex-wrap items-center gap-3 py-2">
              <span className="w-24 text-sm font-semibold">{DAY_LABELS[day]}</span>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={d.closed} onChange={(e) => updateDay(day, { closed: e.target.checked })} />
                Closed
              </label>
              <div className={cn("flex items-center gap-2", d.closed && "invisible")}>
                <input
                  type="time"
                  aria-label={`${DAY_LABELS[day]} opens`}
                  className={cn(inputClass, "w-32")}
                  value={d.open}
                  onChange={(e) => updateDay(day, { open: e.target.value })}
                />
                <span className="text-muted-foreground">to</span>
                <input
                  type="time"
                  aria-label={`${DAY_LABELS[day]} closes`}
                  className={cn(inputClass, "w-32")}
                  value={d.close}
                  onChange={(e) => updateDay(day, { close: e.target.value })}
                />
              </div>
            </div>
          );
        })}
      </div>
      <SaveStatus error={error} saved={saved} />
      <Button type="button" disabled={saving} onClick={onSubmit}>
        {saving ? "Saving..." : `Save ${title.toLowerCase()}`}
      </Button>
    </Section>
  );
}
