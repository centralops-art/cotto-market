import { formatUsPhone } from "@cotto/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, Text } from "react-native";
import { PhoneVerificationForm } from "../../src/components/phone-verification-form";
import { SmsDisclosure, TeamMemberSmsDisclosure } from "../../src/components/sms-disclosure";
import { TopBarButton } from "../../src/components/top-bar-button";
import { useAuth } from "../../src/lib/auth-context";
import { useKeyboardAwareScroll } from "../../src/lib/use-keyboard-aware-scroll";

// Change and confirm a phone number with a texted code (HANDOFF.md §61
// group E). No params: the signed-in account's own number (Account >
// Phone). teamMemberId + name: a family driver's number, entered by the cook
// with that person present.
export default function VerifyPhone() {
  const keyboard = useKeyboardAwareScroll();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { profile, refreshProfile } = useAuth();
  const { teamMemberId, name, current } = useLocalSearchParams<{ teamMemberId?: string; name?: string; current?: string }>();
  const forMember = !!teamMemberId;
  const memberName = name || "this team member";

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
      <Text className="text-2xl font-bold text-white">{forMember ? `${memberName}'s phone` : "Your phone number"}</Text>
      <Text className="text-white/70">
        {forMember
          ? `Family drivers need a mobile number on record so Cotto and customers' orders can reach whoever is delivering. We'll text ${memberName} a code to confirm it.`
          : "Enter your new mobile number. We'll text you a code to confirm it before it replaces your current one."}
      </Text>
      {(forMember ? current : profile?.phone) ? (
        <Text className="text-white/60">Current: {formatUsPhone(forMember ? current : profile?.phone)}</Text>
      ) : null}

      <PhoneVerificationForm
        teamMemberId={teamMemberId}
        disclosure={forMember ? <TeamMemberSmsDisclosure name={memberName} /> : <SmsDisclosure />}
        onVerified={async () => {
          if (forMember) await queryClient.invalidateQueries({ queryKey: ["team_member_phones"] });
          else await refreshProfile();
          router.back();
        }}
      />
    </ScrollView>
  );
}
