import { ScrollView, Text } from "react-native";
import { useKeyboardAwareScroll } from "../../src/lib/use-keyboard-aware-scroll";
import { useAuth } from "../../src/lib/auth-context";
import { PhoneVerificationForm } from "../../src/components/phone-verification-form";
import { SmsDisclosure } from "../../src/components/sms-disclosure";

// After signup (and for anyone whose number changed without a code): the
// phone must be confirmed with a texted code before the app opens (founder,
// 2026-12-06, HANDOFF.md §61 group E). The phone-verify function saves the
// number, its verification time and sms_opt_in once the code matches.
export default function CompleteProfile() {
  const keyboard = useKeyboardAwareScroll();
  const { profile, refreshProfile } = useAuth();

  return (
    <ScrollView
      ref={keyboard.scrollRef}
      onScroll={keyboard.onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      className="flex-1 bg-cotto-dark"
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center", gap: 16, paddingHorizontal: 24, paddingBottom: keyboard.keyboardHeight }}
    >
      <Text className="mb-2 text-2xl font-bold text-white">One more thing</Text>
      <Text className="mb-2 text-white/70">
        We need a mobile number so vendors can reach you about your orders. We'll text you a code to confirm it.
      </Text>

      <PhoneVerificationForm
        initialPhone={profile?.phone}
        disclosure={<SmsDisclosure />}
        onVerified={async () => {
          await refreshProfile();
        }}
      />
    </ScrollView>
  );
}
