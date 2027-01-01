import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FieldError, FieldHint } from "@/components/members/FormFieldParts";
import { LEGEND } from "@/components/cells/cell-form-ui";
import { describedBy } from "@/lib/a11y";
import { addLessons, MAX_LESSONS, moveLesson, readLessonQuantity, removeLesson, type LessonDraft } from "@/lib/schools/lessons";
import { lessonsCountText, SCHOOLS_TEXTS } from "@/lib/schools/texts";

const TEXTS = SCHOOLS_TEXTS.schoolForm;
const ICON_BUTTON = "h-11 w-11 shrink-0";

interface LessonListEditorProps {
  /** O id do título da primeira aula: recebe o foco no erro do grupo. */
  firstId: string;
  lessons: readonly LessonDraft[];
  onChange: (lessons: LessonDraft[]) => void;
  error?: string;
  /** "Mudanças nas aulas valem só para as turmas criadas depois." (na edição). */
  isEditing: boolean;
}

/** As aulas da escola (T3): a numeração se refaz na hora, e mover é por botão, nunca só arrastando. */
export function LessonListEditor({ firstId, lessons, onChange, error, isEditing }: LessonListEditorProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const [manyOpen, setManyOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [quantityError, setQuantityError] = useState(false);
  const only = lessons.length <= 1;
  const full = lessons.length >= MAX_LESSONS;

  const newKey = () => crypto.randomUUID();
  /** Depois do render: o botão da nova posição, ou o outro sentido quando ela é a ponta. */
  const focusIn = (index: number, selectors: readonly string[]) =>
    requestAnimationFrame(() => {
      const row = listRef.current?.children[index];
      for (const selector of selectors) {
        const target = row?.querySelector<HTMLElement>(`${selector}:not(:disabled)`);
        if (target) {
          target.focus();
          return;
        }
      }
    });

  const move = (index: number, direction: -1 | 1) => {
    onChange(moveLesson(lessons, index, direction));
    focusIn(index + direction, direction === -1 ? ["[data-move='up']", "[data-move='down']"] : ["[data-move='down']", "[data-move='up']"]);
  };
  const remove = (index: number) => {
    onChange(removeLesson(lessons, index));
    focusIn(Math.min(index, lessons.length - 2), ["[data-remove]", "input"]);
  };
  const addOne = () => {
    onChange(addLessons(lessons, 1, newKey));
    focusIn(lessons.length, ["input"]);
  };
  const addMany = () => {
    const count = readLessonQuantity(quantity, lessons.length);
    if (count === null) {
      setQuantityError(true);
      return;
    }
    onChange(addLessons(lessons, count, newKey));
    setManyOpen(false);
  };

  return (
    <fieldset className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <legend className={LEGEND}>{TEXTS.lessons}</legend>
        <p role="status" className="text-sm text-muted-foreground">
          {lessonsCountText(lessons.length)}
        </p>
      </div>
      <div className="space-y-3">
        {isEditing && <FieldHint id={`${firstId}-hint`}>{TEXTS.lessonsOnlyNewClasses}</FieldHint>}
        <ol ref={listRef} className="divide-y rounded-md border">
          {lessons.map((lesson, index) => {
            const position = index + 1;
            return (
              <li key={lesson.key} className="flex flex-wrap items-center gap-2 p-2">
                <span className="w-7 shrink-0 text-right text-sm tabular-nums text-muted-foreground" aria-hidden="true">
                  {position}
                </span>
                <Input
                  id={index === 0 ? firstId : undefined}
                  aria-label={TEXTS.lessonTitle(position)}
                  placeholder={TEXTS.lessonPlaceholder}
                  value={lesson.title}
                  maxLength={200}
                  onChange={(event) =>
                    onChange(lessons.map((item, i) => (i === index ? { ...item, title: event.target.value } : item)))
                  }
                  className="h-11 min-w-0 flex-1 basis-40"
                  aria-describedby={index === 0 ? describedBy(error && `${firstId}-error`) : undefined}
                />
                <span className="ml-auto flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={ICON_BUTTON}
                    data-move="up"
                    disabled={index === 0}
                    aria-label={TEXTS.moveUp(position)}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={ICON_BUTTON}
                    data-move="down"
                    disabled={index === lessons.length - 1}
                    aria-label={TEXTS.moveDown(position)}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={ICON_BUTTON}
                    data-remove=""
                    disabled={only}
                    aria-label={TEXTS.removeLesson(position)}
                    onClick={() => remove(index)}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </Button>
                </span>
              </li>
            );
          })}
        </ol>
        {only && !error && <FieldHint id={`${firstId}-last`}>{TEXTS.lastLesson}</FieldHint>}
        {error && <FieldError id={`${firstId}-error`}>{error}</FieldError>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11 md:h-10" disabled={full} onClick={addOne}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {TEXTS.addLesson}
          </Button>
          <Popover
            open={manyOpen}
            onOpenChange={(open) => {
              setManyOpen(open);
              setQuantity("");
              setQuantityError(false);
            }}
          >
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" className="h-11 md:h-10" disabled={full}>
                {TEXTS.addMany}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 space-y-2">
              <Label htmlFor={`${firstId}-quantity`}>{TEXTS.addManyLabel}</Label>
              <Input
                id={`${firstId}-quantity`}
                inputMode="numeric"
                autoComplete="off"
                value={quantity}
                maxLength={3}
                className="h-11 md:h-10"
                onChange={(event) => {
                  setQuantity(event.target.value);
                  setQuantityError(false);
                }}
                // O Enter inclui as aulas; sem isto, ele enviaria o formulário da escola.
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  addMany();
                }}
                aria-invalid={quantityError || undefined}
                aria-describedby={quantityError ? `${firstId}-quantity-error` : undefined}
              />
              {quantityError && (
                <FieldError id={`${firstId}-quantity-error`}>{TEXTS.addManyInvalid(MAX_LESSONS - lessons.length)}</FieldError>
              )}
              <Button type="button" className="h-11 w-full md:h-10" onClick={addMany}>
                {TEXTS.addManyConfirm}
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </fieldset>
  );
}
