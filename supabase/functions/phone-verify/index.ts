// Phone number verification by text message (HANDOFF.md §61 group E, 0086).
//
//   { action: "start", phone, teamMemberId? } -> { verificationId, phone }
//   { action: "check", verificationId, code }  -> { ok: true, phone }
//
// Without teamMemberId it verifies the caller's own number and, on success,
// saves it to profiles (phone, phone_verified_at, sms_opt_in). With one it
// verifies a team member's number (family drivers have no login) for a
// kitchen the caller owns and saves it to team_member_phones.
//
// Codes are texted from Cotto's own Twilio number (founder 2026-12-06), as an
// account notification; keep the message short and in that shape. Only the
// SHA-256 of "<verification id>:<code>" is stored.
//
// Limits (spend and abuse): 30 s between codes for one account, 5 codes an
// hour per account and per number, 10 a day per account; a code lasts 10
// minutes and allows 5 tries.
//
// Requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { usPhoneToE164 } from "../_shared/phone.ts";

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;
const RESEND_GAP_MS = 30 * 1000;
const PER_HOUR = 5;
const PER_DAY = 10;

async function sha256Hex(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function sixDigitCode(): string {
  // Rejection sampling so every code is equally likely.
  const buf = new Uint32Array(1);
  let n: number;
  do {
    crypto.getRandomValues(buf);
    n = buf[0]!;
  } while (n >= 4_294_000_000);
  return String(n % 1_000_000).padStart(6, "0");
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return json({ error: "Not signed in" }, 401);

    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      phone?: string;
      teamMemberId?: string | null;
      verificationId?: string;
      code?: string;
    };

    // A team member's number: only for a kitchen the caller owns.
    async function ownedTeamMember(teamMemberId: string) {
      const { data: member } = await service
        .from("vendor_team_members")
        .select("id, vendor_id, vendors!inner(owner_profile_id)")
        .eq("id", teamMemberId)
        .maybeSingle();
      const owner = (member?.vendors as unknown as { owner_profile_id: string } | null)?.owner_profile_id;
      return member && owner === user!.id ? member : null;
    }

    if (body.action === "start") {
      const phone = usPhoneToE164(body.phone ?? "");
      if (!phone) return json({ error: "Enter a 10-digit US mobile number." }, 400);

      const teamMemberId = body.teamMemberId ?? null;
      if (teamMemberId && !(await ownedTeamMember(teamMemberId))) {
        return json({ error: "That team member isn't on your kitchen." }, 403);
      }

      const now = Date.now();
      const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
      const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
      const [{ data: mine }, { count: phoneCount }] = await Promise.all([
        service.from("phone_verifications").select("created_at").eq("profile_id", user.id).gte("created_at", dayAgo).order("created_at", { ascending: false }),
        service.from("phone_verifications").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", hourAgo),
      ]);
      const recent = mine ?? [];
      const last = recent[0] ? Date.parse(recent[0].created_at) : 0;
      if (now - last < RESEND_GAP_MS) {
        return json({ error: "Please wait a few seconds before asking for another code." }, 429);
      }
      if (recent.length >= PER_DAY || recent.filter((r) => r.created_at >= hourAgo).length >= PER_HOUR || (phoneCount ?? 0) >= PER_HOUR) {
        return json({ error: "Too many codes requested. Try again in an hour, or contact support." }, 429);
      }

      const id = crypto.randomUUID();
      const code = sixDigitCode();
      const { error: insertError } = await service.from("phone_verifications").insert({
        id,
        profile_id: user.id,
        purpose: teamMemberId ? "team_member" : "profile",
        team_member_id: teamMemberId,
        phone,
        code_hash: await sha256Hex(`${id}:${code}`),
        expires_at: new Date(now + CODE_TTL_MS).toISOString(),
      });
      if (insertError) throw insertError;

      const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
      const token = Deno.env.get("TWILIO_AUTH_TOKEN");
      const from = Deno.env.get("TWILIO_FROM_NUMBER");
      if (!sid || !token || !from) throw new Error("Texting isn't set up (Twilio secrets missing).");

      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          To: phone,
          From: from,
          Body: `Cotto Marketplace: your verification code is ${code}. It expires in 10 minutes. Reply STOP to opt out.`,
        }),
      });
      if (!res.ok) {
        const detail = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
        await service.from("phone_verifications").delete().eq("id", id);
        await service.from("audit_log").insert({
          actor_profile_id: user.id,
          action: "phone_verify_send_failed",
          target_table: "profiles",
          target_id: user.id,
          reason: detail.message ?? `Twilio ${res.status}`,
          metadata: { twilio_code: detail.code ?? null, status: res.status, team_member_id: teamMemberId },
        });
        if (detail.code === 21610) {
          return json({ error: "This number has opted out of texts from Cotto. Text START to our number to opt back in, then try again." }, 400);
        }
        if (detail.code === 21211 || detail.code === 21614 || detail.code === 21408) {
          return json({ error: "That number can't receive texts. Use a mobile number." }, 400);
        }
        return json({ error: "We couldn't send the code just now. Try again in a minute." }, 502);
      }

      return json({ verificationId: id, phone });
    }

    if (body.action === "check") {
      const code = (body.code ?? "").replace(/\D/g, "");
      if (!body.verificationId || code.length !== 6) return json({ error: "Enter the 6-digit code." }, 400);

      const { data: v } = await service
        .from("phone_verifications")
        .select("*")
        .eq("id", body.verificationId)
        .eq("profile_id", user.id)
        .maybeSingle();
      if (!v || v.verified_at) return json({ error: "That code isn't valid any more. Send a new one." }, 400);
      if (Date.parse(v.expires_at) < Date.now()) return json({ error: "That code has expired. Send a new one." }, 400);
      if (v.attempts >= MAX_TRIES) return json({ error: "Too many tries. Send a new code." }, 400);

      await service.from("phone_verifications").update({ attempts: v.attempts + 1 }).eq("id", v.id);
      if (!sameText(await sha256Hex(`${v.id}:${code}`), v.code_hash)) {
        const left = MAX_TRIES - v.attempts - 1;
        return json({ error: left > 0 ? `That code doesn't match. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many tries. Send a new code." }, 400);
      }

      const verifiedAt = new Date().toISOString();
      if (v.purpose === "team_member") {
        const member = await ownedTeamMember(v.team_member_id);
        if (!member) return json({ error: "That team member isn't on your kitchen." }, 403);
        const { error } = await service
          .from("team_member_phones")
          .upsert({ team_member_id: member.id, vendor_id: member.vendor_id, phone: v.phone, verified_at: verifiedAt, updated_at: verifiedAt });
        if (error) throw error;
      } else {
        // Verifying is the consenting action for texts (the disclosure sits
        // below the phone field), same as completeProfile() before.
        const { error } = await service
          .from("profiles")
          .update({ phone: v.phone, phone_verified_at: verifiedAt, phone_verification_exempt: false, sms_opt_in: true })
          .eq("id", user.id);
        if (error) throw error;
      }
      await service.from("phone_verifications").update({ verified_at: verifiedAt }).eq("id", v.id);
      return json({ ok: true, phone: v.phone });
    }

    return json({ error: "action must be start or check" }, 400);
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
