import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleSocialMedia, SOCIAL_MEDIA_TTL_SECONDS, type SocialMediaReference } from "../../supabase/functions/_shared/socialMediaAccess";
import { mediaReference } from "./mediaReference";

const ref = { bucket: "post-media" as const, path: "10000000-0000-0000-0000-000000000001/private.png" };
const request = (token = "valid", extra = {}) => new Request("https://fixture.invalid/social-media", {
  method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ references: [ref], ...extra }),
});
const dependencies = () => ({
  verifyCaller: vi.fn(async () => true),
  canRead: vi.fn(async () => true),
  sign: vi.fn(async (_reference: SocialMediaReference, _ttl: number) =>
    "https://fixture.invalid/storage/v1/object/sign/post-media/private.png?token=fixture"),
  log: vi.fn(),
});
afterEach(() => vi.useRealTimers());

describe("bounded private-media signer", () => {
  it("rejects strangers before signing any object", async () => {
    const deps = dependencies();
    deps.canRead.mockResolvedValue(false);
    const response = await handleSocialMedia(request(), deps);
    expect(response.status).toBe(403);
    expect(deps.sign).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain(ref.path);
    expect(deps.log).toHaveBeenCalledWith({ status: 403, count: 1 });
  });
  it("denies invalid user credentials", async () => {
    const deps = dependencies();
    deps.verifyCaller.mockResolvedValue(false);
    expect((await handleSocialMedia(request("invalid"), deps)).status).toBe(401);
    expect(deps.canRead).not.toHaveBeenCalled();
    expect(deps.sign).not.toHaveBeenCalled();
  });
  it("fails closed on access-check or signing errors", async () => {
    const deps = dependencies();
    deps.canRead.mockRejectedValue(new Error("sensitive backend detail"));
    const response = await handleSocialMedia(request(), deps);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("sensitive");
    expect(deps.sign).not.toHaveBeenCalled();
  });
  it("rejects traversal and unsupported buckets", async () => {
    for (const reference of [{ ...ref, path: `${ref.path}/../secret` }, { ...ref, bucket: "avatars" }]) {
      const deps = dependencies();
      expect((await handleSocialMedia(request("valid", { references: [reference] }), deps)).status).toBe(400);
      expect(deps.sign).not.toHaveBeenCalled();
    }
  });
  it("ignores caller TTLs and expires a cryptographically signed local fixture at 60 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    const deps = dependencies();
    // A local storage-token fixture, not a live Supabase Storage round-trip.
    const secret = "local-fixture-only";
    deps.sign.mockImplementation(async (_reference, ttl) => {
      const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + ttl })).toString("base64url");
      const signature = createHmac("sha256", secret).update(payload).digest("base64url");
      return `https://fixture.invalid/storage/v1/object/sign/post-media/private.png?token=${payload}.${signature}`;
    });
    const response = await handleSocialMedia(request("valid", { expiresIn: 86400 }), deps);
    const body = await response.json();
    const token = new URL(body.urls[0].signedUrl).searchParams.get("token")!;
    const [payload, signature] = token.split(".");
    const fixtureCanFetch = () => signature === createHmac("sha256", secret).update(payload).digest("base64url")
      && JSON.parse(Buffer.from(payload, "base64url").toString()).exp > Math.floor(Date.now() / 1000);
    expect(deps.sign).toHaveBeenCalledWith(ref, SOCIAL_MEDIA_TTL_SECONDS);
    expect(body.expiresAt).toBe(Date.now() + 60_000);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(fixtureCanFetch()).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(fixtureCanFetch()).toBe(false);
  });
});

describe("legacy media references", () => {
  it("converts public and signed bucket URLs into paths rather than rendering public bytes", () => {
    const backend = "https://backend.invalid";
    expect(mediaReference(`${backend}/storage/v1/object/public/post-media/${ref.path}`, backend)).toEqual(ref);
    expect(mediaReference(`${backend}/storage/v1/object/sign/post-media/${ref.path}?token=old`, backend)).toEqual(ref);
    expect(mediaReference(`post-media/${ref.path}`, backend)).toEqual(ref);
    expect(mediaReference(ref.path, backend)).toEqual({ bucket: "paid-media", path: ref.path });
  });
});
