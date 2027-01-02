import { useInfiniteQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toSearchPatterns } from "@/lib/search";
import { OPTIONS_PAGE_SIZE, toOptionsPage, type OptionsPage } from "@/lib/selectors";
import type { PersonOptionRow } from "@/lib/schools/person-options";

interface PersonOptionsParams {
  purpose: "student" | "teacher" | "certification" | "registration";
  search: string;
  /** A turma: marca quem já é aluno ou professor dela. Nula na turma nova. */
  classId?: string | null;
  /** O evento da inscrição (INS-28). */
  eventId?: string | null;
  /** A escola da certificação: marca quem já a concluiu. */
  schoolId?: string | null;
  enabled: boolean;
}

/**
 * As pessoas da igreja que se pode escolher como professor ou aluno (P5) ou para receber uma
 * certificação (T13, também as inativas), 20 por vez, com a busca no servidor e o que impede cada uma. Só o
 * gestor chama (`person_options`, ESC-29); em "Inscrever pessoa" (T17), também o professor da turma.
 */
export function usePersonOptions({ purpose, search, classId = null, eventId = null, schoolId = null, enabled }: PersonOptionsParams) {
  return useInfiniteQuery({
    queryKey: ["school_people", purpose, classId, eventId, schoolId, search],
    enabled,
    initialPageParam: 0,
    getNextPageParam: (lastPage: OptionsPage<PersonOptionRow>) => lastPage.nextOffset,
    queryFn: async ({ pageParam }): Promise<OptionsPage<PersonOptionRow>> => {
      const { data, error } = await supabase.rpc("person_options", {
        _purpose: purpose,
        _patterns: toSearchPatterns(search),
        ...(classId ? { _class_id: classId } : {}),
        ...(eventId ? { _event_id: eventId } : {}),
        ...(schoolId ? { _school_id: schoolId } : {}),
        _limit: OPTIONS_PAGE_SIZE + 1,
        _offset: pageParam,
      });
      if (error) throw error;
      return toOptionsPage(data ?? [], pageParam);
    },
  });
}

/** Quantas pessoas a conferência lê por nome: os homônimos cabem numa página. */
const NAMESAKES_LIMIT = 51;

/**
 * Quais destas pessoas ainda podem ser professoras (GER-04): membros ativos e não excluídos. A
 * `person_options` só busca por nome, então a conferência é pelo nome de cada uma, em paralelo.
 */
export async function findActiveTeachers(people: readonly { id: string; name: string }[]): Promise<Set<string>> {
  const found = await Promise.all(
    people.map(async ({ id, name }) => {
      const { data, error } = await supabase.rpc("person_options", {
        _purpose: "teacher",
        _patterns: toSearchPatterns(name),
        _limit: NAMESAKES_LIMIT,
      });
      if (error) throw error;
      return data?.some((person) => person.member_id === id) ? id : null;
    }),
  );
  return new Set(found.flatMap((id) => (id ? [id] : [])));
}
