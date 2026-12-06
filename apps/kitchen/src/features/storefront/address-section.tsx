"use client";

import { geocodeStreetAddress, serviceAddressSchema, type ServiceAddressInput } from "@cotto/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/button";
import { errorMessage, Field, inputClass, SaveStatus, Section } from "@/components/form";

// Public Mapbox token for this site (ideally its own token, URL-restricted to
// cottomarket.com). Without it, "Locate on map" says Mapbox isn't configured
// and the address can't be saved, same as the app.
const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

type Coords = { lat: number; lng: number };

interface Props {
  defaultValues: ServiceAddressInput;
  defaultCoords: Coords | null;
  onSaveAddress: (values: ServiceAddressInput & Coords) => Promise<void>;
  showAddress: boolean;
  onSaveShowAddress: (value: boolean) => Promise<void>;
}

export function AddressSection({ defaultValues, defaultCoords, onSaveAddress, showAddress, onSaveShowAddress }: Props) {
  const [values, setValues] = useState<ServiceAddressInput>(defaultValues);
  const [coords, setCoords] = useState<Coords | null>(defaultCoords);
  const [matched, setMatched] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [show, setShow] = useState(showAddress);
  const [savingShow, setSavingShow] = useState(false);
  const [showError, setShowError] = useState<string | null>(null);
  // The default follows the vendor types until the cook picks, so keep in step.
  useEffect(() => setShow(showAddress), [showAddress]);

  function setField(field: keyof ServiceAddressInput, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }));
    // Any edit to the address drops the confirmed pin: it must be located
    // again before saving (same rule as the app; a bad pin skews delivery
    // distance and sends drivers to the wrong place).
    setCoords(null);
    setMatched(null);
    setSaved(false);
  }

  async function locate() {
    setError(null);
    const parsed = serviceAddressSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Fill in the address fields first.");
      return;
    }
    // Street-level match only: house number, street, ZIP and state must agree.
    setLocating(true);
    try {
      const { addressLine1, city, state, zip } = parsed.data;
      const result = await geocodeStreetAddress({ line1: addressLine1, city, state, zip }, MAPBOX_TOKEN);
      if (!result.ok) {
        setCoords(null);
        setError(result.error);
        return;
      }
      setCoords(result.coords);
      setMatched(result.matched);
    } finally {
      setLocating(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!coords) {
      setError('Click "Locate on map" to confirm your address first.');
      return;
    }
    const parsed = serviceAddressSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the address.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSaveAddress({ ...parsed.data, ...coords });
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function changeShow(value: boolean) {
    const before = show;
    setShow(value);
    setShowError(null);
    setSavingShow(true);
    try {
      await onSaveShowAddress(value);
    } catch (err) {
      setShow(before);
      setShowError(errorMessage(err));
    } finally {
      setSavingShow(false);
    }
  }

  const mapUrl =
    coords && MAPBOX_TOKEN
      ? `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/pin-s+D96A3E(${coords.lng},${coords.lat})/${coords.lng},${coords.lat},14,0/600x240@2x?access_token=${encodeURIComponent(MAPBOX_TOKEN)}`
      : null;

  return (
    <Section
      id="address"
      title="Address"
      description="Where you cook or serve from. Update it any time you move (food trucks especially). Orders already placed keep the delivery price they were charged; this only affects new orders and where drivers pick up."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Street address">
          <input className={inputClass} autoComplete="street-address" value={values.addressLine1} onChange={(e) => setField("addressLine1", e.target.value)} />
        </Field>
        <Field label="Apt, suite or unit (optional)">
          <input
            className={inputClass}
            autoComplete="address-line2"
            maxLength={60}
            value={values.addressLine2 ?? ""}
            onChange={(e) => {
              // Not part of the map lookup, so the confirmed pin stays (§61 group C).
              const addressLine2 = e.target.value;
              setValues((prev) => ({ ...prev, addressLine2 }));
              setSaved(false);
            }}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_6rem_7rem]">
          <Field label="City" className="col-span-2 sm:col-span-1">
            <input className={inputClass} autoComplete="address-level2" value={values.city} onChange={(e) => setField("city", e.target.value)} />
          </Field>
          <Field label="State">
            <input
              className={inputClass}
              placeholder="State"
              autoComplete="address-level1"
              maxLength={2}
              value={values.state}
              onChange={(e) => setField("state", e.target.value.toUpperCase())}
            />
          </Field>
          <Field label="ZIP">
            <input
              className={inputClass}
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={5}
              value={values.zip}
              onChange={(e) => setField("zip", e.target.value)}
            />
          </Field>
        </div>
        <Button type="button" variant="outline" disabled={locating} onClick={locate}>
          {locating ? "Locating..." : "Locate on map"}
        </Button>
        {mapUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- Mapbox static map
          <img src={mapUrl} alt="Map of your address" className="h-48 w-full rounded-lg object-cover" />
        )}
        {coords && matched && <p className="text-sm text-muted-foreground">Found: {matched}</p>}
        <SaveStatus error={error} saved={saved} savedText="Address updated." />
        <Button type="submit" disabled={saving || !coords}>
          {saving ? "Saving..." : "Save address"}
        </Button>
      </form>

      <label className="flex items-start gap-3 rounded-lg bg-muted/40 p-4">
        <input type="checkbox" className="mt-1" checked={show} disabled={savingShow} onChange={(e) => void changeShow(e.target.checked)} />
        <span>
          <span className="block text-sm font-semibold">Show my street address to customers</span>
          <span className="block text-sm text-muted-foreground">
            {show
              ? "Customers see your address on your storefront, with directions."
              : "Customers won't see it. Drivers still get it for pickups."}
          </span>
        </span>
      </label>
      {showError && <p className="text-sm text-destructive">{showError}</p>}
    </Section>
  );
}
