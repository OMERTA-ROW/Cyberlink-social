export const SOCIAL_MEDIA_TTL_SECONDS = 60;
export type SocialMediaReference = { bucket: "post-media" | "paid-media"; path: string };

export function isSocialMediaReference(value: unknown): value is SocialMediaReference {
  if (!value || typeof value !== "object") return false;
  const ref = value as Record<string, unknown>;
  return (ref.bucket === "post-media" || ref.bucket === "paid-media")
    && typeof ref.path === "string" && ref.path.length <= 1024
    && /^[0-9a-f-]{36}\/.+$/i.test(ref.path)
    && !ref.path.split("/").some((part) => part === "." || part === ".." || !part)
    && !ref.path.includes("\\")
    && ![...ref.path].some((character) => character.charCodeAt(0) < 32);
}

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

interface Dependencies {
  verifyCaller: (authorization: string | null) => Promise<boolean>;
  canRead: (reference: SocialMediaReference, authorization: string | null) => Promise<boolean>;
  sign: (reference: SocialMediaReference, ttl: number) => Promise<string>;
  log: (outcome: { status: number; count: number }) => void;
}

export async function handleSocialMedia(req: Request, deps: Dependencies): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  let count = 0;
  const respond = (body: unknown, status: number) => {
    deps.log({ status, count });
    return new Response(JSON.stringify(body), { status, headers });
  };
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);
  try {
    const authorization = req.headers.get("Authorization");
    if (!await deps.verifyCaller(authorization)) return respond({ error: "Not authenticated" }, 401);
    const body = await req.json().catch(() => null);
    if (!Array.isArray(body?.references) || body.references.length < 1 || body.references.length > 20
      || !body.references.every(isSocialMediaReference)) {
      return respond({ error: "Provide 1 to 20 valid media references" }, 400);
    }
    const references: SocialMediaReference[] = body.references;
    count = references.length;
    for (const reference of references) {
      if (!await deps.canRead(reference, authorization)) {
        return respond({ error: "Media is not available to this viewer" }, 403);
      }
    }
    const expiresAt = Date.now() + SOCIAL_MEDIA_TTL_SECONDS * 1000;
    const urls = await Promise.all(references.map(async (ref) => ({
      ...ref, signedUrl: await deps.sign(ref, SOCIAL_MEDIA_TTL_SECONDS),
    })));
    return respond({ urls, expiresAt }, 200);
  } catch {
    return respond({ error: "Could not load media" }, 500);
  }
}
