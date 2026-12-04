// Server-only functions (the cron-* jobs pg_cron calls with the service-role
// key, HANDOFF.md §55): refuse every other caller. Before this, the app's
// public anon key could start a cron run.
//
// The gateway verifies the JWT signature first (verify_jwt is on for these
// functions; a forged token gets 401 before this code runs), so the role
// claim can be trusted. An exact match with this project's service-role key
// is accepted too.

/** Role claim of the bearer token, or null. */
export function jwtRole(authHeader: string | null): string | null {
  const token = authHeader?.replace(/^Bearer\s+/i, "");
  const payload = token?.split(".")[1];
  if (!payload) return null;
  try {
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role ?? null;
  } catch {
    return null;
  }
}

export function isServiceRoleCaller(req: Request): boolean {
  const header = req.headers.get("Authorization");
  const token = header?.replace(/^Bearer\s+/i, "");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (token && serviceKey && token === serviceKey) return true;
  return jwtRole(header) === "service_role";
}

/** A 403 response for anyone but the service role, else null. */
export function requireServiceRole(req: Request, headers: Record<string, string> = {}): Response | null {
  if (isServiceRoleCaller(req)) return null;
  return new Response(JSON.stringify({ error: "Not authorized" }), {
    status: 403,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
