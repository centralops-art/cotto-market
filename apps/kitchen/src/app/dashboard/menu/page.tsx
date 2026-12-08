"use client";

import type { Database, Json } from "@cotto/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/button";
import { errorMessage, inputClass } from "@/components/form";
import { DishForm, type DishValues } from "@/features/menu/dish-form";
import { reorderUpdates } from "@/features/menu/reorder";
import { formatUsd } from "@/lib/analytics";
import { supabase } from "@/lib/supabase";
import { useKitchen } from "@/lib/use-kitchen";
import { cn } from "@/lib/utils";

type MenuItem = Database["public"]["Tables"]["menu_items"]["Row"];
type MenuCategory = Database["public"]["Tables"]["menu_categories"]["Row"];

const NO_CATEGORY = "none";

/** Same reads and writes as the app's Menu screen (app/(app)/vendor/menu.tsx),
 * under the cook's sign-in (RLS: menu_items_write / menu_categories). */
export default function MenuPage() {
  const { data: kitchen } = useKitchen();
  const vendorId = kitchen?.id;
  const queryClient = useQueryClient();
  const [newCategory, setNewCategory] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null); // category id
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = useQuery({
    queryKey: ["menu_categories", vendorId],
    enabled: !!vendorId,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("menu_categories").select("*").eq("vendor_id", vendorId!).order("sort_order");
      if (e) throw e;
      return data;
    },
  });
  const items = useQuery({
    // "all": the editor sees hidden dishes too (same key as the app).
    queryKey: ["menu_items", vendorId, "all"],
    enabled: !!vendorId,
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from("menu_items")
        .select("*")
        .eq("vendor_id", vendorId!)
        .is("deleted_at", null)
        .order("sort_order");
      if (e) throw e;
      return data;
    },
  });

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["menu_categories", vendorId] });
      await queryClient.invalidateQueries({ queryKey: ["menu_items", vendorId, "all"] });
      setBusy(false);
    }
  }

  const check = ({ error: e }: { error: unknown }) => {
    if (e) throw e;
  };

  function addCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCategory.trim();
    if (!name || !vendorId) return;
    void run(async () => {
      check(await supabase.from("menu_categories").insert({ vendor_id: vendorId, name, sort_order: categories.data?.length ?? 0 }));
      setNewCategory("");
    });
  }

  function saveRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renaming || !renaming.name.trim()) return;
    const { id, name } = renaming;
    void run(async () => {
      check(await supabase.from("menu_categories").update({ name: name.trim() }).eq("id", id));
      setRenaming(null);
    });
  }

  function moveCategory(id: string, direction: -1 | 1) {
    const updates = reorderUpdates(categories.data ?? [], id, direction);
    if (!updates.length) return;
    void run(async () => {
      for (const u of updates) check(await supabase.from("menu_categories").update({ sort_order: u.sort_order }).eq("id", u.id));
    });
  }

  function deleteCategory(category: MenuCategory, dishCount: number) {
    const message = dishCount
      ? `Delete "${category.name}"? Its ${dishCount} ${dishCount === 1 ? "dish moves" : "dishes move"} to "Not in a category", which the app doesn't show, until you pick a new category.`
      : `Delete "${category.name}"?`;
    if (!window.confirm(message)) return;
    void run(async () => check(await supabase.from("menu_categories").delete().eq("id", category.id)));
  }

  function saveNewDish(categoryId: string | null, v: DishValues) {
    if (!vendorId) return Promise.resolve();
    const inCategory = (items.data ?? []).filter((i) => i.menu_category_id === v.categoryId).length;
    return new Promise<void>((resolve, reject) => {
      void run(async () => {
        try {
          check(
            await supabase.from("menu_items").insert({
              vendor_id: vendorId,
              menu_category_id: v.categoryId ?? categoryId,
              name: v.name,
              description: v.description,
              ingredients: v.ingredients,
              price_cents: v.priceCents,
              allergens: v.allergens,
              image_urls: v.imageUrls,
              option_groups: v.optionGroups as unknown as NonNullable<Json>,
              allow_special_instructions: v.allowSpecialInstructions,
              sort_order: inCategory,
            })
          );
          setAddingTo(null);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function saveDish(item: MenuItem, v: DishValues) {
    return new Promise<void>((resolve, reject) => {
      void run(async () => {
        try {
          check(
            await supabase
              .from("menu_items")
              .update({
                name: v.name,
                description: v.description,
                ingredients: v.ingredients,
                price_cents: v.priceCents,
                allergens: v.allergens,
                image_urls: v.imageUrls,
                option_groups: v.optionGroups as unknown as NonNullable<Json>,
                allow_special_instructions: v.allowSpecialInstructions,
                menu_category_id: v.categoryId,
              })
              .eq("id", item.id)
          );
          setEditingId(null);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function patchDish(item: MenuItem, patch: Database["public"]["Tables"]["menu_items"]["Update"]) {
    void run(async () => check(await supabase.from("menu_items").update(patch).eq("id", item.id)));
  }

  function deleteDish(item: MenuItem) {
    if (!window.confirm(`Delete "${item.name}" from your menu? Past orders keep their details.`)) return;
    // Soft delete, as the app does: order history still points at the dish.
    patchDish(item, { deleted_at: new Date().toISOString() });
  }

  if (!kitchen || categories.isLoading || items.isLoading) return <p className="text-muted-foreground">Loading...</p>;
  if (categories.error || items.error) return <p className="text-destructive">We couldn&apos;t load your menu. Try again in a moment.</p>;

  const cats = categories.data ?? [];
  const dishes = items.data ?? [];
  const categoryIds = new Set(cats.map((c) => c.id));
  const uncategorized = dishes.filter((d) => !d.menu_category_id || !categoryIds.has(d.menu_category_id));
  const groups: { key: string; category: MenuCategory | null; dishes: MenuItem[] }[] = [
    ...cats.map((c) => ({ key: c.id, category: c, dishes: dishes.filter((d) => d.menu_category_id === c.id) })),
    ...(uncategorized.length ? [{ key: NO_CATEGORY, category: null, dishes: uncategorized }] : []),
  ];

  function dishRow(item: MenuItem) {
    if (editingId === item.id) {
      return (
        <li key={item.id}>
          <DishForm
            vendorId={kitchen!.id}
            categories={cats}
            categoryId={item.menu_category_id && categoryIds.has(item.menu_category_id) ? item.menu_category_id : null}
            existing={item}
            onCancel={() => setEditingId(null)}
            onSave={(v) => saveDish(item, v)}
          />
        </li>
      );
    }
    return (
      <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
        {item.image_urls[0] ? (
          // eslint-disable-next-line @next/next/no-img-element -- user image from storage
          <img src={item.image_urls[0]} alt="" className={cn("h-14 w-14 rounded-md object-cover", !item.is_available && "opacity-50")} />
        ) : (
          <div className="h-14 w-14 rounded-md bg-muted" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className={cn("font-semibold", !item.is_available && "text-muted-foreground")}>
            {item.name}
            {item.is_sold_out && <span className="ml-2 rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">Sold out</span>}
            {!item.is_available && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs">Hidden</span>}
          </p>
          <p className="text-sm text-muted-foreground">{formatUsd(item.price_cents)}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button variant="ghost" className="px-2 py-1" disabled={busy} onClick={() => patchDish(item, { is_sold_out: !item.is_sold_out })}>
            {item.is_sold_out ? "Mark in stock" : "Mark sold out"}
          </Button>
          <Button variant="ghost" className="px-2 py-1" disabled={busy} onClick={() => patchDish(item, { is_available: !item.is_available })}>
            {item.is_available ? "Hide" : "Show"}
          </Button>
          <Button variant="ghost" className="px-2 py-1 text-primary" disabled={busy} onClick={() => setEditingId(item.id)}>
            Edit
          </Button>
          <Button variant="ghost" className="px-2 py-1 text-destructive" disabled={busy} onClick={() => deleteDish(item)}>
            Delete
          </Button>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Menu</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Changes show in the Cotto app right away. &quot;Hide&quot; keeps a dish off your storefront without deleting it;
          &quot;Sold out&quot; shows it but stops orders.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {cats.length === 0 && (
        <p className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
          No categories yet. Add one below, then add dishes to it. Customers won&apos;t see your menu until it has at least one dish.
        </p>
      )}

      {groups.map(({ key, category, dishes: list }, index) => (
        <section key={key} className="rounded-lg border border-border bg-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {category && renaming?.id === category.id ? (
              <form onSubmit={saveRename} className="flex flex-1 gap-2">
                <input
                  autoFocus
                  aria-label="Category name"
                  className={cn(inputClass, "max-w-sm")}
                  value={renaming.name}
                  onChange={(e) => setRenaming({ id: category.id, name: e.target.value })}
                />
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
                <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <h3 className="text-lg font-bold">{category ? category.name : "Not in a category"}</h3>
            )}
            {category && renaming?.id !== category.id && (
              <div className="flex flex-wrap gap-1">
                <Button variant="ghost" className="px-2 py-1" disabled={busy || index === 0} onClick={() => moveCategory(category.id, -1)} aria-label={`Move ${category.name} up`}>
                  Up
                </Button>
                <Button
                  variant="ghost"
                  className="px-2 py-1"
                  disabled={busy || index === cats.length - 1}
                  onClick={() => moveCategory(category.id, 1)}
                  aria-label={`Move ${category.name} down`}
                >
                  Down
                </Button>
                <Button variant="ghost" className="px-2 py-1" disabled={busy} onClick={() => setRenaming({ id: category.id, name: category.name })}>
                  Rename
                </Button>
                <Button variant="ghost" className="px-2 py-1 text-destructive" disabled={busy} onClick={() => deleteCategory(category, list.length)}>
                  Delete
                </Button>
              </div>
            )}
          </div>
          {!category && (
            <p className="mb-3 text-sm text-muted-foreground">
              The app doesn&apos;t show these dishes. Edit one and pick a category to put it back on your menu.
            </p>
          )}

          <ul className="space-y-2">{list.map(dishRow)}</ul>
          {list.length === 0 && addingTo !== key && <p className="text-sm text-muted-foreground">No dishes yet.</p>}

          {category &&
            (addingTo === category.id ? (
              <div className="mt-3">
                <DishForm
                  vendorId={kitchen.id}
                  categories={cats}
                  categoryId={category.id}
                  onCancel={() => setAddingTo(null)}
                  onSave={(v) => saveNewDish(category.id, v)}
                />
              </div>
            ) : (
              <Button variant="outline" className="mt-3" onClick={() => setAddingTo(category.id)}>
                + Add dish
              </Button>
            ))}
        </section>
      ))}

      <form onSubmit={addCategory} className="flex max-w-md gap-2">
        <input className={inputClass} placeholder="New category, like Mains" aria-label="New category name" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
        <Button type="submit" disabled={busy || !newCategory.trim()}>
          Add category
        </Button>
      </form>
    </div>
  );
}
