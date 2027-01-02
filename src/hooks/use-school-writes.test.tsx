import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeQueries, fakeRpcs, resetFakeSupabase, respondToRpc, respondToTable, type FakeError } from "@/test/fake-supabase";
import { classRow, CLASS_ID, SCHOOL_ID, schoolRow } from "@/test/schools-fixture";
import { classFormFromRow, toSaveClassArgs } from "@/lib/schools/class-form";
import { schoolFormFromRow, toSaveSchoolArgs } from "@/lib/schools/school-form";
import { useDeleteClass, useEnrollMembers, useGrantCertification, useSaveClass, useSaveSchool } from "./use-school-writes";

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
const requestSessionCheck = vi.hoisted(() => vi.fn());
const requestGate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session-check", () => ({ requestSessionCheck, requestGate }));

const DROPPED: FakeError = { code: "", message: "TypeError: Failed to fetch" };
const refusal = (code: string, message: string, detail: Record<string, unknown> = {}): FakeError => ({
  code: "22023",
  message,
  hint: "app_error",
  details: JSON.stringify({ code, ...detail }),
});

function setup<T>(hook: () => T) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  const invalidated = () => invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
  return { result, invalidated };
}

const newSchool = (name = "Pré-Encontro") => toSaveSchoolArgs(null, { ...schoolFormFromRow(schoolRow(), () => "k"), name });
const newClass = () => toSaveClassArgs(null, classFormFromRow(classRow(), null));

beforeEach(() => {
  resetFakeSupabase();
  vi.clearAllMocks();
});

describe("gravações de Escolas e Turmas", () => {
  it("gravada, devolve o id e recarrega só as telas de escolas", async () => {
    respondToRpc("save_school", { data: SCHOOL_ID });
    const { result, invalidated } = setup(useSaveSchool);
    await act(async () => expect(await result.current.send(newSchool())).toEqual({ kind: "done", value: SCHOOL_ID }));
    expect(invalidated()).toEqual(["schools", "school_classes", "school_enrollments", "school_people", "member_certifications", "registration_config", "registration_summary", "registration"]);
  });

  it("gravar ou excluir uma turma relê também o acesso (o professor ganha ou perde o menu)", async () => {
    respondToRpc("save_school_class", { data: CLASS_ID });
    const { result, invalidated } = setup(useSaveClass);
    await act(async () => void (await result.current.send(newClass())));
    expect(invalidated()).toContain("access");
  });

  it("sem resposta, a nova tentativa acha a escola já criada e não cria outra", async () => {
    respondToRpc("save_school", { error: DROPPED });
    respondToTable("schools_view", { data: schoolRow() });
    const { result } = setup(useSaveSchool);
    await act(async () => expect(await result.current.send(newSchool())).toEqual({ kind: "connection" }));
    await act(async () => expect(await result.current.send(newSchool())).toEqual({ kind: "done", value: SCHOOL_ID }));
    expect(fakeRpcs().filter((call) => call.fn === "save_school")).toHaveLength(1);
    expect(fakeQueries()[0]?.calls).toContainEqual(["eq", "name", "Pré-Encontro"]);
  });

  it("corrigido o formulário depois da queda, a correção vai como edição da escola criada", async () => {
    respondToRpc("save_school", { error: DROPPED }, { data: SCHOOL_ID });
    respondToTable("schools_view", { data: schoolRow() });
    const { result } = setup(useSaveSchool);
    await act(async () => void (await result.current.send(newSchool())));
    await act(async () => void (await result.current.send(newSchool("Pré-Encontro 2"))));
    expect(fakeRpcs()[1]?.args).toMatchObject({ _id: SCHOOL_ID, _name: "Pré-Encontro 2" });
  });

  it("se nada foi criado, ou se o servidor recusou, a nova tentativa cria normalmente", async () => {
    respondToRpc("save_school", { error: DROPPED }, { error: refusal("school_name_taken", "Já existe.", { field: "name" }) }, { data: SCHOOL_ID });
    respondToTable("schools_view", { data: null });
    const { result } = setup(useSaveSchool);
    await act(async () => void (await result.current.send(newSchool())));
    await act(async () => expect(await result.current.send(newSchool())).toMatchObject({ kind: "refused", refusal: { field: "name" } }));
    await act(async () => expect(await result.current.send(newSchool())).toEqual({ kind: "done", value: SCHOOL_ID }));
    // Só a tentativa depois da queda procura; depois de uma recusa, não há o que procurar.
    expect(fakeQueries()).toHaveLength(1);
  });

  it("a recusa do lote traz as pessoas e a lista recarrega", async () => {
    const items = [{ id: "m1", name: "Leo Nunes", code: "already_in_class", message: "já é aluno." }];
    respondToRpc("enroll_members", { error: refusal("batch_refused", "Ninguém foi matriculado.", { items }) });
    const { result, invalidated } = setup(useEnrollMembers);
    await act(async () =>
      expect(await result.current.send({ classId: CLASS_ID, memberIds: ["m1"] })).toMatchObject({ kind: "refused", refusal: { items } }),
    );
    expect(invalidated()).toContain("school_enrollments");
  });

  it("sem permissão, relê a sessão e o acesso; o registro que sumiu também relê a sessão", async () => {
    respondToRpc("delete_school_class", { error: { code: "42501", message: "permission denied" } }, { error: refusal("class_not_found", "Sumiu.") });
    const { result, invalidated } = setup(useDeleteClass);
    await act(async () => expect(await result.current.send(CLASS_ID)).toEqual({ kind: "forbidden" }));
    expect(requestSessionCheck).toHaveBeenCalledTimes(1);
    expect(invalidated()).toContain("access");
    await act(async () => expect(await result.current.send(CLASS_ID)).toEqual({ kind: "gone", message: "Sumiu." }));
    expect(requestSessionCheck).toHaveBeenCalledTimes(2);
  });

  it("excluída a turma, a recarga fica com a página", async () => {
    respondToRpc("delete_school_class", { data: null });
    const { result, invalidated } = setup(useDeleteClass);
    await act(async () => void (await result.current.send(CLASS_ID)));
    expect(invalidated()).toEqual([]);
  });

  it("sem resposta, a nova tentativa acha a certificação já concedida; recusada, não procura", async () => {
    const request = { memberId: "m1", schoolId: SCHOOL_ID, completedOn: "2019-05-10", notes: null };
    respondToRpc("grant_certification", { error: DROPPED }, { error: refusal("already_certified", "Já tem.", { field: "school_id" }) });
    respondToTable("member_certifications_view", { data: { completed_on: "2019-05-10", notes: null, source: "manual" } });
    const { result } = setup(useGrantCertification);
    await act(async () => expect(await result.current.send(request)).toEqual({ kind: "connection" }));
    await act(async () => expect((await result.current.send(request)).kind).toBe("done"));
    expect(fakeRpcs()).toHaveLength(1);
    await act(async () => expect((await result.current.send(request)).kind).toBe("refused"));
    expect(fakeQueries()).toHaveLength(1);
  });
});
