import { useRef } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { FIELD_BLOCK } from "@/components/cells/cell-form-ui";
import { FieldMessages } from "@/components/members/FieldMessages";
import type { ImageUpload } from "@/hooks/use-image-upload";
import { fieldA11yProps } from "@/lib/a11y";
import { IMAGE_TEXTS as TEXTS, IMAGE_TYPES, publicImageUrl } from "@/lib/images/rules";

interface ImageFieldProps {
  id: string;
  label: string;
  /** O caminho gravado ou recém-enviado; vazio: sem imagem. */
  path: string;
  upload: ImageUpload;
  onRemove: () => void;
  /** A recusa do servidor ao salvar (`image_not_found`). */
  error?: string;
}

/** O campo da imagem (PAD-EE-B): escolher, prévia, trocar e remover. */
export function ImageField({ id, label, path, upload, onRemove, error }: ImageFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const message = upload.error ?? error;
  const preview = upload.sendingUrl ?? (path ? publicImageUrl(path) : null);
  return (
    <div className={FIELD_BLOCK}>
      <Label id={`${id}-label`}>{label}</Label>
      {preview && (
        <div className="relative aspect-video w-full max-w-sm overflow-hidden rounded-md border bg-muted">
          <img src={preview} alt={TEXTS.previewAlt} className="h-full w-full object-cover" />
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        className="hidden"
        data-testid={`${id}-file`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // O mesmo arquivo, corrigido, pode ser escolhido de novo.
          event.target.value = "";
          if (file) void upload.choose(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          ref={buttonRef}
          id={id}
          type="button"
          variant="outline"
          className="h-11 md:h-10"
          aria-disabled={upload.isSending || undefined}
          // O nome diz o campo e a ação: um `htmlFor` no rótulo esconderia "Escolher imagem".
          aria-labelledby={`${id}-label ${id}`}
          onClick={() => !upload.isSending && inputRef.current?.click()}
          {...fieldA11yProps(id, { error: message, hint: TEXTS.hint })}
        >
          {upload.isSending ? (
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
          )}
          {path ? TEXTS.replace : TEXTS.choose}
        </Button>
        {path && !upload.isSending && (
          <Button
            type="button"
            variant="ghost"
            className="h-11 md:h-10"
            onClick={() => {
              upload.clearError();
              onRemove();
              buttonRef.current?.focus();
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {TEXTS.remove}
          </Button>
        )}
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {upload.isSending ? TEXTS.sending : ""}
      </p>
      <div role={message ? "alert" : undefined}>
        <FieldMessages id={id} error={message} hint={TEXTS.hint} />
      </div>
    </div>
  );
}
