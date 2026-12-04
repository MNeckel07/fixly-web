"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FolderCheck,
  Users,
  TrendingUp,
  Banknote,
  Wrench,
  FileText,
  MessageSquare,
  LifeBuoy,
  Building2,
  FlaskConical,
  PanelLeftClose,
  PanelLeft,
  type LucideIcon,
  Flag,
} from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { hasPerm, type PermKey } from "@/lib/permissions";

const ITEMS: { href: string; label: string; icon: LucideIcon; perm?: PermKey }[] = [
  { href: "/admin", label: "Visão geral", icon: LayoutDashboard },
  { href: "/admin/cadastros", label: "Aprovações", icon: FolderCheck, perm: "cadastros" },
  { href: "/admin/usuarios", label: "Usuários", icon: Users, perm: "usuarios" },
  { href: "/admin/vendas", label: "Vendas", icon: TrendingUp, perm: "vendas" },
  { href: "/admin/saques", label: "Saques", icon: Banknote, perm: "vendas" },
  { href: "/admin/servicos", label: "Serviços", icon: Wrench, perm: "servicos" },
  { href: "/admin/suporte", label: "Suporte", icon: LifeBuoy, perm: "suporte" },
  { href: "/admin/denuncias", label: "Denúncias", icon: Flag, perm: "denuncias" },
  { href: "/admin/mensagens", label: "Equipe", icon: MessageSquare, perm: "equipe" },
  { href: "/admin/documentos", label: "Documentos", icon: FileText, perm: "documentos" },
  { href: "/admin/empreiteiros", label: "Empreiteiros", icon: Building2, perm: "empreiteiros" },
  { href: "/admin/testes", label: "Testes", icon: FlaskConical, perm: "testes" },
];

export function AdminShell({
  name,
  permissions = null,
  contadores = {},
  children,
}: {
  name: string;
  permissions?: string[] | null;
  /** número no menu por rota (Fixly 14: denúncias, suporte, saques) */
  contadores?: Record<string, number>;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const items = ITEMS.filter((it) => !it.perm || hasPerm(permissions, it.perm));
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(localStorage.getItem("fixly_admin_collapsed") === "1");
  }, []);
  function toggle() {
    setCollapsed((v) => {
      localStorage.setItem("fixly_admin_collapsed", v ? "0" : "1");
      return !v;
    });
  }

  return (
    <div className="flex min-h-screen flex-1 bg-canvas">
      <aside
        className={`hidden md:flex ${
          collapsed ? "w-16" : "w-52"
        } flex-col bg-ink text-white sticky top-0 h-screen transition-[width] duration-200`}
      >
        <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between"} px-3 h-16`}>
          {!collapsed && (
            <Link href="/admin" aria-label="Início" className="transition hover:opacity-80">
              <Logo size={22} />
            </Link>
          )}
          <button
            onClick={toggle}
            className="text-white/50 hover:text-white p-1.5 rounded-lg hover:bg-white/10"
            title={collapsed ? "Expandir" : "Recolher"}
          >
            {collapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
        </div>

        <nav className="flex-1 px-2 space-y-0.5 mt-2">
          {items.map((it) => {
            const active = it.href === "/admin" ? path === "/admin" : path.startsWith(it.href);
            const Icon = it.icon;
            return (
              <Link
                key={it.href}
                href={it.href}
                title={it.label}
                className={`flex items-center ${collapsed ? "justify-center" : ""} gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active ? "bg-primary text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="relative shrink-0">
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  {collapsed && (contadores[it.href] ?? 0) > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 h-2.5 w-2.5 rounded-full bg-danger" />
                  )}
                </span>
                {!collapsed && it.label}
                {!collapsed && <Contador n={contadores[it.href]} />}
              </Link>
            );
          })}
        </nav>

        <div className={`border-t border-white/10 p-3 ${collapsed ? "flex justify-center" : ""}`}>
          {!collapsed && (
            <>
              <p className="text-sm font-medium truncate">{name}</p>
              <p className="text-white/40 text-xs mb-2">Administrador</p>
            </>
          )}
          <LogoutButton
            className="!text-white/60 hover:!text-white"
            label={collapsed ? "" : "Sair"}
          />
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="md:hidden sticky top-0 z-20 bg-ink text-white">
          <div className="flex items-center justify-between px-4 py-3">
            <Link href="/admin" aria-label="Início" className="transition hover:opacity-80">
              <Logo size={20} />
            </Link>
            <LogoutButton className="!text-white/70" />
          </div>
          <nav className="flex gap-1 overflow-x-auto no-scrollbar px-2 pb-2">
            {items.map((it) => {
              const active = it.href === "/admin" ? path === "/admin" : path.startsWith(it.href);
              const Icon = it.icon;
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                    active ? "bg-primary text-ink" : "text-white/70 hover:bg-white/10"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  {it.label}
                  <Contador n={contadores[it.href]} />
                </Link>
              );
            })}
          </nav>
        </div>
        {children}
      </main>
    </div>
  );
}

function Contador({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-bold">
      {n > 99 ? "99+" : n}
    </span>
  );
}
