import type { ReactNode } from "react";
import { LOGIN_TEXTS } from "@/lib/auth/session";
import logo from "@/assets/logo.png";

/** A moldura das páginas públicas (PAD-EE-G): a igreja no topo e uma coluna estreita, sem menu. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-4 py-2">
          <img src={logo} alt="" className="h-9 w-9 rounded-full object-cover" />
          <p className="text-sm text-muted-foreground">{LOGIN_TEXTS.churchName}</p>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-4">{children}</main>
    </div>
  );
}
