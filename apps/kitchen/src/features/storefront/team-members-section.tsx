"use client";

import { formatUsPhone, teamMemberSchema, type Database } from "@cotto/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/button";
import { errorMessage, Field, inputClass, Section } from "@/components/form";
import { supabase } from "@/lib/supabase";
import { uploadVendorImage } from "@/lib/upload";

type TeamMember = Database["public"]["Tables"]["vendor_team_members"]["Row"];
type TeamDriver = Database["public"]["Tables"]["vendor_team_drivers"]["Row"];

const DRIVER_STATUS_LABELS: Record<TeamDriver["status"], string> = {
  pending_review: "Driver: waiting for Cotto review",
  active: "Driver: approved",
  rejected: "Driver: changes needed",
  suspended: "Driver: suspended",
};

function driverStatusText(record: TeamDriver | undefined): string | null {
  if (!record) return null;
  if (record.status === "active" && record.drivers_license_expires_on < new Date().toISOString().slice(0, 10)) {
    return "Driver: license expired";
  }
  return DRIVER_STATUS_LABELS[record.status];
}

export function TeamMembersSection({ vendorId }: { vendorId: string }) {
  const queryClient = useQueryClient();
  const photoRef = useRef<HTMLInputElement>(null);
  const [photoFor, setPhotoFor] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // The form adds a member (editingId null) or edits one (§61 group E).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ displayName: "", roleTitle: "", bio: "" });
  const [nameError, setNameError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const members = useQuery({
    queryKey: ["vendor_team_members", vendorId],
    queryFn: async () => {
      const { data, error: e } = await supabase.from("vendor_team_members").select("*").eq("vendor_id", vendorId).order("sort_order");
      if (e) throw e;
      return data;
    },
  });
  // Family drivers (0060) are set up in the app (license photos etc.); here
  // we only show their status.
  const drivers = useQuery({
    queryKey: ["vendor_team_drivers", vendorId],
    queryFn: async () => {
      const { data, error: e } = await supabase.from("vendor_team_drivers").select("*").eq("vendor_id", vendorId);
      if (e) throw e;
      return data;
    },
  });
  const driverByMember = new Map((drivers.data ?? []).map((d) => [d.team_member_id, d]));
  // Family drivers' verified phones (0086); added or changed in the app,
  // where the texted code is entered with the driver present.
  const phones = useQuery({
    queryKey: ["team_member_phones", vendorId],
    queryFn: async () => {
      const { data, error: e } = await supabase.from("team_member_phones").select("team_member_id, phone").eq("vendor_id", vendorId);
      if (e) throw e;
      return data;
    },
  });
  const phoneByMember = new Map((phones.data ?? []).map((p) => [p.team_member_id, p.phone]));

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["vendor_team_members", vendorId] });
    await queryClient.invalidateQueries({ queryKey: ["vendor_team_drivers", vendorId] });
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function closeForm() {
    setForm({ displayName: "", roleTitle: "", bio: "" });
    setNameError(undefined);
    setAdding(false);
    setEditingId(null);
  }

  function startEdit(member: TeamMember) {
    setForm({ displayName: member.display_name, roleTitle: member.role_title ?? "", bio: member.bio ?? "" });
    setNameError(undefined);
    setAdding(false);
    setEditingId(member.id);
  }

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    const parsed = teamMemberSchema.safeParse(form);
    if (!parsed.success) {
      setNameError(parsed.error.issues.find((i) => i.path[0] === "displayName")?.message ?? parsed.error.issues[0]?.message);
      return;
    }
    setNameError(undefined);
    const fields = { display_name: parsed.data.displayName, role_title: parsed.data.roleTitle || null, bio: parsed.data.bio || null };
    void run(async () => {
      const { error: e } = editingId
        ? await supabase.from("vendor_team_members").update(fields).eq("id", editingId)
        : await supabase.from("vendor_team_members").insert({ ...fields, vendor_id: vendorId, sort_order: members.data?.length ?? 0 });
      if (e) throw e;
      closeForm();
    });
  }

  function onRemove(member: TeamMember) {
    const message = driverByMember.has(member.id)
      ? `Remove ${member.display_name}? This also removes ${member.display_name}'s driver approval. Past deliveries keep their name.`
      : `Remove ${member.display_name} from your team?`;
    if (!window.confirm(message)) return;
    void run(async () => {
      const { error: e } = await supabase.from("vendor_team_members").delete().eq("id", member.id);
      if (e) throw e;
    });
  }

  function onPhotoPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const memberId = photoFor;
    if (!file || !memberId) return;
    void run(async () => {
      const url = await uploadVendorImage(vendorId, file, "team");
      const { error: err } = await supabase.from("vendor_team_members").update({ photo_url: url }).eq("id", memberId);
      if (err) throw err;
    });
  }

  const memberForm = (
    <form onSubmit={onSave} className="space-y-3 rounded-lg border border-border p-4">
      <Field label="Name" error={nameError}>
        <input className={inputClass} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
      </Field>
      <Field label="Role (optional)">
        <input className={inputClass} maxLength={60} value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} />
      </Field>
      <Field label="Bio (optional)">
        <textarea className={inputClass} rows={3} maxLength={500} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
      </Field>
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={closeForm}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : editingId ? "Save" : "Add"}
        </Button>
      </div>
    </form>
  );

  return (
    <Section id="team" title="Team" description="The people behind your kitchen, shown on your storefront. Family drivers are set up in the Cotto app.">
      <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPhotoPicked} />
      {members.data?.length === 0 && !adding && <p className="text-sm text-muted-foreground">No team members yet.</p>}
      <ul className="space-y-3">
        {members.data?.map((member) => {
          const driver = driverByMember.get(member.id);
          if (editingId === member.id) return <li key={member.id}>{memberForm}</li>;
          return (
            <li key={member.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
              {member.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- user image from storage
                <img src={member.photo_url} alt="" className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <div className="h-12 w-12 rounded-full bg-muted" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{member.display_name}</p>
                {member.role_title && <p className="text-sm text-muted-foreground">{member.role_title}</p>}
                {driver && <p className="text-xs text-muted-foreground">{driverStatusText(driver)}</p>}
                {driver && (
                  <p className={phoneByMember.has(member.id) ? "text-xs text-muted-foreground" : "text-xs text-amber-700"}>
                    {phoneByMember.has(member.id)
                      ? `Phone: ${formatUsPhone(phoneByMember.get(member.id))} (verified)`
                      : "Phone needed: add it in the Cotto app (Edit Storefront > Team)."}
                  </p>
                )}
                {driver?.rejected_reason && <p className="text-xs text-destructive">{driver.rejected_reason}</p>}
              </div>
              <div className="flex flex-col items-end gap-1">
                <Button variant="ghost" className="px-2 py-1" disabled={busy} onClick={() => startEdit(member)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  className="px-2 py-1"
                  disabled={busy}
                  onClick={() => {
                    setPhotoFor(member.id);
                    photoRef.current?.click();
                  }}
                >
                  {member.photo_url ? "Change photo" : "Add photo"}
                </Button>
                <Button variant="ghost" className="px-2 py-1 text-destructive" disabled={busy} onClick={() => onRemove(member)}>
                  Remove
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {adding ? (
        memberForm
      ) : editingId ? null : (
        <Button variant="outline" onClick={() => setAdding(true)}>
          Add team member
        </Button>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Section>
  );
}
