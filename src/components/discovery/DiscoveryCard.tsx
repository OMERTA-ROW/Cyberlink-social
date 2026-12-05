import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { DiscoveryItem } from "@/lib/discovery";
import { officialEmbed } from "../../../supabase/functions/_shared/discoveryImport";
import { toast } from "sonner";

interface Props {
  item: DiscoveryItem;
  onHide?: () => Promise<void>;
  onMute?: () => Promise<void>;
  onShare?: (comment: string, requestId: string) => Promise<void>;
  onRemove?: () => Promise<void>;
  fixture?: boolean;
}
export default function DiscoveryCard({ item, onHide, onMute, onShare, onRemove, fixture }: Props) {
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [comment, setComment] = useState("");
  const [embed, setEmbed] = useState<"idle" | "loaded" | "unavailable">("idle");
  const requestId = useRef<string | null>(null);
  const embedUrl = officialEmbed(item.canonical_url);
  const act = async (operation: () => Promise<void>, success?: string) => {
    if (busy) return;
    setBusy(true);
    try { await operation(); if (success) toast.success(success); }
    catch { toast.error("Discovery action failed. Please retry."); }
    finally { setBusy(false); }
  };
  return (
    <Card className="border-primary/20 bg-card/70 p-4 sm:p-6">
      <p className="mb-2 text-xs uppercase tracking-wide text-primary">{fixture ? "TEST FIXTURE - " : ""}Discovery · {item.publisher}</p>
      <a className="block font-semibold hover:underline" href={item.canonical_url} target="_blank" rel="noopener noreferrer">{item.title}</a>
      {item.creator && <p className="mt-1 text-sm text-muted-foreground">By {item.creator}</p>}
      <p className="mt-1 text-xs text-muted-foreground">{item.published_at
        ? <time dateTime={item.published_at}>{new Date(item.published_at).toLocaleString()}</time>
        : "Publication time not supplied"}</p>
      {item.summary && <p className="mt-3 break-words text-sm">{item.summary}</p>}
      {embedUrl && embed === "idle" && <Button className="mt-3" variant="outline" onClick={() => setEmbed(fixture ? "unavailable" : "loaded")}>Load official embed (YouTube)</Button>}
      {embedUrl && embed === "loaded" && <iframe className="mt-3 aspect-video w-full rounded-md" title={`${item.title} - official YouTube embed`}
        src={embedUrl} loading="lazy" referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin allow-presentation" allow="fullscreen" onError={() => setEmbed("unavailable")} />}
      {embed === "unavailable" && <p className="mt-3 text-sm text-muted-foreground">Embed unavailable. Open the original instead.</p>}
      <a className="mt-3 inline-block text-sm text-primary underline" href={item.canonical_url} target="_blank" rel="noopener noreferrer">Open original · {item.publisher}</a>
      <div className="mt-3 flex flex-wrap gap-2">
        {onHide && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(onHide)}>Hide card</Button>}
        {onMute && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(onMute)}>Mute source</Button>}
        {onShare && <Button size="sm" variant="outline" disabled={busy} onClick={() => {
          requestId.current ??= crypto.randomUUID(); setSharing(!sharing);
        }}>Share with comment</Button>}
        {onRemove && <Button size="sm" variant="destructive" disabled={busy} onClick={() => void act(onRemove)}>Remove import</Button>}
      </div>
      {sharing && onShare && <form className="mt-3 space-y-2" onSubmit={(event) => {
        event.preventDefault();
        void act(async () => {
          await onShare(comment, requestId.current ??= crypto.randomUUID());
          setComment(""); setSharing(false); requestId.current = null;
        }, "Shared to your CyberLink feed");
      }}>
        <Textarea aria-label="Comment on discovery" disabled={busy} value={comment} maxLength={500} onChange={(event) => setComment(event.target.value)} placeholder="Add your perspective…" />
        <Button type="submit" disabled={busy}>{busy ? "Sharing…" : "Publish with attribution"}</Button>
      </form>}
    </Card>
  );
}
