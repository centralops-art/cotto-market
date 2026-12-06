import { formatUsPhone, PHONE_CODE_LENGTH, usPhoneToE164 } from "@cotto/shared";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { invokeFunction } from "../lib/invoke-function";

const RESEND_SECONDS = 30;

interface Props {
  /** A team member's number (family driver) instead of the signed-in account's. */
  teamMemberId?: string;
  initialPhone?: string | null;
  /** Shown directly below the phone field (SMS consent disclosure). */
  disclosure: ReactNode;
  sendLabel?: string;
  onVerified: (phone: string) => void | Promise<void>;
}

/** Enter a number, get a 6-digit code by text, type it in (HANDOFF.md §61
 * group E, `phone-verify` function). */
export function PhoneVerificationForm({ teamMemberId, initialPhone, disclosure, sendLabel = "Text me a code", onVerified }: Props) {
  const [phone, setPhone] = useState(initialPhone ? formatUsPhone(initialPhone) : "");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const e164 = usPhoneToE164(phone);

  async function send() {
    if (!e164) {
      setError("Enter a 10-digit US mobile number.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await invokeFunction<{ verificationId: string; phone: string }>("phone-verify", {
        action: "start",
        phone: e164,
        ...(teamMemberId ? { teamMemberId } : {}),
      });
      setVerificationId(res.verificationId);
      setSentTo(res.phone);
      setCode("");
      setResendIn(RESEND_SECONDS);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function check(value: string) {
    if (!verificationId || value.length !== PHONE_CODE_LENGTH) return;
    setBusy(true);
    setError(null);
    try {
      const res = await invokeFunction<{ ok: true; phone: string }>("phone-verify", { action: "check", verificationId, code: value });
      await onVerified(res.phone);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <View className="gap-3">
        <Text className="text-white/80">Enter the 6-digit code we texted to {formatUsPhone(sentTo)}.</Text>
        <TextInput
          className="rounded-lg bg-white/10 px-4 py-3 text-center text-2xl tracking-[8px] text-white"
          placeholder="000000"
          placeholderTextColor="#6B7280"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          accessibilityLabel="Verification code"
          maxLength={PHONE_CODE_LENGTH}
          autoFocus
          value={code}
          onChangeText={(t) => {
            const digits = t.replace(/\D/g, "");
            setCode(digits);
            if (digits.length === PHONE_CODE_LENGTH) void check(digits);
          }}
        />
        {error && <Text className="text-red-400">{error}</Text>}
        <Pressable
          className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50"
          disabled={busy || code.length !== PHONE_CODE_LENGTH}
          onPress={() => void check(code)}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Verify</Text>}
        </Pressable>
        <View className="flex-row justify-between">
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              setSentTo(null);
              setVerificationId(null);
              setError(null);
            }}
          >
            <Text className="text-white/70">Change number</Text>
          </Pressable>
          <Pressable accessibilityRole="button" hitSlop={8} disabled={busy || resendIn > 0} onPress={() => void send()}>
            <Text className={resendIn > 0 ? "text-white/40" : "text-cotto-accent"}>
              {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View className="gap-3">
      <TextInput
        className="rounded-lg bg-white/10 px-4 py-3 text-white"
        placeholder="Mobile number"
        placeholderTextColor="#9CA3AF"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        accessibilityLabel="Mobile number"
        value={phone}
        onChangeText={(t) => {
          setPhone(t);
          setError(null);
        }}
      />
      {disclosure}
      {error && <Text className="text-red-400">{error}</Text>}
      <Pressable
        className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50"
        disabled={busy || !e164}
        onPress={() => void send()}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">{sendLabel}</Text>}
      </Pressable>
    </View>
  );
}
