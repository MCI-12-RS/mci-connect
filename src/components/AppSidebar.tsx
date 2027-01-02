import { BookOpen, CalendarDays, GraduationCap, Home, Users, Shield, LogOut, Network, LayoutGrid, ClipboardList, Menu, Pencil, History, Eye, KeyRound, UserRoundSearch, type LucideIcon } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import logo from "@/assets/logo.png";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRef, useState } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import MemberForm from "@/components/MemberForm";
import { ChangeOwnPasswordDialog } from "@/components/auth/ChangeOwnPasswordDialog";
import { OWN_CHANGE_TEXTS } from "@/lib/auth/password-texts";
import { isNavItemActive } from "@/lib/navigation";
import { requestLeave } from "@/lib/navigation/leave-guard";
import { menuItems, ownDataMode, roleDisplayName, type MenuItemKey } from "@/lib/access/access";
import { ACCESS_TEXTS, MENU_TEXTS, OWN_DATA_TEXTS } from "@/lib/access/texts";
import { MEMBER_FORM_LAYOUT_TEXTS } from "@/lib/members/texts";

const MENU_ICONS: Record<MenuItemKey, LucideIcon> = {
  dashboard: Home,
  church_events: CalendarDays,
  members: Users,
  cells: LayoutGrid,
  reports: ClipboardList,
  ministries: Network,
  schools: GraduationCap,
  classes: BookOpen,
  consolidation: UserRoundSearch,
  roles: Shield,
  events: History,
};

/** Quantos `Skeleton` o menu mostra enquanto o acesso carrega (T1). */
const LOADING_ITEMS = 4;

const AppSidebar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut, member, access, permissionsLoaded, accessLoadFailed } = useAuth();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [ownDataOpen, setOwnDataOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  // Ao fechar "Alterar minha senha", o foco volta ao ☰ (celular) ou ao item (desktop) (T3).
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const passwordItemRef = useRef<HTMLButtonElement>(null);

  // Os itens seguem as permissões (RN-22, UX-08); a função e "Meus dados", o
  // próprio acesso (RN-23, UXD-13, UXD-14). Sem cadastro, nada do rodapé.
  const items = menuItems(access);
  const ownData = ownDataMode(access);
  const ownDataLabel = ownData === "view" ? MENU_TEXTS.viewOwnData : MENU_TEXTS.editOwnData;
  const OwnDataIcon = ownData === "view" ? Eye : Pencil;

  const handleNavigate = (path: string) => {
    navigate(path);
    setOpen(false);
  };

  // O conteúdo rola quando a altura não cabe (zoom de 200% ou celular na
  // horizontal), para o "Sair" do rodapé continuar alcançável.
  const sidebarContent = (
    <div className="flex flex-col h-full min-h-0 overflow-y-auto bg-sidebar text-sidebar-foreground" data-testid="menu-content">
      <div className="p-4 flex items-center gap-3">
        <img src={logo} alt="MCI" className="w-10 h-10 rounded-full" />
        <h2 className="text-sidebar-primary-foreground font-bold text-lg leading-tight">MCI Connect</h2>
      </div>

      <nav className="flex-1 px-3 space-y-1">
        {/* Falhou a primeira leitura: nenhum item, e o aviso fica na área principal (T12). */}
        {!permissionsLoaded && !accessLoadFailed ? (
          <div className="space-y-1" aria-busy="true" data-testid="menu-loading">
            <span className="sr-only">{ACCESS_TEXTS.loading}</span>
            {Array.from({ length: LOADING_ITEMS }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full bg-sidebar-accent/50" />
            ))}
          </div>
        ) : (
          items.map((item) => {
            // Também nas sub-rotas: /cell-reports/deleted acende "Relatórios" (UX-18 do E2.01).
            const isActive = isNavItemActive(location.pathname, item.path);
            const Icon = MENU_ICONS[item.key];
            return (
              <button
                key={item.path}
                onClick={() => handleNavigate(item.path)}
                aria-current={isActive ? "page" : undefined}
                className={`w-full flex items-center gap-3 min-h-11 md:min-h-10 px-3 py-2.5 rounded-md text-sm text-left transition-colors ${isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"
                  }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })
        )}
      </nav>

      <div className="p-3 border-t border-sidebar-border">
        {member && (
          <div className="px-3 py-2 mb-1 flex items-center gap-2">
            {/* Nome e função quebram linha, sem corte (UX-31); a função sem opacidade, pelo contraste (T1). */}
            <div className="min-w-0 flex-1 break-words">
              <p className="text-sm text-sidebar-foreground">{member.name}</p>
              {access?.member_id && (
                <p className="text-xs text-sidebar-foreground" data-testid="menu-role">
                  {roleDisplayName(access)}
                </p>
              )}
            </div>
            {ownData && (
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0 md:h-9 md:w-9 text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"
                onClick={() => { setOwnDataOpen(true); setOpen(false); }}
                title={ownDataLabel}
                aria-label={ownDataLabel}
              >
                <OwnDataIcon className="w-4 h-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        )}
        {/* Todo membro com cadastro troca a própria senha (E2.03, T4, RN-11), 8 px acima de "Sair". */}
        {member && (
          <button
            ref={passwordItemRef}
            type="button"
            onClick={() => { setPasswordOpen(true); setOpen(false); }}
            className="mb-2 w-full flex items-center gap-3 min-h-11 md:min-h-10 px-3 py-2.5 rounded-md text-sm text-left text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground transition-colors"
          >
            <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
            {OWN_CHANGE_TEXTS.action}
          </button>
        )}
        <button
          onClick={() => { requestLeave(() => void signOut()); setOpen(false); }}
          className="w-full flex items-center gap-3 min-h-11 md:min-h-10 px-3 py-2.5 rounded-md text-sm text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground transition-colors"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          {MENU_TEXTS.signOut}
        </button>
      </div>
    </div>
  );

  const ownDataDialog =
    member && ownData && ownDataOpen ? (
      <MemberForm
        member={member}
        readOnly={ownData === "view"}
        title={ownData === "view" ? OWN_DATA_TEXTS.title : MEMBER_FORM_LAYOUT_TEXTS.titles.own}
        onClose={() => setOwnDataOpen(false)}
      />
    ) : null;

  const passwordDialog = passwordOpen ? (
    <ChangeOwnPasswordDialog
      onClose={() => setPasswordOpen(false)}
      onCloseAutoFocus={(event) => {
        const target = isMobile ? menuButtonRef.current : passwordItemRef.current;
        if (!target) return;
        event.preventDefault();
        target.focus();
      }}
    />
  ) : null;

  if (isMobile) {
    return (
      <>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button ref={menuButtonRef} variant="ghost" size="icon" className="fixed top-3 left-3 z-50 md:hidden" aria-label={MENU_TEXTS.openMenu}>
              <Menu className="w-5 h-5" aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="p-0 w-64 bg-sidebar border-sidebar-border"
            // Ao abrir "Meus dados" pelo menu, o foco fica no diálogo, sem voltar ao gatilho do menu.
            onCloseAutoFocus={(event) => { if (ownDataOpen || passwordOpen) event.preventDefault(); }}
            // Só o nome acessível (o título abaixo); o menu não tem descrição.
            aria-describedby={undefined}
          >
            <SheetTitle className="sr-only">{MENU_TEXTS.menuTitle}</SheetTitle>
            {sidebarContent}
          </SheetContent>
        </Sheet>
        {ownDataDialog}
        {passwordDialog}
      </>
    );
  }

  return (
    <>
      <aside className="w-64 min-h-screen flex flex-col border-r border-sidebar-border hidden md:flex">
        {sidebarContent}
      </aside>
      {ownDataDialog}
      {passwordDialog}
    </>
  );
};

export default AppSidebar;
