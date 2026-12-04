"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, MapPin, Phone, MessageCircle, Building2, Megaphone, ExternalLink, Play, Pencil } from "lucide-react";
import { CategoryIcon } from "@/components/ui/icons";

type Emp = {
  id: string;
  company_name: string;
  handle: string | null;
  logo_path?: string | null;
  specialties: string | null;
  description: string | null;
  city: string | null;
  phone: string | null;
  whatsapp: string | null;
  secondary: string[];
  category: { name: string; slug: string } | null;
};

const onlyDigits = (s: string) => s.replace(/\D/g, "");
const avatarBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/`;

export function EmpreiteirosDirectory({
  empreiteiros,
  miniaturas = {},
  portfolioBase = "",
  minhaEmpresa = null,
}: {
  empreiteiros: Emp[];
  /** id do empreiteiro -> até 4 itens da galeria (Fixly 13.2), vídeo marcado. */
  miniaturas?: Record<string, { path: string; video: boolean }[]>;
  portfolioBase?: string;
  /** anúncio de quem está olhando (Fixly 14.2: "Ver minha empresa") */
  minhaEmpresa?: { handle: string | null; ativa: boolean } | null;
}) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const list = query
    ? empreiteiros.filter(
        (e) =>
          e.company_name.toLowerCase().includes(query) ||
          e.specialties?.toLowerCase().includes(query) ||
          e.category?.name.toLowerCase().includes(query) ||
          e.city?.toLowerCase().includes(query),
      )
    : empreiteiros;

  return (
    <div>
      <div className="flex flex-col sm:flex-row gap-2 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-light" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por especialidade, empresa ou cidade..."
            className="w-full h-11 pl-9 pr-3 rounded-xl border border-black/10 outline-none focus:border-primary text-[15px]"
          />
        </div>
        {minhaEmpresa ? (
          <div className="flex gap-2">
            {minhaEmpresa.ativa && minhaEmpresa.handle && (
              <Link
                href={`/e/${minhaEmpresa.handle}`}
                className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-primary text-ink font-semibold whitespace-nowrap hover:bg-primary-dark"
              >
                <Building2 className="h-4 w-4" /> Ver minha empresa
              </Link>
            )}
            <Link
              href="/app/contratante/empreiteiros/anunciar"
              aria-label="Editar meu anúncio"
              className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl border border-black/10 font-medium text-ink whitespace-nowrap hover:bg-black/[0.03]"
            >
              <Pencil className="h-4 w-4" /> {minhaEmpresa.ativa ? "Editar" : "Meu anúncio"}
            </Link>
          </div>
        ) : (
          <Link
            href="/app/contratante/empreiteiros/anunciar"
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl border border-black/10 font-medium text-ink hover:bg-black/[0.03]"
          >
            <Megaphone className="h-4 w-4" /> Anunciar minha empresa
          </Link>
        )}
      </div>

      {list.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/5 p-10 text-center">
          <Building2 className="h-9 w-9 text-gray-light mx-auto mb-2" strokeWidth={1.5} />
          <p className="text-ink font-medium">Nenhum empreiteiro por aqui ainda</p>
          <p className="text-sm text-gray-light mt-1">Anuncie a sua empresa e apareça para quem procura mão de obra.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((e) => (
            <div key={e.id} className="bg-white rounded-2xl border border-black/5 p-5">
              <div className="flex items-start gap-3">
                {e.logo_path ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarBase + e.logo_path} alt={e.company_name} className="h-12 w-12 rounded-xl object-cover border border-black/5 shrink-0" />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-canvas text-ink shrink-0">
                    <CategoryIcon slug={e.category?.slug} className="h-6 w-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{e.company_name}</p>
                  <p className="text-sm text-gray-light">
                    {e.category?.name ?? "Empreiteiro"}{e.city ? ` · ${e.city}` : ""}
                  </p>
                  {e.specialties && <p className="text-sm text-ink mt-1">{e.specialties}</p>}
                  {e.secondary.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {e.secondary.map((s) => (
                        <span key={s} className="text-[11px] font-medium text-gray bg-canvas rounded-full px-2 py-0.5">{s}</span>
                      ))}
                    </div>
                  )}
                  {/* card curto como o do Profiler (Fixly 14.2); o texto inteiro fica no perfil */}
                  {e.description && <p className="text-sm text-gray mt-1 line-clamp-3 break-words">{e.description}</p>}
                </div>
              </div>
              {/* Miniaturas do trabalho: quem procura empreiteiro compara
                  OBRA, e antes era preciso abrir cada perfil para ver uma.
                  Levam ao perfil da empresa, não ao arquivo da imagem. */}
                {(miniaturas[e.id] ?? []).length > 0 && e.handle && (
                <Link href={`/e/${e.handle}`} className="mt-3 grid grid-cols-4 gap-1.5 group block">
                  {(miniaturas[e.id] ?? []).slice(0, 4).map((m) => (
                    <span key={m.path} className="relative aspect-square overflow-hidden rounded-lg bg-canvas border border-black/5">
                      {m.video ? (
                        <>
                          <video src={`${portfolioBase + m.path}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                            <Play className="h-5 w-5 fill-white text-white" />
                          </span>
                        </>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={portfolioBase + m.path}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition group-hover:brightness-95"
                        />
                      )}
                    </span>
                  ))}
                </Link>
              )}

              <div className="flex flex-wrap gap-2 mt-3">
                {e.handle && (
                  <Link
                    href={`/e/${e.handle}`}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-black/10 text-ink font-semibold text-sm hover:bg-black/[0.03]"
                  >
                    Ver perfil <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                )}
                {e.whatsapp && (
                  <a
                    href={`https://wa.me/55${onlyDigits(e.whatsapp)}`}
                    /* aba nova de propósito: este é o único link da tela que
                       sai do Fixly para OUTRO serviço. A queixa do Fixly 13.2
                       era sobre foto de perfil e Profiler — navegação interna,
                       que ficou toda na mesma aba. */
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-success text-white font-semibold text-sm hover:opacity-90"
                  >
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </a>
                )}
                {e.phone && (
                  <a
                    href={`tel:${onlyDigits(e.phone)}`}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-black/10 text-ink font-semibold text-sm hover:bg-black/[0.03]"
                  >
                    <Phone className="h-4 w-4" /> {e.phone}
                  </a>
                )}
                {e.city && (
                  <span className="inline-flex items-center gap-1 text-xs text-gray-light self-center">
                    <MapPin className="h-3.5 w-3.5" /> {e.city}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
