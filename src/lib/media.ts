import { supabase } from "@/integrations/supabase/client";
import { mediaReference } from "@/lib/mediaReference";
import type { SocialMediaReference } from "../../supabase/functions/_shared/socialMediaAccess";

export const PAID_MEDIA_BUCKET = "paid-media";
export const isPaidMediaPath = (url: string) => !!url && !/^https?:\/\//i.test(url);

type MediaItem = { url: string; type: "image" | "video" };
const cache = new Map<string, { url: string; expiresAt: number }>();
let authRevision = 0;
supabase.auth.onAuthStateChange(() => {
  authRevision++;
  cache.clear();
});
const keyOf = (ref: SocialMediaReference) => `${ref.bucket}/${ref.path}`;
const referenceOf = (url: string) => mediaReference(url, import.meta.env.VITE_SUPABASE_URL);

async function signReferences(refs: SocialMediaReference[]): Promise<Map<string, string>> {
  const revision = authRevision;
  const result = new Map<string, string>();
  const missing = refs.filter((ref) => {
    const hit = cache.get(keyOf(ref));
    if (hit && hit.expiresAt > Date.now()) {
      result.set(keyOf(ref), hit.url);
      return false;
    }
    return true;
  });
  for (let offset = 0; offset < missing.length; offset += 20) {
    const batch = missing.slice(offset, offset + 20);
    const { data, error } = await supabase.functions.invoke("social-media", { body: { references: batch } });
    if (error) throw new Error("Media is unavailable or access has changed");
    if (revision !== authRevision) throw new Error("Account changed while loading media");
    if (!data || !Array.isArray(data.urls) || typeof data.expiresAt !== "number"
      || data.expiresAt <= Date.now() || data.expiresAt > Date.now() + 60_000) {
      throw new Error("Invalid media response");
    }
    for (const ref of batch) {
      const row = data.urls.find((item: { bucket?: string; path?: string }) =>
        item.bucket === ref.bucket && item.path === ref.path);
      if (typeof row?.signedUrl !== "string" || !row.signedUrl.includes("/storage/v1/object/sign/")) {
        throw new Error("Invalid signed media link");
      }
      result.set(keyOf(ref), row.signedUrl);
      cache.set(keyOf(ref), { url: row.signedUrl, expiresAt: data.expiresAt - 20_000 });
    }
    if (cache.size > 500) cache.clear();
  }
  return result;
}

export async function resolveMediaUrl(url: string): Promise<string> {
  const ref = referenceOf(url);
  if (!ref) return url;
  const urls = await signReferences([ref]);
  return urls.get(keyOf(ref))!;
}

/** Existing URLs and new bucket paths both go through the server access check. */
export async function resolvePostsMedia<P extends { media: MediaItem[] }>(
  posts: P[]
): Promise<P[]> {
  const refs = new Map<string, SocialMediaReference>();
  for (const item of posts.flatMap((p) => p.media ?? [])) {
    const ref = referenceOf(item.url);
    if (ref) refs.set(keyOf(ref), ref);
  }
  const signed = await signReferences([...refs.values()]);
  return posts.map((p) => ({
    ...p,
    media: (p.media ?? []).map((m) => {
      const ref = referenceOf(m.url);
      return ref ? { ...m, url: signed.get(keyOf(ref))! } : m;
    }),
  }));
}
