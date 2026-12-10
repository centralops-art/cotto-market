"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LEVEL_DESCRIPTIONS, LEVEL_LABELS, type AdminLevel, type AdminUser } from "@/lib/admin-access";

type Target = Pick<AdminUser, "id" | "full_name" | "level" | "region_ids" | "zip_codes" | "is_active">;
type Region = { id: string; name: string; zip_codes: string[] };

const inputClass = "rounded-md border border-input bg-transparent px-3 py-1.5 text-sm";

const parseZipText = (text: string) => text.split(/[\s,;]+/).filter(Boolean);

/** Add an admin (`target` null) or change one. The server checks every rule
 * again (lib/admin-access.ts adminChangeProblem). */
export function AdminForm({ target, levels, regions }: { target: Target | null; levels: AdminLevel[]; regions: Region[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState(target?.full_name ?? "");
  // New admins start as View: the founder's default.
  const [level, setLevel] = useState<AdminLevel>(target?.level ?? (levels.includes("regional_view") ? "regional_view" : levels[0]));
  const [regionIds, setRegionIds] = useState<string[]>(target?.region_ids ?? []);
  const [zipText, setZipText] = useState((target?.zip_codes ?? []).join(", "));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isRegional = level === "regional_edit" || level === "regional_view";
  const zips = parseZipText(zipText);
  const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  async function save(isActive = target?.is_active ?? true) {
    setLoading(true);
    setError(null);
    setNotice(null);
    const res = await fetch(target ? `/api/admin/admins/${target.id}` : "/api/admin/admins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: name,
        level,
        region_ids: isRegional ? regionIds : [],
        zip_codes: level === "local_view" ? zips : [],
        ...(target ? { is_active: isActive } : { email }),
      }),
    });
    const result = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
    setLoading(false);
    if (result.error) return setError(result.error);
    if (!target) {
      if (result.emailError) {
        // Stay here so the reason is seen: the account itself was added.
        setNotice(`${name} was added, but the email didn't send (${result.emailError}). Tell them to sign in at this site's login page.`);
        setEmail("");
        return router.refresh();
      }
      return router.push("/dashboard/admins");
    }
    setNotice("Saved.");
    router.refresh();
  }

  function switchOff() {
    if (window.confirm(`Switch off ${name}'s access? They'll be signed out of this site right away. You can switch it back on later.`)) save(false);
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {!target && (
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input type="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input required maxLength={80} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        <span className="text-xs text-muted-foreground">Other admins see this on the reviews and applications they claim.</span>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm">Permission level</legend>
        {levels.map((l) => (
          <label key={l} className="flex items-start gap-3 rounded-md border border-border p-3 text-sm has-[:checked]:border-primary">
            <input type="radio" name="level" className="mt-0.5" checked={level === l} onChange={() => setLevel(l)} />
            <span>
              <span className="font-medium">{LEVEL_LABELS[l]}</span>
              <span className="block text-muted-foreground">{LEVEL_DESCRIPTIONS[l]}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {isRegional && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm">Regions they manage</legend>
          {regions.map((r) => (
            <label key={r.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={regionIds.includes(r.id)} onChange={() => setRegionIds(toggle(regionIds, r.id))} />
              {r.name}
            </label>
          ))}
        </fieldset>
      )}

      {level === "local_view" && (
        <div className="flex flex-col gap-3 text-sm">
          <label className="flex flex-col gap-1">
            ZIP codes they manage
            <textarea
              className={`${inputClass} min-h-20 font-mono`}
              value={zipText}
              onChange={(e) => setZipText(e.target.value)}
              placeholder="60201, 60202"
            />
          </label>
          {regions.map((r) => (
            <div key={r.id}>
              <p className="mb-1 text-muted-foreground">{r.name}: click a ZIP to add or remove it</p>
              <div className="flex flex-wrap gap-1.5">
                {r.zip_codes.map((z) => (
                  <button
                    key={z}
                    type="button"
                    aria-pressed={zips.includes(z)}
                    className="rounded-full border border-border px-2.5 py-0.5 font-mono text-xs hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    onClick={() => setZipText(toggle(zips, z).join(", "))}
                  >
                    {z}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {notice && <p className="text-sm">{notice}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={loading}>
          {loading ? "Saving..." : target ? "Save" : "Add and email them"}
        </Button>
        {target &&
          (target.is_active ? (
            <Button type="button" variant="outline" disabled={loading} onClick={switchOff}>
              Switch off access
            </Button>
          ) : (
            <Button type="button" variant="outline" disabled={loading} onClick={() => save(true)}>
              Switch access back on
            </Button>
          ))}
      </div>
    </form>
  );
}
