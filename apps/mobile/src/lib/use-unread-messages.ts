import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./auth-context";
import { supabase } from "./supabase";
import { EMPTY_UNREAD, summarizeUnread, type UnreadMessages, type UnreadRow } from "./unread-summary";

export type { UnreadMessages };

// Unread message badges (HANDOFF.md §58 group 5). A message is unread while
// `read_at` is null; MessageThread sets it when the recipient opens the
// thread and then invalidates UNREAD_MESSAGES_KEY so badges clear at once.

export const UNREAD_MESSAGES_KEY = "unread_messages";

export function useUnreadMessages(): UnreadMessages {
  const { session } = useAuth();
  const me = session?.user.id;
  const query = useQuery({
    queryKey: [UNREAD_MESSAGES_KEY, me],
    enabled: !!me,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("vendor_suborder_id, vendor_suborders(delivery_bundle_id, orders(customer_profile_id), vendors(owner_profile_id))")
        .eq("to_profile_id", me!)
        .is("read_at", null);
      if (error) throw error;
      return summarizeUnread((data ?? []) as unknown as UnreadRow[], me!);
    },
  });
  return query.data ?? EMPTY_UNREAD;
}
