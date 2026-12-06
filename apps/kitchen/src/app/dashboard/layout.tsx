"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, buttonClass } from "@/components/button";
import { Logo } from "@/components/logo";
import { useAuth } from "@/lib/auth";
import { STATUS_TEXT } from "@/lib/kitchen-status";
import { supabase } from "@/lib/supabase";
import { useKitchen } from "@/lib/use-kitchen";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/storefront", label: "Storefront" },
  { href: "/dashboard/menu", label: "Menu" },
  { href: "/dashboard/analytics", label: "Analytics" },
];

/** Gate for every /dashboard page: signed in, and the account owns a
 * kitchen. This only decides what to draw; the database (RLS) is what keeps
 * one kitchen from reading or changing another's data. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, loading } = useAuth();
  const { data: kitchen, isLoading, error } = useKitchen();

  useEffect(() => {
    if (!loading && !session) router.replace("/");
  }, [loading, session, router]);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/");
  }

  if (loading || !session || isLoading) {
    return <p className="p-8 text-center text-muted-foreground">Loading...</p>;
  }

  if (error || !kitchen) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <Logo width={140} />
        <h1 className="text-xl font-bold">{error ? "Something went wrong" : "No kitchen on this account"}</h1>
        <p className="text-sm text-muted-foreground">
          {error
            ? "We couldn't load your kitchen. Try again in a moment."
            : `${session.user.email} isn't set up as a Cotto vendor. To sell on Cotto, sign up as a vendor in the Cotto app.`}
        </p>
        <Button variant="outline" onClick={signOut}>
          Sign out
        </Button>
      </main>
    );
  }

  const status = STATUS_TEXT[kitchen.status];

  return (
    <div className="min-h-screen">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <Logo width={80} />
            <div>
              <h1 className="text-xl font-bold">{kitchen.storefront_name || "Your kitchen"}</h1>
              <p className="text-sm text-muted-foreground">
                <span
                  className={cn(
                    "mr-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
                    kitchen.status === "active" ? "bg-secondary text-secondary-foreground" : "bg-muted text-foreground"
                  )}
                >
                  {status.label}
                </span>
                {session.user.email}
              </p>
            </div>
          </div>
          <Button variant="outline" onClick={signOut}>
            Sign out
          </Button>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 px-6 pb-2" aria-label="Kitchen dashboard">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={buttonClass("ghost", pathname === item.href ? "bg-muted" : undefined)}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </div>
  );
}
