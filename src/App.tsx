import { MutationCache, QueryCache, QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { LeaveGuard } from "@/components/LeaveGuard";
import ScrollToTopOnPush from "@/components/ScrollToTopOnPush";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ChangePasswordRoute, ProtectedRoute, PublicRoute } from "@/components/RouteGuards";
import { RouteAccess } from "@/components/NoAccess";
import { handleGateError, requestSessionCheckOnDenied } from "@/lib/auth/session-check";
import { CHANGE_PASSWORD_PATH } from "@/lib/auth/password-change-route";
import { isPermissionDenied, retryUnlessGate } from "@/lib/errors";
import { SCREEN_TITLES } from "@/lib/access/texts";
import { isAccessQueryKey, refreshAccess } from "@/hooks/use-access";
import Login from "./pages/Login";
import ChangePassword from "./pages/ChangePassword";
import Dashboard from "./pages/Dashboard";
import Members from "./pages/Members";
import MembersDeleted from "./pages/MembersDeleted";
import Roles from "./pages/Roles";
import Ministries from "./pages/Ministries";
import Cells from "./pages/Cells";
import CellsDeleted from "./pages/CellsDeleted";
import CellDetail from "./pages/CellDetail";
import CellReports from "./pages/CellReports";
import CellReportsDeleted from "./pages/CellReportsDeleted";
import Events from "./pages/Events";
import ChurchEvents from "./pages/ChurchEvents";
import ChurchEventDetail from "./pages/ChurchEventDetail";
import Schools from "./pages/Schools";
import SchoolDetail from "./pages/SchoolDetail";
import Classes from "./pages/Classes";
import Consolidation from "./pages/Consolidation";
import ClassDetail from "./pages/ClassDetail";
import MyRegistrations from "./pages/MyRegistrations";
import Register from "./pages/Register";
import NotFound from "./pages/NotFound";

// Toda recusa 42501 de leitura ou gravação pede:
//   - a releitura do próprio cadastro: a de um membro excluído encerra a sessão (E2.01, RN-14 e DT-20);
//   - a releitura do acesso, que pode ter mudado (E2.02, RN-08 e P13). A recusa
//     da própria leitura do acesso não pede outra, para não repetir sem fim.
// Antes de tudo, o portão da senha (E2.03, AQ-3): a marca leva à troca e a
// sessão apagada ao login, sem as releituras, que cairiam no portão de novo.
function onDenied(error: unknown, queryKey?: QueryKey) {
  if (handleGateError(error)) return;
  requestSessionCheckOnDenied(error);
  if (isPermissionDenied(error) && !isAccessQueryKey(queryKey)) void refreshAccess(queryClient);
}

const queryClient: QueryClient = new QueryClient({
  defaultOptions: { queries: { retry: retryUnlessGate } },
  queryCache: new QueryCache({ onError: (error, query) => onDenied(error, query.queryKey) }),
  mutationCache: new MutationCache({ onError: (error) => onDenied(error) }),
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <LeaveGuard>
          <ScrollToTopOnPush />
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
              <Route path={CHANGE_PASSWORD_PATH} element={<ChangePasswordRoute><ChangePassword /></ChangePasswordRoute>} />
              <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
              <Route path="/members" element={<ProtectedRoute><RouteAccess path="/members" title={SCREEN_TITLES.members}><Members /></RouteAccess></ProtectedRoute>} />
              <Route path="/members/deleted" element={<ProtectedRoute><MembersDeleted /></ProtectedRoute>} />
              <Route path="/roles" element={<ProtectedRoute><RouteAccess path="/roles" title={SCREEN_TITLES.roles}><Roles /></RouteAccess></ProtectedRoute>} />
              <Route path="/ministries" element={<ProtectedRoute><RouteAccess path="/ministries" title={SCREEN_TITLES.ministries}><Ministries /></RouteAccess></ProtectedRoute>} />
              <Route path="/cells" element={<ProtectedRoute><RouteAccess path="/cells" title={SCREEN_TITLES.cells}><Cells /></RouteAccess></ProtectedRoute>} />
              <Route path="/cells/deleted" element={<ProtectedRoute><CellsDeleted /></ProtectedRoute>} />
              {/* Depois da rota fixa de excluídas (E2.10, AQ-7): quem abre é decidido pela visibilidade da célula. */}
              <Route path="/cells/:id" element={<ProtectedRoute><CellDetail /></ProtectedRoute>} />
              <Route path="/cell-reports" element={<ProtectedRoute><RouteAccess path="/cell-reports" title={SCREEN_TITLES.cellReports}><CellReports /></RouteAccess></ProtectedRoute>} />
              <Route path="/cell-reports/deleted" element={<ProtectedRoute><CellReportsDeleted /></ProtectedRoute>} />
              <Route path="/events" element={<ProtectedRoute><RouteAccess path="/events" title={SCREEN_TITLES.events}><Events /></RouteAccess></ProtectedRoute>} />
              {/* Eventos da igreja (INS.03); `/events` é a Auditoria. */}
              <Route path="/church-events" element={<ProtectedRoute><RouteAccess path="/church-events" title={SCREEN_TITLES.churchEvents}><ChurchEvents /></RouteAccess></ProtectedRoute>} />
              <Route path="/church-events/:id" element={<ProtectedRoute><RouteAccess path="/church-events" title={SCREEN_TITLES.churchEvents}><ChurchEventDetail /></RouteAccess></ProtectedRoute>} />
              <Route path="/schools" element={<ProtectedRoute><RouteAccess path="/schools" title={SCREEN_TITLES.schools}><Schools /></RouteAccess></ProtectedRoute>} />
              <Route path="/schools/:id" element={<ProtectedRoute><RouteAccess path="/schools" title={SCREEN_TITLES.schools}><SchoolDetail /></RouteAccess></ProtectedRoute>} />
              <Route path="/classes" element={<ProtectedRoute><RouteAccess path="/classes" title={SCREEN_TITLES.classes}><Classes /></RouteAccess></ProtectedRoute>} />
              <Route path="/consolidation" element={<ProtectedRoute><RouteAccess path="/consolidation" title={SCREEN_TITLES.consolidation}><Consolidation /></RouteAccess></ProtectedRoute>} />
              {/* O aluno também abre a turma (ESC.02, T10): quem entra é decidido pela visibilidade da turma na view. */}
              <Route path="/classes/:id" element={<ProtectedRoute><ClassDetail /></ProtectedRoute>} />
              <Route path="/my-registrations" element={<ProtectedRoute><MyRegistrations /></ProtectedRoute>} />
              {/* Públicas (INS.03, INS-24): com ou sem sessão, sem menu. */}
              <Route path="/register/class/:id" element={<Register key="class" kind="class" />} />
              <Route path="/register/event/:id" element={<Register key="event" kind="event" />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </AuthProvider>
        </LeaveGuard>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
