"use client";

import { effectiveShowAddress } from "@cotto/shared";
import { AddressSection } from "@/features/storefront/address-section";
import { FoodTagsSection } from "@/features/storefront/food-tags-section";
import { HeaderBasicsSection } from "@/features/storefront/header-basics-section";
import { HoursSection } from "@/features/storefront/hours-section";
import { SocialLinksSection } from "@/features/storefront/social-links-section";
import { TeamMembersSection } from "@/features/storefront/team-members-section";
import { ThemeLayoutSection } from "@/features/storefront/theme-layout-section";
import { VendorTypesSection } from "@/features/storefront/vendor-types-section";
import { supabase } from "@/lib/supabase";
import { useKitchen } from "@/lib/use-kitchen";

const JUMP = [
  ["header", "Header"],
  ["types", "Vendor type"],
  ["food-tags", "Food tags"],
  ["social", "Social media"],
  ["hours", "Hours"],
  ["preorder-hours", "Preorder hours"],
  ["address", "Address"],
  ["team", "Team"],
  ["theme", "Theme & layout"],
] as const;

/** Same sections and the same saves as the app's Edit Storefront
 * (apps/mobile/app/(app)/vendor/storefront.tsx). Each section saves on its
 * own, straight to the vendors row under the cook's sign-in (RLS + column
 * grants decide what can change). */
export default function StorefrontPage() {
  const { data: kitchen, patchKitchen } = useKitchen();
  if (!kitchen) return null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Edit storefront</h2>
        <p className="mt-1 text-sm text-muted-foreground">Changes show in the Cotto app as soon as you save each part.</p>
        <nav aria-label="Storefront sections" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {JUMP.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="font-semibold text-primary hover:underline">
              {label}
            </a>
          ))}
        </nav>
      </div>

      <HeaderBasicsSection
        vendorId={kitchen.id}
        headerImageUrl={kitchen.header_image_url}
        storefrontName={kitchen.storefront_name}
        tagline={kitchen.tagline}
        onSaveBasics={async (v) => patchKitchen({ storefront_name: v.storefrontName, tagline: v.tagline || null })}
        onHeaderImageUploaded={async (url) => patchKitchen({ header_image_url: url })}
      />

      <VendorTypesSection
        value={kitchen.vendor_types}
        onSave={async (types) => {
          const previousTypes = kitchen.vendor_types;
          await patchKitchen({ vendor_types: types });
          // Best-effort admin heads-up; the change is already saved.
          supabase.functions
            .invoke("notify-vendor-types-changed", { body: { vendorId: kitchen.id, previousTypes } })
            .catch(() => {});
        }}
      />

      <FoodTagsSection value={kitchen.food_tags ?? []} onSave={async (tags) => patchKitchen({ food_tags: tags })} />

      <SocialLinksSection value={kitchen.social_links} onSave={async (links) => patchKitchen({ social_links: links })} />

      <HoursSection id="hours" title="Hours" value={kitchen.hours} onSave={async (hours) => patchKitchen({ hours })} />
      <HoursSection
        id="preorder-hours"
        title="Preorder hours"
        value={kitchen.preorder_hours}
        onSave={async (hours) => patchKitchen({ preorder_hours: hours })}
      />

      <AddressSection
        defaultValues={{
          addressLine1: kitchen.address_line1 ?? "",
          addressLine2: kitchen.address_line2 ?? "",
          city: kitchen.city ?? "",
          state: kitchen.state ?? "",
          zip: kitchen.zip ?? "",
        }}
        defaultCoords={kitchen.lat != null && kitchen.lng != null ? { lat: kitchen.lat, lng: kitchen.lng } : null}
        showAddress={effectiveShowAddress(kitchen.show_address, kitchen.vendor_types)}
        onSaveShowAddress={async (value) => patchKitchen({ show_address: value })}
        onSaveAddress={async (v) => {
          const wasWaitlisted = kitchen.status === "waitlisted";
          await patchKitchen({ address_line1: v.addressLine1, address_line2: v.addressLine2?.trim() || null, city: v.city, state: v.state, zip: v.zip, lat: v.lat, lng: v.lng });
          // A waitlisted kitchen that moved into a served ZIP is now pending
          // review (0075): tell the admin team, best-effort (§50).
          if (wasWaitlisted) {
            const { data: now } = await supabase.rpc("my_vendor").maybeSingle();
            if (now?.status === "pending_review") {
              supabase.functions.invoke("notify-vendor-submitted", { body: { vendorId: kitchen.id } }).catch(() => {});
            }
          }
        }}
      />

      <TeamMembersSection vendorId={kitchen.id} />

      <ThemeLayoutSection
        themePalette={kitchen.theme_palette}
        layoutStyle={kitchen.layout_style}
        onSaveTheme={async (palette) => patchKitchen({ theme_palette: palette })}
        onSaveLayout={async (layout) => patchKitchen({ layout_style: layout })}
      />
    </div>
  );
}
