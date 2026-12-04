import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { supabase } from "../../lib/supabase";
import { functionErrorMessage } from "../../lib/invoke-function";

export interface PaymentsStatus {
  hasAccount: boolean;
  needsNewAccount: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  taxReady: boolean;
  /** Older servers send only ilTaxAccountId; both hold the kitchen state's tax ID. */
  taxAccountId?: string | null;
  ilTaxAccountId: string | null;
  /** Kitchen state's tax ID wording (stripe-connect-status, HANDOFF §54 B step 2). */
  taxState?: TaxState | null;
}

export interface TaxState {
  code: string;
  name: string;
  isOpen: boolean;
  taxIdLabel: string;
  taxIdExample: string | null;
  taxIdRequired: boolean;
}

/** Used when the server doesn't send taxState (it always does from step 2). */
const ILLINOIS: TaxState = {
  code: "IL",
  name: "Illinois",
  isOpen: true,
  taxIdLabel: "Illinois Department of Revenue account ID",
  taxIdExample: "1234-5678",
  taxIdRequired: true,
};

interface Props {
  vendorId: string;
  /** Called whenever status loads or changes; `ready` = Stripe onboarding done and tax set up. */
  onStatusChange?: (status: PaymentsStatus, ready: boolean) => void;
}

/**
 * Two-part Stripe setup for a cook under Direct charges (HANDOFF.md §39):
 * 1. Their own full-dashboard Stripe account (hosted Stripe onboarding).
 * 2. Sales tax: Cotto sets up Stripe Tax on that account from their state
 *    sales tax ID (the kitchen's state, HANDOFF §54 B).
 * Used by the onboarding wizard and the vendor Payments screen.
 */
export function PaymentsSetup({ vendorId, onStatusChange }: Props) {
  const [status, setStatus] = useState<PaymentsStatus | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [savingTax, setSavingTax] = useState(false);
  const [taxId, setTaxId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const applyStatus = useCallback(
    (next: PaymentsStatus) => {
      setStatus(next);
      const savedTaxId = next.taxAccountId ?? next.ilTaxAccountId;
      if (savedTaxId) setTaxId((current) => current || savedTaxId);
      onStatusChange?.(next, next.detailsSubmitted && next.taxReady);
    },
    [onStatusChange]
  );

  const checkStatus = useCallback(
    async (explicit: boolean) => {
      setChecking(true);
      setError(null);
      try {
        const { data, error: fnError } = await supabase.functions.invoke("stripe-connect-status", { body: { vendorId } });
        if (fnError) throw new Error(await functionErrorMessage(fnError));
        if (data?.error) {
          setError(data.error);
          return;
        }
        applyStatus(data as PaymentsStatus);
        if (explicit && data.hasAccount && !data.detailsSubmitted) {
          setError("Stripe setup isn't finished yet. Complete it in the browser, then check again.");
        }
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setChecking(false);
      }
    },
    [vendorId, applyStatus]
  );

  useEffect(() => {
    void checkStatus(false);
  }, [checkStatus]);

  async function connectWithStripe() {
    setError(null);
    setConnecting(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("stripe-connect-onboarding", { body: { vendorId } });
      if (fnError) throw new Error(await functionErrorMessage(fnError));
      if (data?.error) {
        setError(data.error);
        return;
      }
      await WebBrowser.openAuthSessionAsync(data.url, "cotto://vendor-onboarding");
      await checkStatus(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setConnecting(false);
    }
  }

  async function saveTax() {
    setError(null);
    setSavingTax(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("stripe-connect-tax-setup", {
        body: { vendorId, taxAccountId: taxId },
      });
      if (fnError) throw new Error(await functionErrorMessage(fnError));
      if (data?.error) {
        setError(data.error);
        return;
      }
      if (status) {
        const saved = data.taxAccountId ?? data.ilTaxAccountId ?? null;
        applyStatus({ ...status, taxReady: true, taxAccountId: saved, ilTaxAccountId: saved });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingTax(false);
    }
  }

  if (!status) {
    return (
      <View className="items-center py-6">
        {error ? <Text className="text-red-400">{error}</Text> : <ActivityIndicator color="#D96A3E" />}
      </View>
    );
  }

  // details_submitted only means the cook got to the end of Stripe's form;
  // Stripe can still hold card payments until it gets more (e.g. a full SSN).
  // Direct charges need charges_enabled, so "done" means both.
  const detailsDone = status.detailsSubmitted;
  const stripeDone = detailsDone && status.chargesEnabled;
  const stripeNeedsMoreInfo = detailsDone && !status.chargesEnabled;
  const taxState = status.taxState ?? ILLINOIS;
  const isIllinois = taxState.code === "IL";

  return (
    <View className="gap-6">
      <View className="gap-3">
        <Text className="text-lg font-semibold text-white">1. Your Stripe account {stripeDone ? "✓" : ""}</Text>
        <Text className="text-white/70">
          Customers pay your kitchen directly through your own Stripe account. You'll get your own Stripe dashboard, and
          Stripe's card processing fees come out of your sales. Delivery payouts go to this account too.
        </Text>
        {status.needsNewAccount && (
          <Text className="text-amber-300">
            Cotto has changed how payments work, so you need to set up a new Stripe account. It takes a few minutes.
          </Text>
        )}
        {stripeNeedsMoreInfo && (
          <Text className="text-amber-300">
            Stripe needs a bit more information before your kitchen can take card payments. Tap Continue Stripe setup, or
            check your Stripe dashboard. If you just finished, Stripe may still be reviewing -- check again in a few minutes.
          </Text>
        )}
        {!stripeDone && (
          <>
            <Pressable
              className="items-center rounded-lg border border-white/20 py-3 disabled:opacity-50"
              disabled={connecting}
              onPress={connectWithStripe}
            >
              {connecting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text className="text-white">{status.hasAccount ? "Continue Stripe setup" : "Connect with Stripe"}</Text>
              )}
            </Pressable>
            {status.hasAccount && (
              <Pressable
                className="items-center rounded-lg border border-white/20 py-3 disabled:opacity-50"
                disabled={checking}
                onPress={() => checkStatus(true)}
              >
                {checking ? <ActivityIndicator color="#fff" /> : <Text className="text-white">I've finished -- check status</Text>}
              </Pressable>
            )}
          </>
        )}
      </View>

      <View className={`gap-3 ${detailsDone ? "" : "opacity-50"}`}>
        <Text className="text-lg font-semibold text-white">2. Sales tax {status.taxReady ? "✓" : ""}</Text>
        <Text className="text-white/70">
          {taxState.taxIdRequired
            ? `You collect ${taxState.name} sales tax on your food. Enter your ${taxState.taxIdLabel} and Cotto will set up tax collection on your Stripe account.`
            : `${taxState.name} has no statewide sales tax. Cotto will set up your Stripe account's tax settings; your ${taxState.taxIdLabel} is optional.`}
        </Text>
        <TextInput
          className="rounded-lg bg-white/10 px-4 py-3 text-white"
          placeholder={taxState.taxIdExample ? `${taxState.taxIdLabel} (${taxState.taxIdExample})` : taxState.taxIdLabel}
          placeholderTextColor="#9CA3AF"
          keyboardType={isIllinois ? "number-pad" : "default"}
          autoCapitalize="characters"
          editable={detailsDone && !savingTax}
          value={taxId}
          onChangeText={setTaxId}
          maxLength={isIllinois ? 9 : 30}
        />
        <Pressable
          className="items-center rounded-lg border border-white/20 py-3 disabled:opacity-50"
          disabled={!detailsDone || savingTax || (taxState.taxIdRequired && taxId.trim().length === 0)}
          onPress={saveTax}
        >
          {savingTax ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text className="text-white">{status.taxReady ? "Update sales tax setup" : "Set up sales tax"}</Text>
          )}
        </Pressable>
      </View>

      {error && <Text className="text-red-400">{error}</Text>}
    </View>
  );
}
