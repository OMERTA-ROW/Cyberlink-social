export interface ImportSource {
  id: string;
  name: string;
  feed_url: string;
  approved: boolean;
  paused: boolean;
  removed_at: string | null;
}
export interface ImportItem {
  source_id: string;
  canonical_url: string;
  title: string;
  summary: string;
  publisher: string;
  creator: string | null;
  published_at: string | null;
}
export function canonicalLink(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port
    || !/^[a-z0-9.-]+$/i.test(url.hostname)
    || !url.hostname.includes(".") || /^\d+\./.test(url.hostname)
    || /\.(?:local|localhost|internal|test)$/i.test(url.hostname)) throw new Error("Invalid public link");
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if (url.href.length > 2048) throw new Error("Link too long");
  return url.href;
}
export function officialEmbed(link: string): string | null {
  const url = new URL(link);
  const id = url.hostname === "youtu.be" ? url.pathname.slice(1)
    : ["youtube.com", "www.youtube.com"].includes(url.hostname) && url.pathname === "/watch"
      ? url.searchParams.get("v") : null;
  return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}
export function publicAddress(address: string): boolean {
  if (address.includes(":")) {
    return /^[23][0-9a-f]{3}:/i.test(address) && !/^2001:(db8|0):/i.test(address);
  }
  const p = address.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return !(p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224
    || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31)
    || (p[0] === 192 && (p[1] === 168 || p[1] === 0))
    || (p[0] === 100 && p[1] >= 64 && p[1] <= 127)
    || (p[0] === 198 && (p[1] === 18 || p[1] === 19 || p[1] === 51))
    || (p[0] === 203 && p[1] === 0 && p[2] === 113));
}
export async function fetchPermittedFeed(
  source: ImportSource, allowedHosts: string[], resolve: (host: string) => Promise<string[]>,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const url = new URL(canonicalLink(source.feed_url));
  if (!allowedHosts.includes(url.hostname)) throw new Error("Source host is not approved");
  const addresses = await resolve(url.hostname);
  if (!addresses.length || addresses.some((address) => !publicAddress(address))) throw new Error("Source address denied");
  const response = await fetcher(url.href, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!response.ok || !response.body) throw new Error("Feed fetch failed");
  const contentType = response.headers.get("content-type") ?? "";
  if (!/(xml|rss|atom)/i.test(contentType)) throw new Error("Unsupported feed content type");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 512_000) throw new Error("Feed exceeds size limit");
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}
const headers = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
interface Dependencies {
  enabled: boolean;
  authorize: (token: string) => Promise<boolean>;
  sources: () => Promise<ImportSource[]>;
  fetchFeed: (source: ImportSource) => Promise<string>;
  parse: (xml: string, source: ImportSource) => ImportItem[];
  store: (items: ImportItem[]) => Promise<number>;
  record: (sourceId: string, outcome: string) => Promise<void>;
  log: (outcome: { status: number; imported: number; failed: number }) => void;
}
export async function handleDiscoveryImport(req: Request, deps: Dependencies): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  let imported = 0, failed = 0;
  const reply = (status: number, body: object) => {
    deps.log({ status, imported, failed });
    return new Response(JSON.stringify(body), { status, headers });
  };
  if (req.method !== "POST") return reply(405, { error: "POST required" });
  try {
    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token || token.length > 4096 || !await deps.authorize(token)) return reply(401, { error: "Import credential required" });
    if (!deps.enabled) return reply(503, { error: "Live discovery imports are disabled" });
    const sources = (await deps.sources()).filter((s) => s.approved && !s.paused && !s.removed_at).slice(0, 20);
    for (const source of sources) {
      let outcome = "imported";
      try { imported += await deps.store(deps.parse(await deps.fetchFeed(source), source).slice(0, 10)); }
      catch { failed++; outcome = "failed"; }
      await deps.record(source.id, outcome);
    }
    return reply(failed ? 207 : 200, { imported, failed, sources: sources.length });
  } catch { return reply(503, { error: "Discovery import failed", imported, failed }); }
}
