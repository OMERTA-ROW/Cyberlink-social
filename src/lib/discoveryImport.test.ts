import { describe, expect, it, vi } from "vitest";
import { XMLParser } from "fast-xml-parser";
import { canonicalLink, fetchPermittedFeed, handleDiscoveryImport, publicAddress, type ImportSource } from "../../supabase/functions/_shared/discoveryImport";
import { parseDiscoveryFeed } from "../../supabase/functions/_shared/discoveryParser";
const source: ImportSource = { id: "s", name: "Fixture publisher", feed_url: "https://publisher.example/feed.xml", approved: true, paused: false, removed_at: null };
const parser = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false });
const xml = `<rss><channel><item><title>Test story</title><link>https://publisher.example/story?utm_source=a</link><description><![CDATA[<p>Permitted metadata</p>]]></description><pubDate>Fri, 05 Dec 2025 10:00:00 GMT</pubDate></item><item><title>Duplicate</title><link>https://publisher.example/story</link></item></channel></rss>`;

describe("discovery importer", () => {
  it("deduplicates tracking variants, preserves attribution and never invents publication dates", () => {
    const items = parseDiscoveryFeed(xml, source, (value) => parser.parse(value));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ canonical_url: "https://publisher.example/story", publisher: "Fixture publisher", summary: "Permitted metadata" });
    expect(parseDiscoveryFeed('<feed><entry><title>Atom</title><link href="https://publisher.example/atom"/></entry></feed>', source, (v) => parser.parse(v))[0].published_at).toBeNull();
    expect(() => parseDiscoveryFeed("<!DOCTYPE rss><rss/>", source, (v) => parser.parse(v))).toThrow("entities");
    expect(() => canonicalLink("https://secret@publisher.example/feed")).toThrow();
  });
  it("denies unapproved hosts, private DNS answers, redirects and oversized feeds", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(xml, { headers: { "content-type": "application/rss+xml" } }));
    await expect(fetchPermittedFeed(source, [], async () => ["93.184.216.34"], fetcher)).rejects.toThrow("approved");
    await expect(fetchPermittedFeed(source, ["publisher.example"], async () => ["127.0.0.1"], fetcher)).rejects.toThrow("denied");
    expect(fetcher).not.toHaveBeenCalled();
    await fetchPermittedFeed(source, ["publisher.example"], async () => ["93.184.216.34"], fetcher);
    expect(fetcher.mock.calls[0][1]?.redirect).toBe("error");
    fetcher.mockResolvedValue(new Response("a".repeat(512_001), { headers: { "content-type": "application/xml" } }));
    await expect(fetchPermittedFeed(source, ["publisher.example"], async () => ["93.184.216.34"], fetcher)).rejects.toThrow("size");
    for (const address of ["10.0.0.1", "169.254.169.254", "192.168.1.1", "::1", "fc00::1", "::ffff:127.0.0.1"]) expect(publicAddress(address)).toBe(false);
  });
  it("rejects missing/invalid credentials and does not collect when disabled", async () => {
    const deps = {
      enabled: false, authorize: async (token: string) => token === "valid",
      sources: vi.fn(async () => [source]), fetchFeed: async () => xml,
      parse: (value: string, s: ImportSource) => parseDiscoveryFeed(value, s, (v) => parser.parse(v)),
      store: vi.fn(async () => 1), record: vi.fn(async () => {}), log: vi.fn(),
    };
    for (const token of ["", "invalid"]) {
      const result = await handleDiscoveryImport(new Request("https://local/import", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} }), deps);
      expect(result.status).toBe(401);
    }
    expect((await handleDiscoveryImport(new Request("https://local/import", { method: "POST", headers: { Authorization: "Bearer valid" } }), deps)).status).toBe(503);
    expect(deps.sources).not.toHaveBeenCalled();
  });
  it("skips paused/removed sources, continues after a broken feed and retries without duplicates", async () => {
    const stored = new Set<string>();
    const deps = {
      enabled: true, authorize: async () => true,
      sources: async () => [source, { ...source, id: "paused", paused: true }, { ...source, id: "removed", removed_at: "now" }, { ...source, id: "broken" }],
      fetchFeed: async (s: ImportSource) => { if (s.id === "broken") throw new Error("Fixture failure"); return xml; },
      parse: (value: string, s: ImportSource) => parseDiscoveryFeed(value, s, (v) => parser.parse(v)),
      store: async (items: ReturnType<typeof parseDiscoveryFeed>) => {
        let count = 0;
        for (const item of items) if (!stored.has(item.canonical_url)) { stored.add(item.canonical_url); count++; }
        return count;
      },
      record: vi.fn(async () => {}), log: vi.fn(),
    };
    const request = () => new Request("https://local/import", { method: "POST", headers: { Authorization: "Bearer fixture" } });
    const result = await handleDiscoveryImport(request(), deps);
    expect(result.status).toBe(207);
    expect(await result.json()).toEqual({ imported: 1, failed: 1, sources: 2 });
    expect(await (await handleDiscoveryImport(request(), deps)).json()).toEqual({ imported: 0, failed: 1, sources: 2 });
  });
});
