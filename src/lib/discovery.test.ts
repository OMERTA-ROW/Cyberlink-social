import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { balancedDiscoveries, type DiscoveryItem } from "./discovery";
import { officialEmbed } from "../../supabase/functions/_shared/discoveryImport";
describe("discovery presentation", () => {
  it("caps each source and removes duplicate links and moderated rows", () => {
    const item = (id: string, source_id: string, canonical_url = id, removed_at: string | null = null): DiscoveryItem => ({
      id, source_id, canonical_url, removed_at, title: id, publisher: source_id, creator: null, summary: "", published_at: null, imported_at: "2026-12-06",
    });
    expect(balancedDiscoveries([item("1", "a"), item("2", "a"), item("3", "a"), item("4", "b", "1"), item("5", "b"), item("6", "c", "6", "removed")]).map((i) => i.id)).toEqual(["1", "2", "5"]);
  });
  it("uses only known official embeds and leaves other items as original link cards", () => {
    expect(officialEmbed("https://youtube.com/watch?v=fixture1234")).toBe("https://www.youtube-nocookie.com/embed/fixture1234");
    expect(officialEmbed("https://youtube.com.evil.example/watch?v=fixture1234")).toBeNull();
    expect(officialEmbed("https://publisher.example/video")).toBeNull();
    expect(officialEmbed("https://youtu.be/invalid")).toBeNull();
  });
});
