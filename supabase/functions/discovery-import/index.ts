import { createClient } from "npm:@supabase/supabase-js@2";
import { XMLParser, XMLValidator } from "npm:fast-xml-parser@5.12.1";
import { fetchPermittedFeed, handleDiscoveryImport } from "../_shared/discoveryImport.ts";
import { parseDiscoveryFeed } from "../_shared/discoveryParser.ts";

Deno.serve((req) => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const parser = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false });
  return handleDiscoveryImport(req, {
    enabled: Deno.env.get("DISCOVERY_IMPORT_ENABLED") === "true",
    authorize: async (token) => {
      const jobToken = Deno.env.get("DISCOVERY_JOB_TOKEN");
      if (jobToken && jobToken.length >= 32) {
        const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
        const [a, b] = await Promise.all([digest(jobToken), digest(token)]);
        if (a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0) return true;
      }
      const caller = createClient(url, anon, {
        auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data, error } = await caller.auth.getUser();
      if (error || !data.user) return false;
      const role = await caller.rpc("has_role", { _user_id: data.user.id, _role: "admin" });
      if (role.error) throw new Error("Owner check failed");
      return role.data === true;
    },
    sources: async () => {
      const { data, error } = await service.from("discovery_sources").select("*")
        .eq("approved", true).eq("paused", false).is("removed_at", null).order("last_run_at", { nullsFirst: true }).limit(20);
      if (error) throw new Error("Source lookup failed");
      return data ?? [];
    },
    fetchFeed: (source) => fetchPermittedFeed(source,
      (Deno.env.get("DISCOVERY_ALLOWED_HOSTS") ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean),
      async (host) => {
        const addresses = await Promise.allSettled([Deno.resolveDns(host, "A"), Deno.resolveDns(host, "AAAA")]);
        return addresses.flatMap((result) => result.status === "fulfilled" ? result.value : []);
      }),
    parse: (xml, source) => parseDiscoveryFeed(xml, source, (value) => {
      if (XMLValidator.validate(value) !== true) throw new Error("Malformed feed");
      return parser.parse(value);
    }),
    store: async (items) => {
      if (!items.length) return 0;
      const { data, error } = await service.from("discovery_items")
        .upsert(items, { onConflict: "canonical_url", ignoreDuplicates: true }).select("id");
      if (error) throw new Error("Discovery persistence failed");
      return data?.length ?? 0;
    },
    record: async (id, outcome) => {
      const { error } = await service.from("discovery_sources")
        .update({ last_run_at: new Date().toISOString(), last_outcome: outcome }).eq("id", id);
      if (error) throw new Error("Import status write failed");
    },
    log: (outcome) => console.info("discovery_import_request", outcome),
  });
});
