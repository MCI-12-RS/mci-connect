import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";

const BUCKET_URL = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/public-images`;

interface TargetImageProps {
  /** O caminho no balde público; nulo, a arte neutra. */
  path: string | null;
  /** O título da escola ou do evento (PAD-EE-B). */
  alt: string;
  className?: string;
}

/** A imagem 16:9 da escola ou do evento na página pública (PAD-EE-B); sem ela, ou se não carregar, a arte neutra. */
export function TargetImage({ path, alt, className }: TargetImageProps) {
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const box = cn("aspect-video w-full overflow-hidden rounded-lg bg-muted", className);
  if (!path || failedPath === path) {
    return (
      <div className={cn(box, "flex items-center justify-center")} aria-hidden="true">
        <CalendarDays className="h-10 w-10 text-muted-foreground" />
      </div>
    );
  }
  return (
    <div className={box}>
      <img
        src={`${BUCKET_URL}/${path.split("/").map(encodeURIComponent).join("/")}`}
        alt={alt}
        loading="lazy"
        className="h-full w-full object-cover"
        onError={() => setFailedPath(path)}
      />
    </div>
  );
}
