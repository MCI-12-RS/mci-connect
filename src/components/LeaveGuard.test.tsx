import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Link, Route, Routes, useNavigate } from "react-router-dom";
import { setLeaveBlocker } from "@/lib/navigation/leave-guard";
import { LeaveGuard } from "./LeaveGuard";

// A saída de uma tela com alterações (T9): links, `navigate` e o voltar do aparelho perguntam antes.

const Screen = () => {
  const navigate = useNavigate();
  return (
    <>
      <h1>Chamada</h1>
      <Link to="/outra">Ir</Link>
      <button onClick={() => navigate("?aula=2", { replace: true })}>Trocar</button>
    </>
  );
};

function renderApp() {
  window.history.replaceState(null, "", "/inicio");
  render(
    <BrowserRouter>
      <LeaveGuard>
        <Routes>
          <Route path="/inicio" element={<Link to="/chamada">Abrir</Link>} />
          <Route path="/chamada" element={<Screen />} />
          <Route path="/outra" element={<h1>Outra</h1>} />
        </Routes>
      </LeaveGuard>
    </BrowserRouter>,
  );
  fireEvent.click(screen.getByText("Abrir"));
}

let remove = () => {};
afterEach(() => remove());

describe("LeaveGuard", () => {
  it("sem alterações, navega direto", () => {
    renderApp();
    fireEvent.click(screen.getByText("Ir"));
    expect(screen.getByRole("heading", { name: "Outra" })).toBeInTheDocument();
  });

  it("com alterações, o link espera a resposta, e a troca na mesma tela segue", () => {
    renderApp();
    const ask = vi.fn();
    remove = setLeaveBlocker(ask);
    fireEvent.click(screen.getByText("Trocar"));
    expect(window.location.search).toBe("?aula=2");
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Ir"));
    expect(screen.getByRole("heading", { name: "Chamada" })).toBeInTheDocument();
    act(() => ask.mock.calls[0][0]());
    expect(screen.getByRole("heading", { name: "Outra" })).toBeInTheDocument();
  });

  it("o voltar do aparelho fica na tela até a resposta e então volta", async () => {
    renderApp();
    const ask = vi.fn();
    remove = setLeaveBlocker(ask);
    act(() => window.history.back());
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(window.location.pathname).toBe("/chamada"));
    expect(screen.getByRole("heading", { name: "Chamada" })).toBeInTheDocument();
    act(() => {
      remove();
      ask.mock.calls[0][0]();
    });
    expect(await screen.findByText("Abrir")).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
