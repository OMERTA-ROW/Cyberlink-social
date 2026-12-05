import type { SocialMediaReference } from "../../supabase/functions/_shared/socialMediaAccess";

export function mediaReference(value: string, backendUrl: string): SocialMediaReference | null {
  for (const bucket of ["post-media", "paid-media"] as const) {
    if (value.startsWith(`${bucket}/`)) return { bucket, path: value.slice(bucket.length + 1) };
  }
  if (/^https?:\/\//i.test(value)) {
    const url = new URL(value);
    if (url.origin !== new URL(backendUrl).origin) return null;
    const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/(post-media|paid-media)\/(.+)$/);
    if (!match) return null;
    return { bucket: match[1] as SocialMediaReference["bucket"], path: decodeURIComponent(match[2]) };
  }
  // Existing paid attachments used a bare object path.
  if (/^[0-9a-f-]{36}\//i.test(value)) return { bucket: "paid-media", path: value };
  return null;
}
