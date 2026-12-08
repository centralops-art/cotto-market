import { formatCents, generateDeliveryWindows, generatePickupSlots, weekHoursSchema, defaultWeekHours, type WeekHours } from "@cotto/shared";
import { useMutation } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useKeyboardAwareScroll } from "../../../src/lib/use-keyboard-aware-scroll";
import { supabase } from "../../../src/lib/supabase";
import { invokeFunction } from "../../../src/lib/invoke-function";
import { clearCart, useCartItems, useInvalidateCart, useOpenCart } from "../../../src/lib/use-cart";
import { type AddressUI, emptyAddress, toDeliveryAddress } from "../../../src/features/cart/address";
import { AddressFields } from "../../../src/features/cart/address-fields";
import { markSavedAddressUsed } from "../../../src/lib/saved-addresses";
import { DeliveryZoneNotes } from "../../../src/features/cart/delivery-zone-notes";
import { CartMap } from "../../../src/features/cart/cart-map";
import { DeliveryTimePicker, type DeliveryTimeUI } from "../../../src/features/cart/delivery-time-picker";
import { addDaysYMD, DAY_LABELS, formatClock, formatDayClock, todayYMD, zoneNote } from "../../../src/features/cart/time";
import { useBundleQuote, type QuotedBundle } from "../../../src/features/cart/use-bundle-quote";
import { CustomizationLines } from "../../../src/components/customization-lines";

interface FulfillmentUI {
  type: "pickup" | "delivery";
  // Pickup
  dayOffset: number;
  slot: Date | null;
  // Delivery: ASAP or a scheduled time (§40), its own address unless bundled.
  time: DeliveryTimeUI;
  bundled: boolean;
  address: AddressUI;
}

function defaultFulfillment(): FulfillmentUI {
  return {
    type: "pickup",
    dayOffset: 0,
    slot: null,
    time: { when: "asap", dayOffset: 0, window: null },
    bundled: false,
    address: emptyAddress(),
  };
}

type CartItems = NonNullable<ReturnType<typeof useCartItems>["data"]>;
interface VendorGroup {
  vendorId: string;
  vendorName: string;
  hours: WeekHours;
  /** Kitchen's region time zone (§54 B step 3); slots and times are in it. */
  timeZone: string | null;
  items: CartItems;
}

const subtotalOf = (group: VendorGroup) => group.items.reduce((sum, i) => sum + i.unit_price_cents * i.quantity, 0);

export default function Cart() {
  const keyboard = useKeyboardAwareScroll();
  const router = useRouter();
  const cartQuery = useOpenCart();
  const itemsQuery = useCartItems(cartQuery.data?.id);
  const invalidateCart = useInvalidateCart(cartQuery.data?.id);
  // Coming back to this tab after a checkout: show what's really left.
  useFocusEffect(useCallback(() => invalidateCart(), [invalidateCart]));
  const [fulfillments, setFulfillments] = useState<Record<string, FulfillmentUI>>({});
  // One address for every bundled order (§40: entered once).
  const [bundleAddress, setBundleAddress] = useState<AddressUI>(emptyAddress());
  const [checkoutError, setCheckoutError] = useState<{ key: string; message: string } | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  // A finger on the cart map: let the map pan instead of the cart scrolling.
  const [mapGesture, setMapGesture] = useState(false);

  const items = itemsQuery.data ?? [];
  const vendorGroups: VendorGroup[] = Object.values(
    items.reduce<Record<string, VendorGroup>>((acc, item) => {
      const menuItem = item.menu_items as unknown as { vendors: { storefront_name: string; hours: unknown; regions: { time_zone: string } | null } | null };
      const vendorId = item.vendor_id;
      if (!acc[vendorId]) {
        const parsedHours = weekHoursSchema.safeParse(menuItem.vendors?.hours);
        acc[vendorId] = {
          vendorId,
          vendorName: menuItem.vendors?.storefront_name ?? "Vendor",
          hours: parsedHours.success ? parsedHours.data : defaultWeekHours(),
          timeZone: menuItem.vendors?.regions?.time_zone ?? null,
          items: [],
        };
      }
      acc[vendorId].items.push(item);
      return acc;
    }, {})
  );

  useEffect(() => {
    setFulfillments((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const group of vendorGroups) {
        if (!next[group.vendorId]) {
          next[group.vendorId] = defaultFulfillment();
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items.length]);

  const fOf = (vendorId: string) => fulfillments[vendorId] ?? defaultFulfillment();
  function updateFulfillment(vendorId: string, patch: Partial<FulfillmentUI>) {
    setFulfillments((prev) => ({ ...prev, [vendorId]: { ...(prev[vendorId] ?? defaultFulfillment()), ...patch } }));
  }

  // Bundled orders, grouped by their delivery time, in cart order.
  const isBundled = (g: VendorGroup) => {
    const f = fOf(g.vendorId);
    return f.type === "delivery" && f.bundled && !!f.time.window;
  };
  const bundleTimes: string[] = [];
  const bundleMembers: Record<string, VendorGroup[]> = {};
  for (const g of vendorGroups) {
    if (!isBundled(g)) continue;
    const key = fOf(g.vendorId).time.window!.toISOString();
    if (!bundleMembers[key]) {
      bundleMembers[key] = [];
      bundleTimes.push(key);
    }
    bundleMembers[key].push(g);
  }

  /** Bundling needs a time; default to one already used by another bundle, if this kitchen is open then. */
  function toggleBundle(group: VendorGroup, on: boolean) {
    const f = fOf(group.vendorId);
    if (!on) {
      updateFulfillment(group.vendorId, { bundled: false });
      return;
    }
    let time: DeliveryTimeUI = { ...f.time, when: "scheduled" };
    if (!time.window) {
      for (const key of bundleTimes) {
        const candidate = new Date(key);
        for (const dayOffset of [0, 1]) {
          const windows = generateDeliveryWindows([group.hours], addDaysYMD(todayYMD(group.timeZone), dayOffset), undefined, undefined, group.timeZone ?? undefined);
          if (windows.some((w) => w.getTime() === candidate.getTime())) {
            time = { when: "scheduled", dayOffset, window: candidate };
            break;
          }
        }
        if (time.window) break;
      }
    }
    updateFulfillment(group.vendorId, { bundled: true, time });
  }

  async function updateQuantity(itemId: string, quantity: number) {
    if (quantity <= 0) await supabase.from("cart_items").delete().eq("id", itemId);
    else {
      // The database re-checks the dish's choices on every change (0089): if
      // the kitchen changed them since, say so instead of failing silently.
      const { error } = await supabase.from("cart_items").update({ quantity }).eq("id", itemId);
      if (error) Alert.alert("Couldn't change the quantity", error.message);
    }
    invalidateCart();
  }

  async function removeItem(itemId: string) {
    await supabase.from("cart_items").delete().eq("id", itemId);
    invalidateCart();
  }

  async function handleClearCart() {
    if (!cartQuery.data) return;
    setClearing(true);
    try {
      await clearCart(cartQuery.data.id);
      invalidateCart();
    } finally {
      setClearing(false);
      setConfirmingClear(false);
    }
  }

  // Stripe Direct charges (HANDOFF.md §39): each kitchen is its own checkout
  // and its own charge on that cook's Stripe account. A bundled kitchen left
  // on its own checks out here too, with the bundle's time and address.
  const checkout = useMutation({
    mutationFn: async ({ vendorId, vendorName, useBundleAddress }: { vendorId: string; vendorName: string; useBundleAddress?: boolean }) => {
      if (!cartQuery.data) throw new Error("No cart");
      const f = fOf(vendorId);
      let fulfillment: Record<string, unknown>;
      if (f.type === "pickup") {
        if (!f.slot) throw new Error(`Pick a pickup time for ${vendorName}`);
        fulfillment = { type: "pickup", pickupAt: f.slot.toISOString() };
      } else {
        const source = useBundleAddress ? bundleAddress : f.address;
        const address = toDeliveryAddress(source);
        if (!address) throw new Error(`Confirm the delivery address for ${vendorName}`);
        markSavedAddressUsed(source.savedAddressId);
        const scheduled = f.bundled || f.time.when === "scheduled";
        if (scheduled && !f.time.window) throw new Error(`Pick a delivery time for ${vendorName}`);
        fulfillment = {
          type: "delivery",
          deliveryAddress: address,
          ...(scheduled ? { deliveryWindowAt: f.time.window!.toISOString() } : {}),
        };
      }
      return invokeFunction<{
        mode: "pickup" | "delivery";
        clientSecret: string;
        stripeAccountId?: string;
        orderId: string;
        vendorName?: string;
        breakdown?: unknown;
      }>("checkout-create-payment-intent", { cartId: cartQuery.data.id, vendorId, fulfillment, checkoutVersion: 2 });
    },
    onSuccess: (data) => {
      router.push({
        pathname: "/(app)/checkout",
        params: {
          mode: data.mode,
          clientSecret: data.clientSecret,
          stripeAccountId: data.stripeAccountId ?? "",
          orderId: data.orderId,
          vendorName: data.vendorName ?? "",
          breakdown: data.breakdown ? JSON.stringify(data.breakdown) : "",
        },
      });
    },
    onError: (err, variables) => {
      setCheckoutError({ key: variables.vendorId, message: (err as Error).message });
      // The cart may have changed on the server (e.g. already checked out).
      invalidateCart();
    },
  });

  // One bundle: several kitchens, one driver, one delivery fee (§40).
  const bundleCheckout = useMutation({
    mutationFn: async ({ vendorIds, windowAt }: { key: string; vendorIds: string[]; windowAt: Date }) => {
      if (!cartQuery.data) throw new Error("No cart");
      const address = toDeliveryAddress(bundleAddress);
      if (!address) throw new Error("Confirm the delivery address first.");
      markSavedAddressUsed(bundleAddress.savedAddressId);
      return invokeFunction<{ mode: "bundle"; clientSecret: string; bundleId: string; orderIds: string[]; breakdown: unknown }>(
        "checkout-create-bundle",
        { cartId: cartQuery.data.id, vendorIds, windowAt: windowAt.toISOString(), deliveryAddress: address, checkoutVersion: 3 }
      );
    },
    onSuccess: (data) => {
      router.push({
        pathname: "/(app)/checkout",
        params: { mode: "bundle", clientSecret: data.clientSecret, bundleId: data.bundleId, orderId: data.orderIds[0] ?? "", breakdown: JSON.stringify(data.breakdown) },
      });
    },
    onError: (err, variables) => {
      setCheckoutError({ key: variables.key, message: (err as Error).message });
      invalidateCart();
    },
  });
  const busy = checkout.isPending || bundleCheckout.isPending;

  if (itemsQuery.isLoading || cartQuery.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-cotto-dark">
        <ActivityIndicator color="#D96A3E" />
      </View>
    );
  }

  function itemRows(group: VendorGroup) {
    return group.items.map((item) => {
      const menuItem = item.menu_items as unknown as { name: string };
      return (
        <View key={item.id} className="gap-1">
          {/* Stacked: name on its own line, controls below. A wrapping row
              squeezed the name to a few letters per line on iPhone
              (HANDOFF.md §48 A, §58 group 3). */}
          <Text className="text-white">{menuItem.name}</Text>
          <CustomizationLines customization={item.customization} />
          <View className="flex-row items-center justify-end gap-3">
            <Pressable
              onPress={() => updateQuantity(item.id, item.quantity - 1)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`One less ${menuItem.name}`}
            >
              <Text className="text-lg text-white/70">-</Text>
            </Pressable>
            <Text className="w-6 text-center text-white">{item.quantity}</Text>
            <Pressable
              onPress={() => updateQuantity(item.id, item.quantity + 1)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`One more ${menuItem.name}`}
            >
              <Text className="text-lg text-white/70">+</Text>
            </Pressable>
            <Text className="w-16 text-right text-white/80">{formatCents(item.unit_price_cents * item.quantity)}</Text>
            <Pressable onPress={() => removeItem(item.id)}>
              <Text className="text-sm text-red-400">Remove</Text>
            </Pressable>
          </View>
        </View>
      );
    });
  }

  function checkoutButton(key: string, label: string, onPress: () => void) {
    const pending =
      (checkout.isPending && checkout.variables?.vendorId === key) || (bundleCheckout.isPending && bundleCheckout.variables?.key === key);
    return (
      <>
        {checkoutError?.key === key && <Text className="text-red-400">{checkoutError.message}</Text>}
        <Pressable
          className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50"
          disabled={busy}
          onPress={() => {
            setCheckoutError(null);
            onPress();
          }}
        >
          {pending ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">{label}</Text>}
        </Pressable>
      </>
    );
  }

  /** One kitchen's card. Inside a bundle it has no address or checkout of its own. */
  function vendorCard(group: VendorGroup, inBundle: boolean) {
    const f = fOf(group.vendorId);
    const slots = f.type === "pickup" ? generatePickupSlots(group.hours, addDaysYMD(todayYMD(group.timeZone), f.dayOffset), undefined, group.timeZone ?? undefined) : [];
    const pickupZoneNote = zoneNote(group.timeZone);

    return (
      <View key={group.vendorId} className={`gap-3 rounded-lg p-4 ${inBundle ? "border border-white/10 bg-white/5" : "bg-white/5"}`}>
        <Text className="text-lg font-semibold text-white">{group.vendorName}</Text>
        {itemRows(group)}

        <View className="mt-2 flex-row gap-2">
          {(["pickup", "delivery"] as const).map((type) => (
            <Pressable
              key={type}
              className={`flex-1 items-center rounded-md border py-2 ${f.type === type ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
              onPress={() => updateFulfillment(group.vendorId, { type })}
            >
              <Text className={f.type === type ? "text-cotto-accent" : "text-white/70"}>{type === "pickup" ? "Pickup" : "Delivery"}</Text>
            </Pressable>
          ))}
        </View>

        {f.type === "pickup" ? (
          <View className="gap-2">
            <View className="flex-row flex-wrap gap-2">
              {DAY_LABELS.map((label, i) => (
                <Pressable
                  key={label}
                  className={`rounded-full border px-3 py-1.5 ${f.dayOffset === i ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
                  onPress={() => updateFulfillment(group.vendorId, { dayOffset: i, slot: null })}
                >
                  <Text className={f.dayOffset === i ? "text-cotto-accent" : "text-white/70"}>{label}</Text>
                </Pressable>
              ))}
            </View>
            {slots.length === 0 ? (
              <Text className="text-sm text-white/50">No pickup slots left that day.</Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {slots.map((slot) => {
                  const selected = f.slot?.getTime() === slot.getTime();
                  return (
                    <Pressable
                      key={slot.toISOString()}
                      className={`rounded-full border px-3 py-1.5 ${selected ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
                      onPress={() => updateFulfillment(group.vendorId, { slot })}
                    >
                      <Text className={selected ? "text-cotto-accent" : "text-white/70"}>{formatClock(slot, group.timeZone)}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            {pickupZoneNote && <Text className="text-xs text-white/50">{pickupZoneNote}</Text>}
          </View>
        ) : (
          <View className="gap-3">
            <DeliveryTimePicker
              hours={group.hours}
              timeZone={group.timeZone}
              value={f.time}
              asapAllowed={!f.bundled}
              onChange={(patch) => updateFulfillment(group.vendorId, { time: { ...f.time, ...patch } })}
            />
            <View className="flex-row items-center justify-between gap-3 rounded-md bg-white/5 px-3 py-2">
              <View className="flex-1">
                <Text className="text-white">Bundle with my other deliveries</Text>
                <Text className="text-xs text-white/50">One driver brings every bundled kitchen at the same time.</Text>
              </View>
              <Switch value={f.bundled} onValueChange={(on) => toggleBundle(group, on)} />
            </View>
            {f.bundled && !f.time.window && <Text className="text-sm text-white/60">Pick a delivery time to bundle this order.</Text>}
            {!inBundle && !f.bundled && <AddressFields value={f.address} onChange={(patch) => updateFulfillment(group.vendorId, { address: { ...f.address, ...patch } })} />}
            {/* Free-zone badge and no-driver note (HANDOFF.md §58 group 6), measured
                from this kitchen's delivery address (the shared one when bundled). */}
            <DeliveryZoneNotes
              cartId={cartQuery.data?.id}
              vendorId={group.vendorId}
              coords={(f.bundled || inBundle ? bundleAddress : f.address).coords}
            />
          </View>
        )}

        {!inBundle && (
          <View className="mt-2 gap-2 border-t border-white/10 pt-3">
            <View className="flex-row justify-between">
              <Text className="text-white/70">Subtotal</Text>
              <Text className="text-white">{formatCents(subtotalOf(group))}</Text>
            </View>
            {checkoutButton(group.vendorId, `Check out ${group.vendorName}`, () =>
              checkout.mutate({ vendorId: group.vendorId, vendorName: group.vendorName })
            )}
          </View>
        )}
      </View>
    );
  }

  /** Every bundled order at one delivery time, with the shared address and prices. */
  function bundleSection(timeKey: string) {
    const members = bundleMembers[timeKey];
    return (
      <BundleSection
        key={`bundle-${timeKey}`}
        cartId={cartQuery.data?.id}
        windowAt={new Date(timeKey)}
        members={members}
        address={bundleAddress}
        onAddressChange={(patch) => setBundleAddress((a) => ({ ...a, ...patch }))}
        renderCard={(g) => vendorCard(g, true)}
        renderCheckout={checkoutButton}
        onCheckoutBundle={(key, vendorIds) => bundleCheckout.mutate({ key, vendorIds, windowAt: new Date(timeKey) })}
        onCheckoutSingle={(g) => checkout.mutate({ vendorId: g.vendorId, vendorName: g.vendorName, useBundleAddress: true })}
      />
    );
  }

  // Confirmed delivery addresses, for the map (one pin each).
  const deliveryPoints = Array.from(
    new Map(
      vendorGroups
        .map((g) => fOf(g.vendorId))
        .filter((f) => f.type === "delivery")
        .map((f) => (f.bundled ? bundleAddress : f.address).coords)
        .filter((c): c is { lat: number; lng: number } => !!c)
        .map((c) => [`${c.lat},${c.lng}`, c] as const)
    ).values()
  );

  // Bundled orders move together: each bundle renders where its first order sits.
  const rendered = new Set<string>();
  const sections = vendorGroups.map((group) => {
    if (!isBundled(group)) return vendorCard(group, false);
    const key = fOf(group.vendorId).time.window!.toISOString();
    if (rendered.has(key)) return null;
    rendered.add(key);
    return bundleSection(key);
  });

  return (
    <ScrollView
      ref={keyboard.scrollRef}
      onScroll={keyboard.onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      scrollEnabled={!mapGesture}
      className="flex-1 bg-cotto-dark"
      contentContainerStyle={{ padding: 24, paddingTop: 64, paddingBottom: 96 + keyboard.keyboardHeight, gap: 20 }}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Text className="text-2xl font-bold text-white">Cart</Text>
        {vendorGroups.length > 0 &&
          (confirmingClear ? (
            <View className="flex-row items-center gap-3">
              <Text className="text-sm text-white/60">Clear everything?</Text>
              <Pressable disabled={clearing} onPress={handleClearCart}>
                <Text className="text-sm font-semibold text-red-400">Confirm</Text>
              </Pressable>
              <Pressable disabled={clearing} onPress={() => setConfirmingClear(false)}>
                <Text className="text-sm text-white/60">Cancel</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setConfirmingClear(true)}>
              <Text className="text-sm text-red-400">Clear cart</Text>
            </Pressable>
          ))}
      </View>

      {vendorGroups.length > 0 && (
        <CartMap
          cartId={cartQuery.data?.id}
          vendorIds={vendorGroups.map((g) => g.vendorId)}
          deliveryPoints={deliveryPoints}
          onGestureChange={setMapGesture}
        />
      )}

      {vendorGroups.length === 0 ? <Text className="text-white/60">Your cart is empty. Add a dish from a vendor's storefront.</Text> : sections}

      {vendorGroups.length > 0 && (
        <Text className="text-xs text-white/40">
          {vendorGroups.length > 1 ? "Each kitchen is checked out separately, except a bundle, which is paid in one go. " : ""}
          You'll see the delivery fee, tax and total before entering payment.
        </Text>
      )}
    </ScrollView>
  );
}

function BundleSection({
  cartId,
  windowAt,
  members,
  address,
  onAddressChange,
  renderCard,
  renderCheckout,
  onCheckoutBundle,
  onCheckoutSingle,
}: {
  cartId: string | undefined;
  windowAt: Date;
  members: VendorGroup[];
  address: AddressUI;
  onAddressChange: (patch: Partial<AddressUI>) => void;
  renderCard: (g: VendorGroup) => React.ReactNode;
  renderCheckout: (key: string, label: string, onPress: () => void) => React.ReactNode;
  onCheckoutBundle: (key: string, vendorIds: string[]) => void;
  onCheckoutSingle: (g: VendorGroup) => void;
}) {
  const deliveryAddress = toDeliveryAddress(address);
  const quote = useBundleQuote({ cartId, vendorIds: members.map((m) => m.vendorId), windowAt, address: deliveryAddress });
  const byId = new Map(members.map((m) => [m.vendorId, m]));
  const names = (ids: string[]) => ids.map((id) => byId.get(id)?.vendorName ?? "Kitchen").join(", ");

  function bundleBox(b: QuotedBundle, i: number, count: number) {
    const key = `bundle-${windowAt.toISOString()}-${b.vendorIds.join(",")}`;
    const food = b.vendorIds.reduce((sum, id) => sum + (byId.get(id) ? subtotalOf(byId.get(id)!) : 0), 0);
    const saves = b.separateDeliveryFeeCents - b.deliveryFeeCents;
    return (
      <View key={key} className="gap-2 rounded-md border border-cotto-accent/40 p-3">
        <Text className="font-semibold text-white">{count > 1 ? `Bundle ${i + 1}: ` : ""}{names(b.vendorIds)}</Text>
        <Text className="text-sm text-white/60">
          {b.vendorIds.length} stops, {b.routeMiles.toFixed(1)} mi route
        </Text>
        {/* Side by side (founder, §40): the bundle can cost more when kitchens are in opposite directions. */}
        <View className="flex-row flex-wrap gap-2">
          <View className="min-w-[130px] flex-1 rounded-md bg-cotto-accent/15 p-2">
            <Text className="text-xs text-white/60">Bundled delivery</Text>
            <Text className="font-semibold text-white">{formatCents(b.deliveryFeeCents)}</Text>
          </View>
          <View className="min-w-[130px] flex-1 rounded-md bg-white/5 p-2">
            <Text className="text-xs text-white/60">Separate deliveries</Text>
            <Text className="font-semibold text-white">{formatCents(b.separateDeliveryFeeCents)}</Text>
          </View>
        </View>
        <Text className={`text-xs ${saves >= 0 ? "text-white/50" : "text-amber-300"}`}>
          {saves > 0
            ? `Bundling saves ${formatCents(saves)} on delivery.`
            : saves < 0
              ? `Bundling costs ${formatCents(-saves)} more here (the kitchens are far apart). Turn bundling off on an order to deliver it separately.`
              : "Same delivery price either way."}
        </Text>
        <View className="flex-row justify-between">
          <Text className="text-white/70">Food subtotal</Text>
          <Text className="text-white">{formatCents(food)}</Text>
        </View>
        {renderCheckout(key, `Check out bundle · ${b.vendorIds.length} kitchens`, () => onCheckoutBundle(key, b.vendorIds))}
      </View>
    );
  }

  return (
    <View className="gap-3 rounded-lg border border-cotto-accent/60 p-3">
      <View className="gap-0.5">
        <Text className="text-lg font-semibold text-cotto-accent">Bundled delivery</Text>
        <Text className="text-sm text-white/60">Food ready {formatDayClock(windowAt, members[0]?.timeZone)}, one driver, one delivery.</Text>
      </View>
      {members.map((g) => renderCard(g))}

      <Text className="font-semibold text-white">Deliver to</Text>
      <AddressFields value={address} onChange={onAddressChange} />

      {members.length < 2 ? (
        <View className="gap-2">
          <Text className="text-sm text-white/60">
            Pick {formatClock(windowAt, members[0]?.timeZone)} on another delivery order and turn on bundling to share one driver.
          </Text>
          {renderCheckout(members[0].vendorId, `Check out ${members[0].vendorName}`, () => onCheckoutSingle(members[0]))}
        </View>
      ) : !deliveryAddress ? (
        <Text className="text-sm text-white/60">Confirm the address to see bundle prices.</Text>
      ) : quote.isLoading ? (
        <ActivityIndicator color="#D96A3E" />
      ) : quote.error ? (
        <Text className="text-sm text-red-400">{(quote.error as Error).message}</Text>
      ) : quote.data ? (
        <View className="gap-3">
          {quote.data.bundles.map((b, i) => bundleBox(b, i, quote.data!.bundles.length))}
          {quote.data.singles.map((id) => {
            const g = byId.get(id);
            if (!g) return null;
            const k = quote.data!.kitchens[id];
            const reason = quote.data!.singleReasons?.[id] ?? "route_too_long";
            const why =
              reason === "different_region"
                ? "It's in a different delivery area from your other kitchens, so it can't share their route."
                : reason === "alone"
                  ? "No other kitchen to share a route with."
                  : `Too far to share a route within the ${quote.data!.maxRouteMiles}-mile bundle limit.`;
            return (
              <View key={id} className="gap-2 rounded-md border border-white/10 p-3">
                <Text className="font-semibold text-white">{g.vendorName}, delivered on its own</Text>
                <Text className="text-sm text-white/60">
                  {why} Delivery {formatCents(k?.singleDeliveryFeeCents ?? 0)}.
                </Text>
                {renderCheckout(g.vendorId, `Check out ${g.vendorName}`, () => onCheckoutSingle(g))}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
