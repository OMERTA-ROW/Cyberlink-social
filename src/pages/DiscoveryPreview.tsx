import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AppShell from "@/components/layout/AppShell";
import DiscoveryCard from "@/components/discovery/DiscoveryCard";
import { Button } from "@/components/ui/button";
import type { DiscoveryItem } from "@/lib/discovery";
import { XMLParser } from "fast-xml-parser";
import { parseDiscoveryFeed } from "../../supabase/functions/_shared/discoveryParser";

const xml = `<rss><channel><item><title>Permitted metadata fixture</title><link>https://publisher.example/story?utm_source=fixture</link><description>Parsed locally from a labeled RSS fixture. No live source was fetched.</description><pubDate>Sat, 05 Dec 2026 10:00:00 GMT</pubDate></item><item><title>Duplicate tracking variant</title><link>https://publisher.example/story</link></item></channel></rss>`;
const parsed = parseDiscoveryFeed(xml, { id: "fixture", name: "TEST publisher", feed_url: "https://publisher.example/feed.xml", approved: true, paused: false, removed_at: null },
  (value) => new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false }).parse(value));
let loaded = 12;
export default function DiscoveryPreview() {
  const { fixtureId } = useParams();
  const navigate = useNavigate();
  const [count, setCount] = useState(loaded);
  const [hidden, setHidden] = useState<string[]>([]);
  const [muted, setMuted] = useState<string[]>([]);
  const [shared, setShared] = useState("");
  const rows: DiscoveryItem[] = Array.from({ length: count }, (_, index) => ({
    ...parsed[0], id: `fixture-${index}`, source_id: `source-${index % 4}`,
    title: index === 0 ? "Unavailable official embed fixture" : `Discovery fixture ${index + 1}`,
    canonical_url: index === 0 ? "https://youtube.com/watch?v=fixture1234" : `https://publisher.example/story/${index}`,
    imported_at: "2026-12-05T10:00:00Z", removed_at: null,
  }));
  return <AppShell><div className="mx-auto max-w-2xl space-y-4 p-4">
    <div className="rounded-lg border border-amber-500 p-4 text-sm" role="note">
      <strong>TEST FIXTURE PREVIEW - not a live backend or import.</strong>
      <p>Dev-only. RSS input: 2 entries; canonical deduplication: {parsed.length} item. Actions are browser-only. No publishing or account connection occurs.</p>
    </div>
    {fixtureId ? <div className="space-y-4">
      <h1 className="text-xl font-semibold">Fixture thread {fixtureId}</h1>
      <p>Read-only navigation fixture; no native post is claimed to exist.</p>
      <Button onClick={() => navigate(-1)}>Return to fixture feed</Button>
    </div> : <>
      <h1 className="text-xl font-semibold">Discovery pilot fixtures</h1>
      {shared && <p role="status" className="break-words">Shared fixture only: {shared}</p>}
      {rows.filter((item) => !hidden.includes(item.id) && !muted.includes(item.source_id)).map((item) => <div key={item.id} className="space-y-2">
        <DiscoveryCard item={item} fixture
          onHide={async () => setHidden((ids) => [...ids, item.id])}
          onMute={async () => setMuted((ids) => [...ids, item.source_id])}
          onShare={async (comment) => setShared(`${comment} - ${item.publisher}: ${item.canonical_url}`)} />
        <Link className="inline-block text-sm text-primary underline" to={`/__discovery-preview/post/${item.id}`}>Open fixture thread {item.id}</Link>
      </div>)}
      <Button onClick={() => { loaded += 12; setCount(loaded); }}>Load another fixture page</Button>
    </>}
  </div></AppShell>;
}
