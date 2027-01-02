import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { publicImageUrl } from "@/lib/images/rules";
import { cn } from "@/lib/utils";

interface EntityImageProps {
  path: string | null;
  /** O título do evento ou o nome da escola: o texto alternativo. */
  title: string;
  className?: string;
}

/**
 * A imagem de um evento ou de uma escola (PAD-EE-B), sempre em 16:9: o espaço já existe antes de ela
 * carregar, e a tela não salta. Sem imagem, ou se ela não abrir, a arte neutra.
 */
export function EntityImage({ path, title, className }: EntityImageProps) {
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const box = cn("aspect-video w-full overflow-hidden bg-muted", className);
  if (!path || failedPath === path) {
    return (
      <div className={cn(box, "flex items-center justify-center")} aria-hidden="true" data-testid="neutral-image">
        <CalendarDays className="h-10 w-10 text-muted-foreground" />
      </div>
    );
  }
  return (
    <div className={box}>
      <img
        src={publicImageUrl(path)}
        alt={title}
        loading="lazy"
        className="h-full w-full object-cover"
        onError={() => setFailedPath(path)}
      />
    </div>
  );
}
