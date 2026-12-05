import type { ImportItem, ImportSource } from "./discoveryImport.ts";
import { canonicalLink } from "./discoveryImport.ts";
type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === "object" && !Array.isArray(value) ? value as ObjectValue : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : value ? [value] : [];
function text(value: unknown, length: number): string {
  const v = typeof value === "object" ? object(value)["#text"] : value;
  return String(v ?? "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim().slice(0, length);
}
export function parseDiscoveryFeed(xml: string, source: ImportSource, parseXml: (xml: string) => unknown): ImportItem[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Feed entities are not permitted");
  const parsed = object(parseXml(xml));
  const channel = object(object(parsed.rss).channel);
  const feed = object(parsed.feed);
  if (!parsed.rss && !parsed.feed) throw new Error("Expected RSS or Atom");
  const entries = list(channel.item ?? feed.entry).slice(0, 100);
  const seen = new Set<string>();
  const result: ImportItem[] = [];
  for (const entry of entries) {
    const row = object(entry);
    const title = text(row.title, 300);
    const link = list(row.link).find((value) => typeof value === "string" || ["", "alternate"].includes(String(object(value)["@_rel"] ?? "")));
    const rawLink = typeof link === "string" ? link : object(link)["@_href"];
    if (!title || typeof rawLink !== "string") continue;
    let canonical: string;
    try { canonical = canonicalLink(rawLink); } catch { continue; }
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    const date = text(row.pubDate ?? row.published ?? row.updated, 120);
    result.push({
      source_id: source.id, canonical_url: canonical, title,
      summary: text(row.description ?? row.summary, 600), publisher: source.name,
      creator: text(object(row.author).name ?? row.author ?? row["dc:creator"], 200) || null,
      published_at: date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : null,
    });
    if (result.length === 10) break;
  }
  return result;
}
