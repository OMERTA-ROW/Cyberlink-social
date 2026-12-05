import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
export type DiscoveryItem = Database["public"]["Tables"]["discovery_items"]["Row"];
export type DiscoverySource = Database["public"]["Tables"]["discovery_sources"]["Row"];

export function balancedDiscoveries(items: DiscoveryItem[], perSource = 2): DiscoveryItem[] {
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  return items.filter((item) => {
    const count = counts.get(item.source_id) ?? 0;
    if (item.removed_at || seen.has(item.canonical_url) || count >= perSource) return false;
    seen.add(item.canonical_url);
    counts.set(item.source_id, count + 1);
    return true;
  });
}
export async function fetchDiscoveries(): Promise<DiscoveryItem[]> {
  const { data, error } = await supabase.from("discovery_items").select("*")
    .order("imported_at", { ascending: false }).order("id", { ascending: false }).limit(100);
  if (error) throw error;
  return balancedDiscoveries(data ?? []).slice(0, 20);
}
async function viewerId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Sign in to customize discovery");
  return data.user.id;
}
export async function hideDiscovery(item: DiscoveryItem) {
  const { error } = await supabase.from("discovery_hides").upsert({ user_id: await viewerId(), item_id: item.id });
  if (error) throw error;
}
export async function muteDiscovery(item: DiscoveryItem) {
  const { error } = await supabase.from("discovery_mutes").upsert({ user_id: await viewerId(), source_id: item.source_id });
  if (error) throw error;
}
export async function shareDiscovery(item: DiscoveryItem, comment: string, requestId: string) {
  const { data, error } = await supabase.rpc("share_discovery", {
    item_uuid: item.id, comment_text: comment, request_uuid: requestId,
  });
  if (error) throw error;
  return data;
}
