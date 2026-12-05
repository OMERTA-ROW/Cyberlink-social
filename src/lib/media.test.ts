import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), authChanged: null as null | (() => void) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { onAuthStateChange: (callback: () => void) => { mocks.authChanged = callback; } },
    functions: { invoke: mocks.invoke },
  },
}));
import { resolveMediaUrl } from "./media";
const path = "post-media/10000000-0000-0000-0000-000000000001/private.png";
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
  mocks.authChanged?.();
  mocks.invoke.mockReset().mockImplementation(async (_name, { body }) => ({
    data: {
      urls: body.references.map((ref: { bucket: string; path: string }) => ({
        ...ref, signedUrl: `https://fixture.invalid/storage/v1/object/sign/${ref.bucket}/${ref.path}?token=fixture-${Date.now()}`,
      })),
      expiresAt: Date.now() + 60_000,
    }, error: null,
  }));
});
afterEach(() => vi.useRealTimers());

describe("signed-media cache", () => {
  it("refreshes before expiry and never reuses an expired URL", async () => {
    const first = await resolveMediaUrl(path);
    vi.advanceTimersByTime(39_000);
    expect(await resolveMediaUrl(path)).toBe(first);
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(21_000);
    expect(await resolveMediaUrl(path)).not.toBe(first);
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
  });
  it("does not reuse another account's cached link after sign-out", async () => {
    await resolveMediaUrl(path);
    mocks.authChanged?.();
    mocks.invoke.mockResolvedValue({ data: null, error: { status: 403 } });
    await expect(resolveMediaUrl(path)).rejects.toThrow("Media is unavailable");
  });
  it("rejects failed or expired signing responses instead of returning a public URL", async () => {
    mocks.invoke.mockResolvedValue({ data: { urls: [], expiresAt: Date.now() - 1 }, error: null });
    await expect(resolveMediaUrl(path)).rejects.toThrow("Invalid media response");
  });
});
