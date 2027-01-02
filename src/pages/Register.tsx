import { useCallback } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MemberFlow } from "@/components/registration/MemberFlow";
import { MessageStep } from "@/components/registration/MessageStep";
import { PublicFlow } from "@/components/registration/PublicFlow";
import { PublicShell } from "@/components/registration/PublicShell";
import { TargetPage } from "@/components/registration/TargetPage";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useRegistrationPage } from "@/hooks/use-registration-page";
import { isUuid } from "@/lib/ids";
import {
  cameFromFlow,
  FLOW_STATE,
  previousStep,
  readRegistrationLocation,
  registrationPath,
  type RegistrationAudience,
  type RegistrationStep,
} from "@/lib/registration/paths";
import { REGISTRATION_TEXTS as TEXTS } from "@/lib/registration/texts";
import type { RegistrationKind } from "@/lib/registration/types";

const MEMBER_STEPS: readonly RegistrationStep[] = ["who", "data", "review", "done"];

const PageLoading = () => (
  <div className="space-y-4" aria-busy="true" data-testid="registration-loading">
    <Skeleton className="aspect-video w-full" />
    <Skeleton className="h-8 w-3/4" />
    <Skeleton className="h-48 w-full" />
  </div>
);

/**
 * A página pública da turma ou do evento e a inscrição (T2P e T14): sem menu e sem exigir sessão. Com
 * sessão, a inscrição é pela conta; "Consultar inscrição" é sempre por CPF e data.
 */
const Register = ({ kind }: { kind: RegistrationKind }) => {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { session, loading, passwordStatusLoaded, mustChangePassword, permissionsLoaded, accessLoadFailed, retryAccess } = useAuth();
  // Com a marca da troca de senha, a conta ainda não vale: a página é a de quem não entrou (E2.03, RN-09).
  const signedIn = !!session && passwordStatusLoaded && !mustChangePassword;
  const sessionReady = !loading && (!session || (passwordStatusLoaded && (mustChangePassword || permissionsLoaded)));
  const accessFailed = signedIn && accessLoadFailed;

  const target = isUuid(id) ? { kind, id } : null;
  const { data: page, isPending, isError, refetch } = useRegistrationPage(target, { withSession: signedIn, enabled: sessionReady });

  const { step: requested, who: requestedWho } = readRegistrationLocation(params);
  const who: RegistrationAudience = requestedWho ?? "me";
  // Os passos sem login não existem para quem entrou, e os da conta, para quem não entrou.
  const step: RegistrationStep | null =
    requested === null || requested === "check" || requested === "review" || requested === "done"
      ? requested
      : signedIn === MEMBER_STEPS.includes(requested)
        ? requested
        : signedIn
          ? "who"
          : "identify";

  const goTo = useCallback(
    (next: RegistrationStep | null, options: { replace?: boolean; who?: RegistrationAudience } = {}) => {
      const audience = next !== null && MEMBER_STEPS.includes(next) && signedIn ? (options.who ?? who) : null;
      navigate(registrationPath(kind, id, { step: next, who: audience }), {
        replace: options.replace ?? false,
        // Trocar a entrada não muda de onde se veio.
        state: options.replace ? location.state : FLOW_STATE,
      });
    },
    [navigate, kind, id, who, signedIn, location.state],
  );
  const goBack = () => {
    if (cameFromFlow(location.state)) navigate(-1);
    else goTo(step ? previousStep(step, signedIn) : null, { replace: true });
  };

  const content = () => {
    if (!target || (sessionReady && page === null)) {
      return <MessageStep title={TEXTS.page.notFound} message={TEXTS.page.notFoundHint} />;
    }
    if ((isError && !page) || accessFailed) {
      return (
        <MessageStep title={TEXTS.failure.load} message={TEXTS.failure.loadHint}>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() => {
              if (accessFailed) retryAccess();
              else void refetch();
            }}
          >
            {TEXTS.tryAgain}
          </Button>
        </MessageStep>
      );
    }
    if (!sessionReady || isPending || !page) return <PageLoading />;
    if (!step) return <TargetPage page={page} signedIn={signedIn} />;
    if (signedIn && step !== "check") return <MemberFlow key={page.id} page={page} step={step} who={who} goTo={goTo} onBack={goBack} />;
    return <PublicFlow key={page.id} page={page} step={step} goTo={goTo} onBack={goBack} signedIn={signedIn} onRegistered={() => void refetch()} />;
  };

  return <PublicShell>{content()}</PublicShell>;
};

export default Register;
