import { createRef } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fakeRpcs, resetFakeSupabase, respondToRpc, type FakeResponse } from "@/test/fake-supabase";
import { EMPTY_CELL_REPORT_FILTERS, type CellReportFilters } from "@/lib/cell-reports/filters";
import { EXPORT_TEXTS } from "@/lib/cell-reports/export-texts";
import { CellReportsExport } from "./CellReportsExport";

// E2.13 (E2.16, dívida de testes): "Exportar para Excel" na linha do total de Relatórios, com a rede
// simulada. Critérios UX-01, UX-03, UX-04, UX-05, UX-07, UX-08, UX-10, UX-11, UX-12, UX-13 e UX-17.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});
const access = vi.hoisted(() => ({ refresh: vi.fn(() => Promise.resolve()) }));
vi.mock("@/hooks/use-access", () => ({ refreshAccess: access.refresh }));
vi.mock("@/lib/auth/session-check", () => ({ requestSessionCheckOnDenied: vi.fn() }));
// A planilha em si é coberta pelo xlsx.test.ts: aqui, só o arquivo entregue.
vi.mock("@/lib/xlsx/write", () => ({ writeXlsx: vi.fn(async () => new Blob(["xlsx"])) }));

const WEEKS: FakeResponse = {
  data: [
    {
      today: "2026-11-24",
      this_week_start: "2026-11-22",
      this_week_end: "2026-11-28",
      last_week_start: "2026-11-15",
      last_week_end: "2026-11-21",
      week_before_last_start: "2026-11-08",
      week_before_last_end: "2026-11-14",
    },
  ],
};
const ROW = ["2026-11-15", 101, "name", "Pedro Alves", "André Souza", "Rua das Flores", "100", "Centro", "held",
  "2026-11-18", "20:00", 50.5, 3, 2, null, "Boa noite", false];
const OK: FakeResponse = {
  data: {
    result: "ok",
    weeks: { start: "2026-11-15", end: "2026-11-21", count: 1 },
    filters: [],
    generated_by: "Rita Teste",
    generated_at: "2026-11-24T21:00",
    row_count: 1,
    rows: [ROW],
  },
};
const LAST_WEEK: CellReportFilters = { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-11-15", to: "2026-11-21" };

const clicks: string[] = [];
let client: QueryClient;

function renderExport(props: { canExport?: boolean; filters?: CellReportFilters; search?: string; filterTexts?: string[] } = {}) {
  const headingRef = createRef<HTMLHeadingElement>();
  return render(
    <QueryClientProvider client={client}>
      <h1 ref={headingRef} tabIndex={-1}>
        Relatórios
      </h1>
      <CellReportsExport
        canExport={props.canExport ?? true}
        filters={props.filters ?? LAST_WEEK}
        search={props.search ?? ""}
        filterTexts={props.filterTexts ?? []}
        headingRef={headingRef}
      >
        <p>3 relatórios</p>
      </CellReportsExport>
    </QueryClientProvider>,
  );
}

const exportButton = () => screen.getByRole("button", { name: EXPORT_TEXTS.action });
const exportCalls = () => fakeRpcs().filter((rpc) => rpc.fn === "cell_reports_export");
const pageStatus = () => screen.getAllByRole("status").find((node) => !node.closest("[role='alertdialog']"))!;

async function openDialog() {
  fireEvent.click(exportButton());
  return screen.findByRole("alertdialog");
}

beforeEach(() => {
  resetFakeSupabase();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clicks.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push(this.download);
  });
  URL.createObjectURL = vi.fn(() => "blob:planilha");
  URL.revokeObjectURL = vi.fn();
  respondToRpc("server_weeks", WEEKS, WEEKS, WEEKS);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("E2.13 UX-01, UX-17: quem vê a ação e os textos", () => {
  it("sem a permissão, nem o botão nem a região do resultado estão no DOM", () => {
    renderExport({ canExport: false });
    expect(screen.queryByRole("button", { name: EXPORT_TEXTS.action })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("3 relatórios")).toBeInTheDocument();
  });

  it("o nome acessível é o texto visível e a descrição é a do Negócio; a região existe antes da mensagem", () => {
    renderExport();
    expect(exportButton()).toHaveAccessibleDescription(EXPORT_TEXTS.actionDescription);
    expect(pageStatus()).toBeEmptyDOMElement();
  });
});

describe("E2.13 UX-04: recusas antes de gerar, sem diálogo e sem pedido", () => {
  it.each([
    ["sem período", { ...EMPTY_CELL_REPORT_FILTERS }, EXPORT_TEXTS.refusals.export_period_required],
    ["só com De", { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-11-15" }, EXPORT_TEXTS.refusals.export_period_required],
    ["só com Até", { ...EMPTY_CELL_REPORT_FILTERS, to: "2026-11-21" }, EXPORT_TEXTS.refusals.export_period_required],
    ["mais de 13 semanas", { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-08-29", to: "2026-11-28" }, EXPORT_TEXTS.refusals.export_period_too_long],
    ["período que não começou", { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-11-29", to: "2026-12-05" }, EXPORT_TEXTS.refusals.export_period_not_started],
  ])("%s", async (_name, filters, message) => {
    renderExport({ filters });
    exportButton().focus();
    fireEvent.click(exportButton());
    expect(await within(pageStatus()).findByText(message)).toBeInTheDocument();
    expect(exportButton()).toHaveAccessibleDescription(`${EXPORT_TEXTS.actionDescription} ${message}`);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(exportCalls()).toHaveLength(0);
    expect(document.activeElement).toBe(exportButton());
  });

  it("com 30/08/2026 a 28/11/2026 (13 semanas), o aviso abre", async () => {
    renderExport({ filters: { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-08-30", to: "2026-11-28" } });
    const dialog = await openDialog();
    expect(within(dialog).getByText(/A planilha terá 13 semanas, de 30\/08\/2026 a 28\/11\/2026/)).toBeInTheDocument();
  });
});

describe("E2.13 UX-05: o conteúdo do aviso", () => {
  it("De 20/11 e Até 24/11: 2 semanas inteiras, a nota e Nenhum; Cancelar fecha sem pedido", async () => {
    renderExport({ filters: { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-11-20", to: "2026-11-24" } });
    const dialog = await openDialog();
    expect(within(dialog).getByRole("heading", { name: EXPORT_TEXTS.dialog.title })).toBeInTheDocument();
    expect(within(dialog).getByText("A planilha terá 2 semanas, de 15/11/2026 a 28/11/2026, com os filtros aplicados.")).toBeInTheDocument();
    expect(within(dialog).getByText(EXPORT_TEXTS.dialog.partialWeeks)).toBeInTheDocument();
    expect(within(dialog).queryByText(EXPORT_TEXTS.dialog.futureWeeks)).toBeNull();
    expect(within(dialog).getByText(EXPORT_TEXTS.dialog.none)).toBeInTheDocument();
    expect(within(dialog).getByText(EXPORT_TEXTS.dialog.dataWarning)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(exportCalls()).toHaveLength(0);
  });

  it("22/11 a 12/12: 1 semana e a nota das semanas que não começaram", async () => {
    renderExport({ filters: { ...EMPTY_CELL_REPORT_FILTERS, from: "2026-11-22", to: "2026-12-12" } });
    const dialog = await openDialog();
    expect(within(dialog).getByText("A planilha terá 1 semana, de 22/11/2026 a 28/11/2026, com os filtros aplicados.")).toBeInTheDocument();
    expect(within(dialog).getByText(EXPORT_TEXTS.dialog.futureWeeks)).toBeInTheDocument();
  });

  it("Semana passada, sem nota; os outros filtros na ordem recebida", async () => {
    renderExport({ filterTexts: ["Líder: André Souza", "Busca: “fé”"] });
    const dialog = await openDialog();
    expect(within(dialog).queryByText(EXPORT_TEXTS.dialog.partialWeeks)).toBeNull();
    expect(within(dialog).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Líder: André Souza", "Busca: “fé”"]);
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(exportCalls()).toHaveLength(0);
  });
});

describe("E2.13 UX-07, UX-08: gerando e sucesso", () => {
  it("um pedido só, o botão ocupado, Esc e Cancelar sem efeito; depois o arquivo e o resultado", async () => {
    let release: () => void = () => {};
    respondToRpc("cell_reports_export", { ...OK, until: new Promise<void>((resolve) => (release = resolve)) });
    renderExport({ search: " Fé ", filters: LAST_WEEK });
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    const busy = await within(dialog).findByRole("button", { name: EXPORT_TEXTS.dialog.generating });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(busy);
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.cancel }));
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(exportCalls()).toHaveLength(1);
    // Os filtros aplicados e o texto digitado (aparado) vão no pedido.
    const args = exportCalls()[0].args as Record<string, unknown>;
    expect(args).toMatchObject({ _date_from: "2026-11-15", _date_to: "2026-11-21", _search: ["%fe%"], _search_label: "Fé" });

    await act(async () => release());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(clicks).toEqual(["Relatorios_2026-11-15_a_2026-11-21.xlsx"]);
    const status = pageStatus();
    expect(within(status).getByText(EXPORT_TEXTS.result.success)).toBeInTheDocument();
    expect(within(status).getByText("Relatorios_2026-11-15_a_2026-11-21.xlsx · 1 linha")).toBeInTheDocument();
    expect(within(status).getByText(EXPORT_TEXTS.result.hint)).toBeInTheDocument();
    const again = within(status).getByRole("link", { name: EXPORT_TEXTS.result.downloadAgainLabel("Relatorios_2026-11-15_a_2026-11-21.xlsx") });
    expect(again).toHaveAttribute("download", "Relatorios_2026-11-15_a_2026-11-21.xlsx");
    expect(again).toHaveAttribute("href", "blob:planilha");
  });

  it("aos 3 s sem resposta, aparece o aviso de que ainda está gerando", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let release: () => void = () => {};
    respondToRpc("cell_reports_export", { ...OK, until: new Promise<void>((resolve) => (release = resolve)) });
    renderExport();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    await within(dialog).findByRole("button", { name: EXPORT_TEXTS.dialog.generating });
    expect(within(dialog).queryByText(EXPORT_TEXTS.dialog.stillGenerating)).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(3_100);
    });
    expect(within(dialog).getByText(EXPORT_TEXTS.dialog.stillGenerating)).toBeInTheDocument();
    await act(async () => release());
  });

  it("mudar a busca aplicada tira o resultado", async () => {
    respondToRpc("cell_reports_export", OK);
    const view = renderExport();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    expect(await screen.findByText(EXPORT_TEXTS.result.success)).toBeInTheDocument();
    const headingRef = createRef<HTMLHeadingElement>();
    view.rerender(
      <QueryClientProvider client={client}>
        <CellReportsExport canExport filters={LAST_WEEK} search="outra" filterTexts={[]} headingRef={headingRef}>
          <p>3 relatórios</p>
        </CellReportsExport>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.queryByText(EXPORT_TEXTS.result.success)).toBeNull());
  });
});

describe("E2.13 UX-10 a UX-13: sem linhas, falha, recusa e a data do servidor", () => {
  it("sem linhas: o diálogo fecha, a mensagem fica na região e nada é baixado", async () => {
    respondToRpc("cell_reports_export", { data: { result: "empty", weeks: { start: "2026-11-15", end: "2026-11-21", count: 1 } } });
    renderExport();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(within(pageStatus()).getByText(EXPORT_TEXTS.result.empty)).toBeInTheDocument();
    expect(clicks).toEqual([]);
  });

  it("falha do servidor: o aviso fica, sem texto técnico, e Tentar de novo faz outro pedido", async () => {
    respondToRpc("cell_reports_export", { error: { code: "XX000", message: "boom interno" } }, OK);
    renderExport();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(EXPORT_TEXTS.failed);
    expect(dialog).not.toHaveTextContent("boom");
    const retry = within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.tryAgain });
    await waitFor(() => expect(document.activeElement).toBe(retry));
    fireEvent.click(retry);
    expect(await screen.findByText(EXPORT_TEXTS.result.success)).toBeInTheDocument();
    expect(exportCalls()).toHaveLength(2);
  });

  it("recusa de permissão: a mensagem e só Fechar; o acesso é relido", async () => {
    respondToRpc("cell_reports_export", { error: { code: "42501", message: "Você não tem permissão para esta ação." } });
    renderExport();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(EXPORT_TEXTS.forbidden);
    expect(within(dialog).getAllByRole("button").map((b) => b.textContent)).toEqual([EXPORT_TEXTS.dialog.close]);
    expect(access.refresh).toHaveBeenCalled();
    expect(clicks).toEqual([]);
  });

  it("recusa de período do servidor: a mensagem da regra no aviso", async () => {
    respondToRpc("cell_reports_export", {
      error: { code: "22023", message: "x", hint: "app_error", details: JSON.stringify({ code: "export_period_not_started" }) },
    });
    renderExport();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(EXPORT_TEXTS.refusals.export_period_not_started);
  });

  it("sem a data do servidor: a falha na região, sem aviso e sem pedido de exportação", async () => {
    resetFakeSupabase();
    const failure: FakeResponse = { error: { code: "XX000", message: "x" } };
    respondToRpc("server_weeks", failure, failure, failure, failure);
    renderExport();
    fireEvent.click(exportButton());
    // A leitura da data tem uma nova tentativa (use-server-weeks): a falha chega depois dela.
    expect(await within(pageStatus()).findByText(EXPORT_TEXTS.failed, undefined, { timeout: 5_000 })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(exportCalls()).toHaveLength(0);
  });

  it("os textos proibidos não aparecem (UX-17)", async () => {
    respondToRpc("cell_reports_export", OK);
    renderExport();
    const dialog = await openDialog();
    for (const word of ["Download", "CSV", "Baixar relatórios", "Relatório não entregue", "Sucesso!", "timeout"]) {
      expect(dialog).not.toHaveTextContent(word);
    }
    fireEvent.click(within(dialog).getByRole("button", { name: EXPORT_TEXTS.dialog.confirm }));
    await screen.findByText(EXPORT_TEXTS.result.success);
    for (const word of ["Download", "CSV", "Entregue", "Sucesso!", "OK", "cell_reports_export"]) {
      expect(document.body).not.toHaveTextContent(new RegExp(`\\b${word}\\b`));
    }
  });
});
