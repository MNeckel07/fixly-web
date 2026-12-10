"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, Plus, Clock, User, Inbox, Wrench, Wallet, LifeBuoy, Images, ChevronLeft, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { UnreadNavBadge } from "@/components/chat/UnreadNavBadge";
import { NotificationBell } from "@/components/shell/NotificationBell";

const ICONS: Record<string, LucideIcon> = {
  home: Home,
  plus: Plus,
  clock: Clock,
  user: User,
  inbox: Inbox,
  wrench: Wrench,
  wallet: Wallet,
  support: LifeBuoy,
  profiler: Images,
};

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  short?: string;
  /** Mostra o contador de mensagens não lidas deste tipo de conversa. */
  badge?: "servico" | "ticket";
  /** Outras rotas que contam como esta aba (ex.: Calendário dentro de Trabalho). */
  also?: string[];
};

/** Título das telas que não são uma aba (no modo app, vão na barra de cima). */
const TITULOS: Record<string, string> = {
  conquistas: "Conquistas",
  calendario: "Calendário",
  empreiteiro: "Empresa",
  servico: "Serviço",
  propostas: "Propostas",
  comunidade: "Comunidade",
  solicitar: "Solicitar",
};

export function UserNav({
  items,
  name,
  currentUserId,
  modoApp = false,
}: {
  items: NavItem[];
  name: string;
  currentUserId: string;
  /** Aberto pelo ícone do app (ver lib/modoApp.ts): casca de app, não de site. */
  modoApp?: boolean;
}) {
  const path = usePathname();
  const isActive = (href: string) => {
    if (href === items[0].href) return path === href;
    const it = items.find((i) => i.href === href);
    return path.startsWith(href) || !!it?.also?.some((a) => path.startsWith(a));
  };

  if (modoApp) return <CascaDeApp items={items} path={path} isActive={isActive} currentUserId={currentUserId} />;

  return (
    <>
      {/* Top bar (desktop) */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-black/5 pt-[env(safe-area-inset-top)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between px-4 h-16">
          <Link href={items[0].href} aria-label="Início" className="transition hover:opacity-80">
            <Logo size={24} variant="dark" />
          </Link>
          <nav className="hidden md:flex items-center gap-1">
            {items.map((it) => {
              const Icon = ICONS[it.icon];
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive(it.href)
                      ? "bg-primary/15 text-primary-dark"
                      : "text-gray hover:bg-black/[0.04]"
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  {it.label}
                  {it.badge && <UnreadNavBadge currentUserId={currentUserId} tipo={it.badge} />}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-3">
            <NotificationBell currentUserId={currentUserId} />
            <span className="hidden sm:block text-sm text-gray">Olá, {name.split(" ")[0]}</span>
            <LogoutButton />
          </div>
        </div>
      </header>

      {/* Bottom tab bar (mobile) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-black/5 flex pb-[env(safe-area-inset-bottom)] select-none">
        {items.map((it) => {
          const Icon = ICONS[it.icon];
          return (
            <Link
              key={it.href}
              href={it.href}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 min-h-[52px] text-[11px] font-medium text-center leading-tight ${
                isActive(it.href) ? "text-primary-dark" : "text-gray-light"
              }`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" strokeWidth={1.75} />
                {it.badge && (
                  <UnreadNavBadge currentUserId={currentUserId} tipo={it.badge} className="absolute -top-1.5 -right-2" />
                )}
              </span>
              <span className="truncate max-w-full px-0.5">{it.short ?? it.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

/**
 * MODO APP — a casca de um app nativo:
 *  - em cima, barra de título translúcida: o nome da tela no centro, "voltar"
 *    nas telas internas (o app instalado não tem o botão do navegador) e o
 *    sininho; nada de logo-link, saudação ou "Sair" (o "Sair" mora no Perfil);
 *  - embaixo, as abas — em QUALQUER largura, também no tablet.
 */
function CascaDeApp({
  items,
  path,
  isActive,
  currentUserId,
}: {
  items: NavItem[];
  path: string;
  isActive: (href: string) => boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const ativo = items.find((i) => isActive(i.href));
  const ehAba = items.some((i) => i.href === path);
  const segmentos = path.split("/").filter(Boolean);
  const interno = [...segmentos].reverse().map((sg) => TITULOS[sg]).find(Boolean);
  const titulo = ehAba ? (ativo?.label ?? "Fixly") : (interno ?? ativo?.label ?? "Fixly");

  const voltar = () => {
    if (window.history.length > 1) router.back();
    else router.push(ativo?.href ?? items[0].href);
  };

  return (
    <>
      <header className="app-barra sticky top-0 z-20 border-b border-black/5 pt-[env(safe-area-inset-top)] select-none">
        <div className="grid h-14 grid-cols-[3.5rem_1fr_3.5rem] items-center px-1">
          {ehAba ? (
            <span />
          ) : (
            <button
              type="button"
              onClick={voltar}
              aria-label="Voltar"
              className="app-toque flex h-11 w-11 items-center justify-center rounded-full text-ink"
            >
              <ChevronLeft className="h-7 w-7" strokeWidth={2} />
            </button>
          )}
          <h1 className="truncate text-center text-[17px] font-semibold tracking-[-0.01em] text-ink">{titulo}</h1>
          <div className="flex justify-end pr-2">
            <NotificationBell currentUserId={currentUserId} />
          </div>
        </div>
      </header>

      <nav className="app-barra fixed bottom-0 inset-x-0 z-20 flex border-t border-black/5 pb-[env(safe-area-inset-bottom)]">
        {items.map((it) => {
          const Icon = ICONS[it.icon];
          const on = isActive(it.href);
          return (
            <Link
              key={it.href}
              href={it.href}
              aria-current={on ? "page" : undefined}
              className={`app-toque flex min-h-[52px] flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-center text-[10.5px] font-medium leading-tight ${
                on ? "text-ink" : "text-gray-light"
              }`}
            >
              <span className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-colors ${on ? "bg-primary/25" : ""}`}>
                <Icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.1 : 1.75} />
                {it.badge && (
                  <UnreadNavBadge currentUserId={currentUserId} tipo={it.badge} className="absolute -top-1 right-0.5" />
                )}
              </span>
              <span className="max-w-full truncate px-0.5">{it.short ?? it.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
