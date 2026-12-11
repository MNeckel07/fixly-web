"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { DOCUMENTOS, LEGAL_VERSION, type SlugLegal } from "@/lib/legal";
import { DocumentoLegal } from "@/components/legal/DocumentoLegal";
import { lerDocumentoLegal } from "@/app/(app)/legal/aceite.actions";
import { Button } from "@/components/ui/Button";

/**
 * Leitor dos quatro documentos em abas, sem sair da tela (cadastro, re-aceite).
 * O texto vem do servidor só quando a aba abre — não pesa no carregamento do
 * formulário.
 */
export function LeitorDocumentos({
  inicial,
  onFechar,
  onAceitar,
}: {
  inicial: SlugLegal;
  onFechar: () => void;
  /** quando presente, o rodapé ganha "Li e aceito" */
  onAceitar?: () => void;
}) {
  const [aba, setAba] = useState<SlugLegal>(inicial);
  const [textos, setTextos] = useState<Partial<Record<SlugLegal, string>>>({});

  useEffect(() => {
    if (textos[aba]) return;
    let vivo = true;
    lerDocumentoLegal(aba).then((t) => vivo && t && setTextos((m) => ({ ...m, [aba]: t })));
    return () => {
      vivo = false;
    };
  }, [aba, textos]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onFechar} />
      <div className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-2xl sm:max-h-[85vh] sm:rounded-2xl">
        <div className="flex items-center gap-2 border-b border-black/5 px-4 pt-3">
          <div role="tablist" className="no-scrollbar -mb-px flex flex-1 gap-1 overflow-x-auto">
            {DOCUMENTOS.map((d) => (
              <button
                key={d.slug}
                role="tab"
                aria-selected={aba === d.slug}
                onClick={() => setAba(d.slug)}
                className={`shrink-0 border-b-2 px-2.5 pb-2.5 pt-1 text-[13px] font-semibold transition ${
                  aba === d.slug ? "border-primary text-ink" : "border-transparent text-gray-light hover:text-gray"
                }`}
              >
                {d.curto}
              </button>
            ))}
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="mb-2 shrink-0 rounded-lg p-1.5 text-gray hover:bg-black/5">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-4">
          <p className="mb-3 text-xs text-gray-light">Versão {LEGAL_VERSION}</p>
          {textos[aba] ? (
            <DocumentoLegal md={textos[aba]!} compacto />
          ) : (
            <div className="space-y-3 py-6" aria-busy>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-4 animate-pulse rounded bg-black/[0.06]" style={{ width: `${90 - i * 12}%` }} />
              ))}
            </div>
          )}
        </div>
        <div className="flex gap-2 border-t border-black/5 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Button variant="outline" fullWidth onClick={onFechar}>
            Fechar
          </Button>
          {onAceitar && (
            <Button fullWidth onClick={onAceitar}>
              Li e aceito
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
