import { cn } from "@/lib/utils";

export const inputClass =
  "block w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

/** A titled card for one part of a form, saved on its own (like the app). */
export function Section({
  title,
  description,
  children,
  id,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-24 rounded-lg border border-border bg-card p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function Field({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block text-sm font-semibold", className)}>
      {label}
      <div className="mt-1 font-normal">{children}</div>
      {error && <p className="mt-1 text-sm font-normal text-destructive">{error}</p>}
    </label>
  );
}

/** Error and "Saved." line under a section's save button. */
export function SaveStatus({ error, saved, savedText = "Saved." }: { error?: string | null; saved?: boolean; savedText?: string }) {
  if (error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  if (saved)
    return (
      <p role="status" className="text-sm text-secondary">
        {savedText}
      </p>
    );
  return null;
}

/** Pill toggle used for multi-selects (vendor types, layout). */
export function Chip({
  on,
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        "rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-50",
        on ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong. Try again.";
}
