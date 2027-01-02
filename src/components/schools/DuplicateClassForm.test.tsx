import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeRpcs, resetFakeSupabase, respondToRpc, respondToTable } from "@/test/fake-supabase";
import { CLASS_ID, classRow, schoolRow } from "@/test/schools-fixture";
import { DuplicateClassForm } from "./DuplicateClassForm";

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

beforeEach(() => resetFakeSupabase());

it("a conferência dos professores que falhou e é relida depois da recusa não apaga o que foi digitado", async () => {
  const failed = { error: { code: "500", message: "x" } };
  respondToRpc("person_options", failed, failed, { data: [{ member_id: "t2", name: "Rute Lima", can_select: true }] }, { ...failed, until: new Promise(() => {}) });
  respondToRpc("server_weeks", { data: [{ today: "2027-02-10", week_start: "2027-02-07" }] });
  respondToRpc("save_school_class", {
    error: { code: "22023", message: "Recusada pelo servidor.", hint: "app_error", details: JSON.stringify({ code: "class_rule" }) },
  });
  respondToTable("schools_view", { data: schoolRow() }, { data: schoolRow() });
  respondToTable("school_classes_view", { data: classRow({ start_date: "2027-03-01", end_date: "2027-06-01" }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DuplicateClassForm
        classId={CLASS_ID}
        onClose={() => {}}
        onCreated={() => {}}
      />
    </QueryClientProvider>,
  );
  const name = await screen.findByLabelText("Nome da turma *", {}, { timeout: 4000 });
  expect(screen.getByText("Cópia de 2027.1. Nada é gravado até você salvar.")).toBeInTheDocument();
  fireEvent.change(name, { target: { value: "Turma da noite" } });
  const teachers = screen.getByLabelText("Professores *");
  teachers.focus();
  fireEvent.keyDown(teachers, { key: "ArrowDown" });
  fireEvent.click(await screen.findByText("Rute Lima"));
  const reads = () => fakeRpcs().filter((call) => call.fn === "person_options").length;
  const before = reads();
  fireEvent.click(screen.getByRole("button", { name: "Criar turma" }));
  expect(await screen.findByText("Recusada pelo servidor.")).toBeInTheDocument();
  await waitFor(() => expect(reads()).toBeGreaterThan(before));
  expect(screen.getByLabelText("Nome da turma *")).toHaveValue("Turma da noite");
});
