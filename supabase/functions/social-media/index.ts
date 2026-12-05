import { createClient } from "npm:@supabase/supabase-js@2";
import { handleSocialMedia } from "../_shared/socialMediaAccess.ts";

Deno.serve((req) => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const authorization = req.headers.get("Authorization");
  const isAnon = !authorization || authorization === `Bearer ${anonKey}`;
  const caller = createClient(url, anonKey, {
    auth: { persistSession: false },
    global: isAnon ? {} : { headers: { Authorization: authorization } },
  });
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  return handleSocialMedia(req, {
    verifyCaller: async () => {
      if (isAnon) return true;
      const { data, error } = await caller.auth.getUser();
      return !error && !!data.user;
    },
    canRead: async (ref) => {
      const { data, error } = await caller.rpc("can_read_social_media", {
        bucket: ref.bucket, object_path: ref.path,
      });
      if (error) throw new Error("Media access check failed");
      return data === true;
    },
    sign: async (ref, ttl) => {
      const { data, error } = await service.storage.from(ref.bucket).createSignedUrl(ref.path, ttl);
      if (error || !data?.signedUrl) throw new Error("Media signing failed");
      return data.signedUrl;
    },
    log: (outcome) => console.info("social_media_request", outcome),
  });
});
