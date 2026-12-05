import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useIsCeo } from "@/hooks/useIsCeo";
import type { DiscoverySource } from "@/lib/discovery";
import { canonicalLink } from "../../../supabase/functions/_shared/discoveryImport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export default function DiscoverySources({ onChanged }: { onChanged: () => void }) {
  const { isCeo } = useIsCeo();
  const [sources, setSources] = useState<DiscoverySource[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(""), [url, setUrl] = useState(""), [permission, setPermission] = useState("");
  const load = useCallback(async () => {
    setError(false);
    const result = await supabase.from("discovery_sources").select("*").order("created_at", { ascending: false });
    if (result.error) { setError(true); return; }
    setSources(result.data ?? []);
  }, []);
  useEffect(() => { if (isCeo) void load(); }, [isCeo, load]);
  if (!isCeo) return null;
  const action = async (operation: () => Promise<void>) => {
    setBusy(true);
    try { await operation(); await load(); onChanged(); }
    catch { toast.error("Source change failed. Check permission and retry."); }
    finally { setBusy(false); }
  };
  const update = (source: DiscoverySource, changes: Partial<DiscoverySource>) => action(async () => {
    const { error } = await supabase.from("discovery_sources").update(changes).eq("id", source.id);
    if (error) throw error;
  });
  return <details className="rounded-lg border border-border p-4">
    <summary className="cursor-pointer font-medium">Owner discovery sources</summary>
    <p className="my-3 text-sm text-muted-foreground">Sources start unapproved and paused. Live collection stays disabled until server configuration, source permission and staging verification are complete. No media is downloaded.</p>
    {error && <p role="alert">Could not load sources. <Button variant="ghost" onClick={() => void load()}>Retry</Button></p>}
    <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      void action(async () => {
        const { error } = await supabase.from("discovery_sources").insert({
          name: name.trim(), feed_url: canonicalLink(url), permission_reference: permission.trim(),
        });
        if (error) throw error;
        setName(""); setUrl(""); setPermission("");
      });
    }}>
      <Input aria-label="Publisher name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Publisher name" />
      <Input aria-label="Permitted RSS or Atom URL" type="url" required value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://publisher.example/feed.xml" />
      <Input aria-label="Automated collection permission reference" required maxLength={2048} value={permission} onChange={(event) => setPermission(event.target.value)} placeholder="Permission or terms reference (metadata collection)" />
      <Button disabled={busy}>Add paused source</Button>
    </form>
    <div className="mt-3 space-y-3">{sources.map((source) => <div key={source.id} className="rounded-md border p-3 text-sm">
      <p className="font-medium">{source.name} · {source.removed_at ? "Removed" : !source.approved ? "Awaiting approval" : source.paused ? "Paused" : "Approved for collection"}</p>
      <p className="break-all text-muted-foreground">{source.permission_reference}</p>
      {source.last_run_at && <p>Last run: {new Date(source.last_run_at).toLocaleString()} · {source.last_outcome}</p>}
      {!source.removed_at && <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void update(source, source.approved
          ? { paused: !source.paused } : { approved: true, paused: false })}>{!source.approved ? "Approve & start" : source.paused ? "Resume" : "Pause"}</Button>
        <Button size="sm" variant="destructive" disabled={busy} onClick={() => void update(source, { removed_at: new Date().toISOString(), paused: true, approved: false })}>Remove source</Button>
      </div>}
    </div>)}</div>
    <Button className="mt-3" variant="outline" disabled={busy} onClick={() => void action(async () => {
      const { data, error } = await supabase.functions.invoke("discovery-import");
      if (error) throw error;
      if (data.failed) toast.error(`${data.failed} source imports failed; native posts are unaffected.`);
      else toast.success(`Imported ${data.imported} permitted items`);
    })}>Run authorized import</Button>
  </details>;
}
