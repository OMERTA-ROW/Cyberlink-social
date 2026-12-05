import { useMediaUrl } from "@/hooks/useMediaUrl";

interface Props {
  source: string;
  type: "image" | "video";
  alt: string;
  className?: string;
  controls?: boolean;
  muted?: boolean;
}

export default function ProtectedMedia({ source, type, alt, className, controls, muted }: Props) {
  const { url, error, loading } = useMediaUrl(source);
  if (!url) return <span role="status" className="p-3 text-xs text-muted-foreground">
    {error ? "Media unavailable" : loading ? "Loading media..." : "No media"}
  </span>;
  return type === "image"
    ? <img src={url} alt={alt} loading="lazy" className={className} />
    : <video src={url} aria-label={alt} controls={controls} muted={muted} preload="metadata"
        onClick={(event) => event.stopPropagation()} className={className} />;
}
