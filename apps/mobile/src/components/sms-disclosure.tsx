import { PRIVACY_URL, TERMS_URL } from "@cotto/shared";
import { Linking, Text } from "react-native";

function PolicyLinks() {
  return (
    <>
      <Text className="text-cotto-accent underline" onPress={() => Linking.openURL(PRIVACY_URL)}>
        Privacy Policy
      </Text>{" "}
      |{" "}
      <Text className="text-cotto-accent underline" onPress={() => Linking.openURL(TERMS_URL)}>
        Terms of Service
      </Text>
    </>
  );
}

/** Twilio A2P 10DLC-required inline SMS disclosure: must sit directly below
 * the phone field, visible before the button, not behind a checkbox or a
 * "see more" toggle. The wording is what the approved campaign registered:
 * don't change it. text-sm (14px) clears the 12px minimum. */
export function SmsDisclosure() {
  return (
    <Text className="text-sm text-white/70">
      By providing your phone number, you agree to receive transactional SMS messages from Cotto Marketplace about
      your orders, including order confirmations, status updates, delivery alerts, and account notifications.
      Message frequency varies based on order activity. Msg &amp; data rates may apply. Reply STOP to opt out, HELP
      for help. <PolicyLinks />
    </Text>
  );
}

/** For a family driver's number, entered by the cook with them present
 * (§61 group E): they only get the verification text. */
export function TeamMemberSmsDisclosure({ name }: { name: string }) {
  return (
    <Text className="text-sm text-white/70">
      By providing this phone number, {name} agrees to receive a one-time verification text from Cotto Marketplace
      (an account notification). Enter {name}'s own mobile number with them present. Msg &amp; data rates may apply.
      Reply STOP to opt out, HELP for help. <PolicyLinks />
    </Text>
  );
}
