"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { DOCUMENTOS, LEGAL_VERSION, type SlugLegal } from "@/lib/legal";
import { LeitorDocumentos } from "@/components/legal/LeitorDocumentos";
import { registrarAceite } from "@/app/(app)/legal/aceite.actions";

/**
 * RE-ACEITE (Termos item 24): quem aceitou uma versão anterior vê esta tela uma
 * vez, ao entrar, antes de continuar usando o app. Aceite explícito (clique)
 * vale mais como prova do que o "uso continuado implica aceitação" — e grava o
 * mesmo carimbo do cadastro (data, hora, IP, dispositivo, versão).
 *
 * Quem não concorda pode sair; encerrar a conta continua possível pelo suporte
 * (Termos item 24: "Discordando, o usuário poderá encerrar sua conta").
 */
export function AtualizacaoTermos({ versaoAnterior }: { versaoAnterior: string | null }) {
  const router = useRouter();
  const [aberto, setAberto] = useState<SlugLegal | null>(null);
  const [marcado, setMarcado] = useState(false);
  const [erro, setErro] = useState("");
  const [pend, start] = useTransition();

  const aceitar = () =>
    start(async () => {
      const r = await registrarAceite("atualizacao");
      if ("erro" in r) return setErro(r.erro);
      router.refresh();
    });

  return (
    <div className="flex min-h-dvh flex-col bg-canvas pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 py-8">
        <Logo size={24} variant="dark" />
        <h1 className="mt-8 text-2xl font-bold leading-tight text-ink">Atualizamos os termos do Fixly</h1>
        <p className="mt-2 text-[15px] leading-6 text-gray">
          {versaoAnterior ? `Você aceitou a versão ${versaoAnterior}. ` : ""}A versão {LEGAL_VERSION} reúne os Termos de Uso e
          as políticas da plataforma. Para continuar, leia e aceite.
        </p>

        <ul className="mt-6 divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/5 bg-white">
          {DOCUMENTOS.map((d) => (
            <li key={d.slug}>
              <button type="button" onClick={() => setAberto(d.slug)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-black/[0.02]">
                <FileText className="h-5 w-5 shrink-0 text-primary-dark" />
                <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">{d.titulo}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-light" />
              </button>
            </li>
          ))}
        </ul>

        <label className="mt-6 flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={marcado} onChange={(e) => setMarcado(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#FFC107]" />
          <span className="text-sm leading-6 text-ink">Li e aceito os Termos de Uso, a Política de Privacidade, a Política de Cancelamento e Reembolso e o Regulamento do Selo Fixly.</span>
        </label>

        {erro && <p className="mt-3 text-sm text-danger">{erro}</p>}

        <div className="mt-auto space-y-3 pt-8">
          <Button fullWidth size="lg" disabled={!marcado} loading={pend} onClick={aceitar}>
            Aceitar e continuar
          </Button>
          <div className="flex justify-center">
            <LogoutButton label="Não agora, sair" className="text-sm text-gray" />
          </div>
        </div>
      </div>

      {aberto && (
        <LeitorDocumentos
          inicial={aberto}
          onFechar={() => setAberto(null)}
          onAceitar={() => {
            setMarcado(true);
            setAberto(null);
          }}
        />
      )}
    </div>
  );
}
