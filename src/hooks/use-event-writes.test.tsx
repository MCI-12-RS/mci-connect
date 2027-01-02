import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRpcs, resetFakeSupabase, respondToRpc } from "@/test/fake-supabase";
import { createQueryWrapper } from "@/test/query-wrapper";
import { emptyEventForm, toSaveEventArgs } from "@/lib/events/event-form";
import { useSaveEvent } from "./use-event-writes";

// O envio sem resposta e a nova tentativa: o evento criado é achado, e um igual que já existia, nunca.

vi.mock("@/integrations/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { supabase: fakeSupabase };
});

const args = toSaveEventArgs(
  null,
  { ...emptyEventForm(), title: "Retiro", description: "No campo.", startDate: "2027-03-10", startTime: "19:00" },
  false,
);
const row = (id: string) => ({
  id, title: "Retiro", starts_at: "2027-03-10T22:00:00Z", ends_at: null, location: null, image_path: null, is_cancelled: false, blocked_code: null,
});
const NO_ANSWER = { error: { code: "", message: "TypeError: Failed to fetch" } };
const saves = () => fakeRpcs().filter((call) => call.fn === "save_church_event").map((call) => call.args as { _id: string | null });

beforeEach(() => resetFakeSupabase());

describe("criar evento sem resposta (GER-04)", () => {
  const render = () => renderHook(() => useSaveEvent(), { wrapper: createQueryWrapper() });
  const send = async (hook: ReturnType<typeof render>["result"], value = args) => {
    let result: unknown;
    await act(async () => {
      result = await hook.current.send(value);
    });
    return result;
  };

  it("o original igual, que já existia, não é tomado pela cópia nem gravado por cima", async () => {
    respondToRpc("church_events_list", { data: [row("original")] }, { data: [row("original")] }, { data: [row("original")] });
    respondToRpc("save_church_event", NO_ANSWER, { data: "copia" });
    const { result } = render();
    await send(result);
    expect(await send(result, { ...args, _description: "Outra." })).toMatchObject({ kind: "done" });
    expect(saves().map((call) => call._id)).toEqual([null, null]);
  });

  it("o que foi criado é achado, e a correção feita depois vai como edição dele", async () => {
    respondToRpc("church_events_list", { data: [row("original")] }, { data: [row("original"), row("novo")] });
    respondToRpc("save_church_event", NO_ANSWER, { data: "novo" });
    const { result } = render();
    await send(result);
    await send(result, { ...args, _description: "Outra." });
    expect(saves().map((call) => call._id)).toEqual([null, "novo"]);
  });

  it("se a conferência de antes falhou, nada saiu: a nova tentativa cria", async () => {
    respondToRpc("church_events_list", NO_ANSWER, { data: [row("original")] });
    respondToRpc("save_church_event", { data: "copia" });
    const { result } = render();
    await send(result);
    expect(saves()).toHaveLength(0);
    await send(result);
    expect(saves().map((call) => call._id)).toEqual([null]);
  });
});
