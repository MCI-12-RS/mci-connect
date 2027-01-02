import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ReadMoreTextProps {
  text: string;
  moreLabel: string;
  lessLabel: string;
  className?: string;
}

/** Um texto longo, com as quebras de linha: acima de 5 linhas, "Ler mais" (T12). */
export function ReadMoreText({ text, moreLabel, lessLabel, className }: ReadMoreTextProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || open) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, open]);
  return (
    <div className={className}>
      <p ref={ref} className={cn("whitespace-pre-wrap break-words", !open && "line-clamp-5")}>
        {text}
      </p>
      {(overflows || open) && (
        <Button type="button" variant="link" className="h-11 px-0 text-foreground underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? lessLabel : moreLabel}
        </Button>
      )}
    </div>
  );
}
