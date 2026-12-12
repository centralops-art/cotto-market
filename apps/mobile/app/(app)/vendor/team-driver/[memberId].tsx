import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { formatUsPhone } from "@cotto/shared";
import { PhoneVerificationForm } from "../../../../src/components/phone-verification-form";
import { TeamMemberSmsDisclosure } from "../../../../src/components/sms-disclosure";
import { useKeyboardAwareScroll } from "../../../../src/lib/use-keyboard-aware-scroll";
import type { VehicleType } from "@cotto/shared";
import { supabase } from "../../../../src/lib/supabase";
import { useAuth } from "../../../../src/lib/auth-context";
import { ProgressBar } from "../../../../src/features/delivery-onboarding/progress-bar";
import { LicenseStep } from "../../../../src/features/delivery-onboarding/license-step";
import { VehicleTypeStep } from "../../../../src/features/delivery-onboarding/vehicle-type-step";
import { InsuranceAttestationStep } from "../../../../src/features/delivery-onboarding/insurance-attestation-step";
import { AgreementStep } from "../../../../src/features/delivery-onboarding/agreement-step";
import { TopBarButton } from "../../../../src/components/top-bar-button";

// Phone first: a family driver needs a verified mobile number on record
// (founder 2026-12-06, §61 group E; saved by the phone-verify function).
const STEP_LABELS = ["Phone", "License", "Vehicle", "Insurance", "Agreement"];

// Family / team-member driver application (migration 0060). Filled in on the
// vendor's account, with the family member present -- they have no login of
// their own. Nothing is saved until the last step, which inserts or updates
// the vendor_team_drivers row; the DB guard trigger always lands a non-admin
// write as pending_review.
export default function TeamDriverSetup() {
  const keyboard = useKeyboardAwareScroll();
  const { memberId } = useLocalSearchParams<{ memberId: string }>();
  const { session } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [license, setLicense] = useState<{ front: string; back: string; expiresOn: string } | null>(null);
  const [vehicleType, setVehicleType] = useState<VehicleType | null>(null);

  const memberQuery = useQuery({
    queryKey: ["team_member_for_driver_setup", memberId],
    enabled: !!memberId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_team_members")
        .select("id, vendor_id, display_name")
        .eq("id", memberId!)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const phoneQuery = useQuery({
    queryKey: ["team_member_phones", "one", memberId],
    enabled: !!memberId,
    queryFn: async () => {
      const { data, error } = await supabase.from("team_member_phones").select("phone").eq("team_member_id", memberId!).maybeSingle();
      if (error) throw error;
      return data?.phone ?? null;
    },
  });
  const [changingPhone, setChangingPhone] = useState(false);

  const existingQuery = useQuery({
    queryKey: ["team_driver_for_setup", memberId],
    enabled: !!memberId,
    queryFn: async () => {
      const { data, error } = await supabase.from("vendor_team_drivers").select("*").eq("team_member_id", memberId!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (memberQuery.isLoading || existingQuery.isLoading || phoneQuery.isLoading || !memberQuery.data || !session) {
    return (
      <View className="flex-1 items-center justify-center bg-cotto-dark">
        <ActivityIndicator color="#D96A3E" />
      </View>
    );
  }

  const member = memberQuery.data;
  const existing = existingQuery.data;
  const firstName = member.display_name.split(" ")[0];

  async function submit() {
    if (!license || !vehicleType) throw new Error("Missing license or vehicle details.");
    const now = new Date().toISOString();
    const values = {
      team_member_id: member.id,
      vendor_id: member.vendor_id,
      drivers_license_front_url: license.front,
      drivers_license_back_url: license.back,
      drivers_license_expires_on: license.expiresOn,
      vehicle_type: vehicleType,
      insurance_attested_at: now,
      delivery_agreement_accepted_at: now,
    };
    const { error } = existing
      ? await supabase.from("vendor_team_drivers").update(values).eq("id", existing.id)
      : await supabase.from("vendor_team_drivers").insert(values);
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ["vendor_team_drivers", member.vendor_id] });
    await queryClient.invalidateQueries({ queryKey: ["approved_team_drivers", member.vendor_id] });
    await queryClient.invalidateQueries({ queryKey: ["team_driver_for_setup", memberId] });
    router.back();
  }

  return (
    <View className="flex-1 bg-cotto-dark">
      <ScrollView
        ref={keyboard.scrollRef}
        onScroll={keyboard.onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: 64, paddingBottom: 96 + keyboard.keyboardHeight }}
      >
        <TopBarButton icon="back" label="Back" accessibilityLabel="Back" className="self-start mb-4" onPress={() => router.back()} />
        <Text className="mb-2 text-white/70">
          Setting up {member.display_name} as a family driver. Fill this in together with {firstName} -- Cotto reviews it before{" "}
          {firstName} can be picked for deliveries.
        </Text>
        {existing?.status === "active" && (
          <Text className="mb-2 text-yellow-400">Saving changes sends {firstName}'s driver info back for review.</Text>
        )}

        <ProgressBar step={step} labels={STEP_LABELS} />

        {step === 0 &&
          (phoneQuery.data && !changingPhone ? (
            <View className="gap-4">
              <Text className="text-2xl font-bold text-white">{firstName}'s phone</Text>
              <Text className="text-white/80">{formatUsPhone(phoneQuery.data)} ✓ confirmed</Text>
              <Pressable accessibilityRole="button" className="self-start" onPress={() => setChangingPhone(true)}>
                <Text className="text-cotto-accent">Use a different number</Text>
              </Pressable>
              <Pressable className="items-center rounded-lg bg-cotto-accent py-3" onPress={() => setStep(1)}>
                <Text className="font-semibold text-white">Next</Text>
              </Pressable>
            </View>
          ) : (
            <View className="gap-4">
              <Text className="text-2xl font-bold text-white">{firstName}'s mobile number</Text>
              <Text className="text-white/70">We'll text {firstName} a code to confirm it. Cotto uses it to reach whoever is delivering.</Text>
              <PhoneVerificationForm
                teamMemberId={member.id}
                disclosure={<TeamMemberSmsDisclosure name={firstName} />}
                onVerified={async () => {
                  await queryClient.invalidateQueries({ queryKey: ["team_member_phones"] });
                  setChangingPhone(false);
                  setStep(1);
                }}
              />
            </View>
          ))}

        {step === 1 && (
          <LicenseStep
            userId={session.user.id}
            subfolder={`team/${member.id}`}
            heading={`Upload ${firstName}'s driver's license`}
            defaultFrontUrl={license?.front ?? existing?.drivers_license_front_url ?? null}
            defaultBackUrl={license?.back ?? existing?.drivers_license_back_url ?? null}
            defaultExpiresOn={license?.expiresOn ?? existing?.drivers_license_expires_on ?? null}
            onNext={async (values) => {
              setLicense({
                front: values.driversLicenseFrontUrl,
                back: values.driversLicenseBackUrl,
                expiresOn: values.driversLicenseExpiresOn,
              });
              setStep(2);
            }}
          />
        )}

        {step === 2 && (
          <VehicleTypeStep
            defaultValue={vehicleType ?? (existing?.vehicle_type as VehicleType | undefined) ?? null}
            onBack={() => setStep(1)}
            onNext={async (values) => {
              setVehicleType(values.vehicleType);
              setStep(3);
            }}
          />
        )}

        {step === 3 && (
          <InsuranceAttestationStep defaultAttested={false} onBack={() => setStep(2)} onNext={async () => setStep(4)} />
        )}

        {step === 4 && <AgreementStep onBack={() => setStep(3)} onNext={submit} />}
      </ScrollView>
    </View>
  );
}
