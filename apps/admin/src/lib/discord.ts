/** Never-expiring invite that joins the Cotto Discord with the Vendor role.
 * Lives in @cotto/shared so the app and the admin console use the same link. */
export { VENDOR_DISCORD_INVITE_URL } from "@cotto/shared";

/** audit_log action written each time an admin emails the invite. */
export const DISCORD_INVITE_AUDIT_ACTION = "vendor_discord_invite_sent";
