import { DELIVERY_LINE2_MAX } from "@cotto/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { TopBarButton } from "../../src/components/top-bar-button";
import { type AddressUI, emptyAddress } from "../../src/features/cart/address";
import { AddressFields } from "../../src/features/cart/address-fields";
import { useKeyboardAwareScroll } from "../../src/lib/use-keyboard-aware-scroll";
import {
  MAX_SAVED_ADDRESSES,
  SAVED_ADDRESS_LABEL_MAX,
  savedAddressText,
  useSavedAddresses,
  type SavedAddress,
} from "../../src/lib/saved-addresses";

/** Account > Saved addresses (HANDOFF.md §63 group 4): up to 3 delivery
 * addresses with private labels; one is the default the cart starts with.
 * The street can't be edited in place: delete it and add the new one, so
 * every saved address has passed the street check. */
export default function SavedAddresses() {
  const keyboard = useKeyboardAwareScroll();
  const router = useRouter();
  const saved = useSavedAddresses();
  const [adding, setAdding] = useState(false);

  return (
    <ScrollView
      ref={keyboard.scrollRef}
      onScroll={keyboard.onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      className="flex-1 bg-cotto-dark"
      contentContainerStyle={{ padding: 24, paddingTop: 64, paddingBottom: 48 + keyboard.keyboardHeight, gap: 16 }}
    >
      <TopBarButton icon="back" label="Back" accessibilityLabel="Back" className="self-start" onPress={() => router.back()} />
      <Text className="text-2xl font-bold text-white">Saved addresses</Text>
      <Text className="text-white/70">
        Save up to {MAX_SAVED_ADDRESSES} delivery addresses. The names are only for you. Your default fills in at checkout,
        and the others are one tap away.
      </Text>

      {!saved.enabled ? (
        <Text className="text-white/60">Sign in to save addresses.</Text>
      ) : saved.isLoading ? (
        <ActivityIndicator color="#D96A3E" />
      ) : (
        <>
          {saved.addresses.length === 0 && !adding && <Text className="text-white/60">No saved addresses yet.</Text>}
          {saved.addresses.map((a) => (
            <SavedAddressCard key={a.id} address={a} saved={saved} />
          ))}

          {adding ? (
            <AddAddressForm saved={saved} onDone={() => setAdding(false)} />
          ) : saved.addresses.length < MAX_SAVED_ADDRESSES ? (
            <Pressable className="items-center rounded-lg border border-cotto-accent py-3" onPress={() => setAdding(true)}>
              <Text className="font-semibold text-cotto-accent">Add an address</Text>
            </Pressable>
          ) : (
            <Text className="text-sm text-white/50">You have {MAX_SAVED_ADDRESSES} saved addresses. Delete one to add another.</Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

type Saved = ReturnType<typeof useSavedAddresses>;

function SavedAddressCard({ address, saved }: { address: SavedAddress; saved: Saved }) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(address.label);
  const [line2, setLine2] = useState(address.line2 ?? "");
  const [instructions, setInstructions] = useState(address.instructions ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    Alert.alert(`Delete "${address.label}"?`, savedAddressText(address), [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void run(() => saved.remove(address.id)) },
    ]);
  }

  return (
    <View className="gap-2 rounded-lg border border-white/10 p-4">
      <View className="flex-row items-center gap-2">
        <Text className="flex-1 text-lg font-semibold text-white">{address.label}</Text>
        {address.is_default && (
          <View className="rounded-full bg-cotto-accent/20 px-2 py-0.5">
            <Text className="text-xs text-cotto-accent">Default</Text>
          </View>
        )}
      </View>
      <Text className="text-white/70">{savedAddressText(address)}</Text>
      {address.instructions && !editing && <Text className="text-sm text-white/50">Instructions: {address.instructions}</Text>}

      {editing ? (
        <View className="gap-2">
          <TextInput
            className="rounded-md bg-white/10 px-3 py-2 text-white"
            placeholder="Name"
            placeholderTextColor="#9CA3AF"
            maxLength={SAVED_ADDRESS_LABEL_MAX}
            value={label}
            onChangeText={setLabel}
          />
          <TextInput
            className="rounded-md bg-white/10 px-3 py-2 text-white"
            placeholder="Apt, suite or unit (optional)"
            placeholderTextColor="#9CA3AF"
            maxLength={DELIVERY_LINE2_MAX}
            value={line2}
            onChangeText={setLine2}
          />
          <TextInput
            className="rounded-md bg-white/10 px-3 py-2 text-white"
            placeholder="Delivery instructions (optional)"
            placeholderTextColor="#9CA3AF"
            value={instructions}
            onChangeText={setInstructions}
          />
          <View className="flex-row gap-2">
            <Pressable
              className="flex-1 items-center rounded-md bg-cotto-accent py-2 disabled:opacity-50"
              disabled={busy}
              onPress={() =>
                run(async () => {
                  if (!label.trim()) throw new Error("Give it a name, like Home or Work.");
                  await saved.update(address.id, { label: label.trim(), line2: line2.trim() || null, instructions: instructions.trim() || null });
                  setEditing(false);
                })
              }
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Save</Text>}
            </Pressable>
            <Pressable className="flex-1 items-center rounded-md border border-white/20 py-2" disabled={busy} onPress={() => setEditing(false)}>
              <Text className="text-white">Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="flex-row flex-wrap gap-4 pt-1">
          {!address.is_default && (
            <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={() => run(() => saved.update(address.id, { is_default: true }))}>
              <Text className="text-cotto-accent">Make default</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={() => setEditing(true)}>
            <Text className="text-cotto-accent">Edit</Text>
          </Pressable>
          <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={confirmDelete}>
            <Text className="text-red-400">Delete</Text>
          </Pressable>
          {busy && <ActivityIndicator color="#D96A3E" />}
        </View>
      )}
      {error && <Text className="text-sm text-red-400">{error}</Text>}
    </View>
  );
}

function AddAddressForm({ saved, onDone }: { saved: Saved; onDone: () => void }) {
  const [address, setAddress] = useState<AddressUI>(emptyAddress());
  const [label, setLabel] = useState("");
  const [makeDefault, setMakeDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!label.trim()) return setError("Give it a name, like Home or Work.");
    if (!address.coords) return setError("Confirm the address first.");
    setBusy(true);
    setError(null);
    try {
      await saved.add({
        label: label.trim(),
        line1: address.line1.trim(),
        line2: address.line2.trim().slice(0, DELIVERY_LINE2_MAX) || null,
        city: address.city.trim(),
        state: address.state.trim().toUpperCase(),
        zip: address.zip.trim(),
        lat: address.coords.lat,
        lng: address.coords.lng,
        instructions: address.instructions.trim() || null,
        ...(makeDefault ? { is_default: true } : {}),
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-3 rounded-lg border border-white/10 p-4">
      <Text className="font-semibold text-white">New address</Text>
      <TextInput
        className="rounded-md bg-white/10 px-3 py-2 text-white"
        placeholder="Name (Home, Work, Mom's)"
        placeholderTextColor="#9CA3AF"
        maxLength={SAVED_ADDRESS_LABEL_MAX}
        value={label}
        onChangeText={setLabel}
      />
      <AddressFields value={address} onChange={(patch) => setAddress((prev) => ({ ...prev, ...patch }))} savedAddresses={false} />
      {saved.addresses.length > 0 && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: makeDefault }}
          onPress={() => setMakeDefault((v) => !v)}
          className="flex-row items-center gap-2"
        >
          <View className={`h-5 w-5 items-center justify-center rounded border ${makeDefault ? "border-cotto-accent bg-cotto-accent" : "border-white/40"}`}>
            {makeDefault && <Text className="text-xs font-bold text-white">✓</Text>}
          </View>
          <Text className="text-white">Make this my default</Text>
        </Pressable>
      )}
      {error && <Text className="text-sm text-red-400">{error}</Text>}
      <View className="flex-row gap-2">
        <Pressable className="flex-1 items-center rounded-md bg-cotto-accent py-3 disabled:opacity-50" disabled={busy} onPress={save}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Save address</Text>}
        </Pressable>
        <Pressable className="flex-1 items-center rounded-md border border-white/20 py-3" disabled={busy} onPress={onDone}>
          <Text className="text-white">Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}
