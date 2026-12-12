import { effectiveShowAddress } from "@cotto/shared";
import type { ServiceAddressInput, SocialLinks, StorefrontBasicsInput, ThemePalette, LayoutStyle } from "@cotto/shared";
import { useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useKeyboardAwareScroll } from "../../../src/lib/use-keyboard-aware-scroll";
import { supabase } from "../../../src/lib/supabase";
import { useVendor } from "../../../src/lib/use-vendor";
import { AddressSection } from "../../../src/features/storefront-editor/address-section";
import { FoodTagsSection } from "../../../src/features/storefront-editor/food-tags-section";
import { HeaderBasicsSection } from "../../../src/features/storefront-editor/header-basics-section";
import { HoursSection } from "../../../src/features/storefront-editor/hours-section";
import { SocialLinksSection } from "../../../src/features/storefront-editor/social-links-section";
import { TeamMembersSection } from "../../../src/features/storefront-editor/team-members-section";
import { ThemeLayoutSection } from "../../../src/features/storefront-editor/theme-layout-section";
import { VendorTypesSection } from "../../../src/features/storefront-editor/vendor-types-section";
import { TopBarButton } from "../../../src/components/top-bar-button";

export default function StorefrontEditor() {
  const keyboard = useKeyboardAwareScroll();
  const router = useRouter();
  const { data: vendor, isLoading, patchVendor } = useVendor();

  if (isLoading || !vendor) {
    return (
      <View className="flex-1 items-center justify-center bg-cotto-dark">
        <ActivityIndicator color="#D96A3E" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-cotto-dark">
      <ScrollView
        ref={keyboard.scrollRef}
        onScroll={keyboard.onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 24, paddingTop: 56, paddingBottom: 96 + keyboard.keyboardHeight, gap: 24 }}
      >
        <TopBarButton icon="back" label="Back" accessibilityLabel="Back" className="self-start" onPress={() => router.back()} />
        <Text className="text-2xl font-bold text-white">Edit Storefront</Text>

        <HeaderBasicsSection
          vendorId={vendor.id}
          headerImageUrl={vendor.header_image_url}
          defaultValues={{ storefrontName: vendor.storefront_name, tagline: vendor.tagline ?? "" }}
          onSaveBasics={async (values: StorefrontBasicsInput) =>
            patchVendor({ storefront_name: values.storefrontName, tagline: values.tagline || null })
          }
          onHeaderImageUploaded={async (url: string) => patchVendor({ header_image_url: url })}
        />

        <VendorTypesSection
          value={vendor.vendor_types}
          onSave={async (types) => {
            const previousTypes = vendor.vendor_types;
            await patchVendor({ vendor_types: types });
            // Best-effort admin heads-up; the change is already saved.
            supabase.functions
              .invoke("notify-vendor-types-changed", { body: { vendorId: vendor.id, previousTypes } })
              .catch(() => {});
          }}
        />

        <FoodTagsSection value={vendor.food_tags ?? []} onSave={async (tags) => patchVendor({ food_tags: tags })} />

        <SocialLinksSection
          value={vendor.social_links}
          onSave={async (links: SocialLinks) => patchVendor({ social_links: links })}
        />

        <HoursSection title="Hours" value={vendor.hours} onSave={async (hours) => patchVendor({ hours })} />
        <HoursSection
          title="Preorder hours"
          value={vendor.preorder_hours}
          onSave={async (hours) => patchVendor({ preorder_hours: hours })}
        />

        <AddressSection
          defaultValues={{
            addressLine1: vendor.address_line1 ?? "",
            addressLine2: vendor.address_line2 ?? "",
            city: vendor.city ?? "",
            state: vendor.state ?? "",
            zip: vendor.zip ?? "",
          }}
          defaultCoords={vendor.lat != null && vendor.lng != null ? { lat: vendor.lat, lng: vendor.lng } : null}
          showAddress={effectiveShowAddress(vendor.show_address, vendor.vendor_types)}
          onSaveShowAddress={async (value: boolean) => patchVendor({ show_address: value })}
          onSaveAddress={async (values: ServiceAddressInput & { lat: number; lng: number }) => {
            const wasWaitlisted = vendor.status === "waitlisted";
            await patchVendor({
              address_line1: values.addressLine1,
              address_line2: values.addressLine2?.trim() || null,
              city: values.city,
              state: values.state,
              zip: values.zip,
              lat: values.lat,
              lng: values.lng,
            });
            // A waitlisted kitchen that moved into a served ZIP is now
            // pending review (0075): tell the admin team, best-effort (§50).
            if (wasWaitlisted) {
              const { data: now } = await supabase.rpc("my_vendor").maybeSingle();
              if (now?.status === "pending_review") {
                supabase.functions.invoke("notify-vendor-submitted", { body: { vendorId: vendor.id } }).catch(() => {});
              }
            }
          }}
        />

        <TeamMembersSection vendorId={vendor.id} />

        <ThemeLayoutSection
          themePalette={vendor.theme_palette}
          layoutStyle={vendor.layout_style}
          onSaveTheme={async (palette: ThemePalette) => patchVendor({ theme_palette: palette })}
          onSaveLayout={async (layout: LayoutStyle) => patchVendor({ layout_style: layout })}
        />
      </ScrollView>
    </View>
  );
}
