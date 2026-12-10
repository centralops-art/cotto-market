import { NextResponse } from "next/server";
import { parseViewFilter } from "@/lib/admin-access";
import { requireGlobalAdmin, VIEW_FILTER_COOKIE } from "@/lib/require-admin";

/** Sets the Global Admin's "Show" filter. It only narrows what lists and
 * counts show; it never changes what anyone may do. */
export async function POST(request: Request) {
  const admin = await requireGlobalAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const value = ((await request.json().catch(() => null)) as { value?: unknown } | null)?.value;
  if (typeof value !== "string" || (value !== "" && !parseViewFilter(value))) {
    return NextResponse.json({ error: "Invalid filter" }, { status: 400 });
  }

  const response = NextResponse.json({ ok: true });
  const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" } as const;
  // Session cookie: a new browser session starts unfiltered.
  response.cookies.set(VIEW_FILTER_COOKIE, value, value ? options : { ...options, maxAge: 0 });
  return response;
}
