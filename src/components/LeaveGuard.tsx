import { useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { UNSAFE_NavigationContext as NavigationContext, useLocation } from "react-router-dom";
import { hasLeaveBlocker, historyIndex, requestLeave } from "@/lib/navigation/leave-guard";

/**
 * Faz as navegações passarem por quem pergunta antes de sair (`requestLeave`, ESC.02, T9). O
 * `useBlocker` do React Router só existe nos roteadores de dados, e o app usa o `BrowserRouter`: aqui
 * o navegador do roteador é embrulhado. Os links, o `navigate` e o voltar do aparelho perguntam; as
 * trocas com `replace` (abas, filtros e os redirecionamentos da sessão) seguem direto.
 */
export function LeaveGuard({ children }: { children: ReactNode }) {
  const context = useContext(NavigationContext);
  const location = useLocation();

  // A entrada em que a tela está: o voltar do aparelho muda o histórico antes de avisar.
  const currentIndex = useRef<number | null>(null);
  useEffect(() => {
    currentIndex.current = historyIndex(window.history.state);
  }, [location]);

  // No layout, e não depois: o `popstate` é entregue na ordem do registro, e os efeitos de layout dos
  // filhos rodam antes dos do `BrowserRouter`, que registra o dele ali.
  useLayoutEffect(() => {
    // Desfazendo ou refazendo um voltar: o próprio aviso não é uma nova saída.
    let restoring = false;
    let allowed = false;
    const onPopState = (event: PopStateEvent) => {
      if (restoring) {
        restoring = false;
        event.stopImmediatePropagation();
        return;
      }
      if (allowed) {
        allowed = false;
        return;
      }
      const target = historyIndex(event.state);
      if (!hasLeaveBlocker() || target === null || currentIndex.current === null) return;
      const delta = target - currentIndex.current;
      if (delta === 0) return;
      // O roteador não fica sabendo: a tela continua aberta enquanto a pessoa decide.
      event.stopImmediatePropagation();
      restoring = true;
      window.history.go(-delta);
      requestLeave(() => {
        allowed = true;
        window.history.go(delta);
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const guarded = useMemo(() => {
    const { navigator } = context;
    return {
      ...context,
      navigator: {
        createHref: navigator.createHref.bind(navigator),
        encodeLocation: navigator.encodeLocation?.bind(navigator),
        replace: navigator.replace.bind(navigator),
        push: (...args: Parameters<typeof navigator.push>) => requestLeave(() => navigator.push(...args)),
        go: (delta: number) => requestLeave(() => navigator.go(delta)),
      },
    };
  }, [context]);

  return <NavigationContext.Provider value={guarded}>{children}</NavigationContext.Provider>;
}
