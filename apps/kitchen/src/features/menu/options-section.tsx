"use client";

import {
  MAX_OPTION_GROUPS,
  MAX_OPTIONS_PER_GROUP,
  OPTION_NAME_MAX,
  OPTION_TEMPLATES,
  OPTION_TEMPLATE_CATEGORIES,
  SPECIAL_INSTRUCTIONS_MAX,
  groupFromTemplate,
  groupRuleText,
  newOptionId,
  type MenuOption,
  type MenuOptionGroup,
} from "@cotto/shared";
import { useState } from "react";
import { Chip, inputClass } from "@/components/form";
import { parsePriceToCents } from "@/lib/price";

// Kitchen website editor for a dish's choices (HANDOFF.md §63 group 5); same
// rules and templates as the app's options-editor.tsx. The section and each
// group fold away so a dish with many choices stays compact.

interface Props {
  groups: MenuOptionGroup[];
  onChange: (groups: MenuOptionGroup[]) => void;
  allowNote: boolean;
  onAllowNoteChange: (v: boolean) => void;
}

const caret = (open: boolean) => (open ? "▲" : "▼");

export function OptionsSection({ groups, onChange, allowNote, onAllowNoteChange }: Props) {
  const [open, setOpen] = useState(false);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  function updateGroup(id: string, patch: Partial<MenuOptionGroup>) {
    onChange(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function addGroup(g: MenuOptionGroup) {
    onChange(groups.concat([g]));
    setOpenGroupId(g.id);
    setPicking(false);
  }

  function moveGroup(index: number, delta: number) {
    const next = groups.slice();
    const moved = next.splice(index, 1)[0]!;
    next.splice(index + delta, 0, moved);
    onChange(next);
  }

  return (
    <div className="rounded-lg border border-border">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 p-3 text-left"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold">Choices &amp; extras</span>
          <span className="block truncate text-xs text-muted-foreground">
            {groups.length === 0 ? "None yet" : groups.map((g) => g.name.trim() || "Untitled").join(", ")}
          </span>
        </span>
        <span className="text-muted-foreground">{caret(open)}</span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-border p-3">
          <p className="text-xs text-muted-foreground">Sizes, sides, sauces and add-ons. Each choice can be free or cost extra.</p>

          {groups.map((g, index) => (
            <GroupEditor
              key={g.id}
              group={g}
              open={openGroupId === g.id}
              onToggle={() => setOpenGroupId((id) => (id === g.id ? null : g.id))}
              onChange={(patch) => updateGroup(g.id, patch)}
              onRemove={() => onChange(groups.filter((x) => x.id !== g.id))}
              onMoveUp={index > 0 ? () => moveGroup(index, -1) : undefined}
              onMoveDown={index < groups.length - 1 ? () => moveGroup(index, 1) : undefined}
            />
          ))}

          {groups.length < MAX_OPTION_GROUPS &&
            (picking ? (
              <div className="space-y-3 rounded-md bg-muted/50 p-3">
                <p className="text-sm font-semibold">Start from a template</p>
                {OPTION_TEMPLATE_CATEGORIES.map((cat) => (
                  <div key={cat}>
                    <p className="mb-1 text-xs uppercase text-muted-foreground">{cat}</p>
                    <div className="flex flex-wrap gap-2">
                      {OPTION_TEMPLATES.filter((t) => t.category === cat).map((t) => (
                        <Chip key={t.key} on={false} onClick={() => addGroup(groupFromTemplate(t))}>
                          {t.name}
                        </Chip>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded-md border border-border px-3 py-1.5 text-sm font-semibold hover:bg-muted"
                    onClick={() =>
                      addGroup({ id: newOptionId(), name: "", amounts: false, min: 0, max: null, options: [{ id: newOptionId(), name: "", price_cents: 0 }] })
                    }
                  >
                    Blank group
                  </button>
                  <button type="button" className="px-3 py-1.5 text-sm text-muted-foreground hover:underline" onClick={() => setPicking(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="w-full rounded-md border border-dashed border-border py-2 text-sm font-semibold text-primary hover:bg-muted"
                onClick={() => setPicking(true)}
              >
                + Add a group of choices
              </button>
            ))}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allowNote} onChange={(e) => onAllowNoteChange(e.target.checked)} />
            Let customers add special instructions ({SPECIAL_INSTRUCTIONS_MAX} characters)
          </label>
        </div>
      )}
    </div>
  );
}

interface GroupEditorProps {
  group: MenuOptionGroup;
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<MenuOptionGroup>) => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

function GroupEditor({ group: g, open, onToggle, onChange, onRemove, onMoveUp, onMoveDown }: GroupEditorProps) {
  function updateOption(id: string, patch: Partial<MenuOption>) {
    onChange({ options: g.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  }

  function toggleDefault(o: MenuOption) {
    const turningOn = !o.is_default;
    onChange({
      options: g.options.map((x) => {
        if (x.id === o.id) return { ...x, is_default: turningOn };
        if (turningOn && g.max === 1) return { ...x, is_default: false };
        return x;
      }),
    });
  }

  function setMax(value: string) {
    const max = value === "any" ? null : Number(value);
    onChange({ max, min: max === null ? g.min : Math.min(g.min, max) });
  }

  const maxChoices: number[] = [];
  for (let i = 1; i <= g.options.length; i++) maxChoices.push(i);

  return (
    <div className="rounded-md border border-border">
      <button type="button" className="flex w-full items-center justify-between gap-3 p-3 text-left" aria-expanded={open} onClick={onToggle}>
        <span className="min-w-0">
          <span className="block truncate text-sm">{g.name.trim() || "Untitled group"}</span>
          <span className="block text-xs text-muted-foreground">
            {groupRuleText(g)} · {g.options.length} choice{g.options.length === 1 ? "" : "s"}
            {g.amounts ? " · amounts" : ""}
          </span>
        </span>
        <span className="text-muted-foreground">{caret(open)}</span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-border p-3">
          <input
            className={inputClass}
            placeholder="Group name (e.g. Size)"
            maxLength={OPTION_NAME_MAX}
            value={g.name}
            onChange={(e) => onChange({ name: e.target.value })}
            aria-label="Group name"
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={g.min >= 1} onChange={(e) => onChange({ min: e.target.checked ? 1 : 0 })} />
              Required
            </label>
            <label className="flex items-center gap-2">
              Most a customer can pick
              <select className="rounded-md border border-border bg-background px-2 py-1" value={g.max === null ? "any" : String(g.max)} onChange={(e) => setMax(e.target.value)}>
                {maxChoices.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
                <option value="any">Any</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={g.amounts}
                onChange={(e) =>
                  onChange({
                    amounts: e.target.checked,
                    options: e.target.checked ? g.options : g.options.map((o) => ({ id: o.id, name: o.name, price_cents: o.price_cents, is_default: o.is_default })),
                  })
                }
              />
              Amounts (None, Lite, Regular, Extra)
            </label>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="w-16 font-normal" title="Picked to start">Default</th>
                <th className="font-normal">Choice</th>
                <th className="w-24 font-normal">Upcharge ($)</th>
                {g.amounts && <th className="w-24 font-normal">Extra ($)</th>}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {g.options.map((o) => (
                <tr key={o.id}>
                  <td className="py-1">
                    <input type="checkbox" checked={!!o.is_default} onChange={() => toggleDefault(o)} aria-label={`${o.name || "Choice"} picked to start`} />
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      className={inputClass}
                      placeholder="Choice"
                      maxLength={OPTION_NAME_MAX}
                      value={o.name}
                      onChange={(e) => updateOption(o.id, { name: e.target.value })}
                      aria-label="Choice name"
                    />
                  </td>
                  <td className="py-1 pr-2">
                    <CentsInput cents={o.price_cents} onChange={(price_cents) => updateOption(o.id, { price_cents })} label={`Upcharge for ${o.name || "choice"}`} />
                  </td>
                  {g.amounts && (
                    <td className="py-1 pr-2">
                      <CentsInput
                        cents={o.extra_price_cents ?? 0}
                        onChange={(extra_price_cents) => updateOption(o.id, { extra_price_cents })}
                        label={`Added cost for Extra ${o.name || "choice"}`}
                      />
                    </td>
                  )}
                  <td className="py-1 text-right">
                    <button
                      type="button"
                      className="text-destructive disabled:opacity-30"
                      disabled={g.options.length <= 1}
                      onClick={() => onChange({ options: g.options.filter((x) => x.id !== o.id) })}
                      aria-label={`Remove ${o.name || "choice"}`}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {g.options.length < MAX_OPTIONS_PER_GROUP && (
            <button
              type="button"
              className="text-sm font-semibold text-primary hover:underline"
              onClick={() => onChange({ options: g.options.concat([{ id: newOptionId(), name: "", price_cents: 0 }]) })}
            >
              + Add choice
            </button>
          )}

          <div className="flex flex-wrap gap-2 text-sm">
            {onMoveUp && (
              <button type="button" className="rounded-md border border-border px-3 py-1 hover:bg-muted" onClick={onMoveUp}>
                ↑ Up
              </button>
            )}
            {onMoveDown && (
              <button type="button" className="rounded-md border border-border px-3 py-1 hover:bg-muted" onClick={onMoveDown}>
                ↓ Down
              </button>
            )}
            <button type="button" className="ml-auto rounded-md border border-destructive/50 px-3 py-1 text-destructive hover:bg-destructive/10" onClick={onRemove}>
              Remove group
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Dollars field reporting whole cents; blank is free. */
function CentsInput({ cents, onChange, label }: { cents: number; onChange: (cents: number) => void; label: string }) {
  const [text, setText] = useState(cents ? (cents / 100).toFixed(2) : "");
  return (
    <input
      className={inputClass}
      inputMode="decimal"
      placeholder="Free"
      aria-label={label}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value.trim() === "") onChange(0);
        else {
          const parsed = parsePriceToCents(e.target.value);
          if (parsed !== null) onChange(parsed);
        }
      }}
    />
  );
}
