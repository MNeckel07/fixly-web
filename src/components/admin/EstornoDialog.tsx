"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, FieldGroup } from "@/components/ui/Field";
import { estornarPagamento } from "@/app/(app)/admin/denuncias/actions";
import { contaDoEstorno, lerValorBR, type PagamentoEstornavel } from "@/lib/estorno";
import { brl } from "@/lib/pricing";

export type Retido = PagamentoEstornavel & { request_id: string };

const emTexto = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Botão + caixa do estorno. Com `reportId`, resolve a denúncia junto. */
export function EstornoButton({ pagamento, reportId, motivoInicial }: {
  pagamento: Retido;
  reportId?: string;
  motivoInicial?: string;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && !busy && setAberto(false);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aberto, busy]);

  const maximo = contaDoEstorno(pagamento, Infinity).maximo;
  const valor = lerValorBR(texto);
  const passa = valor != null && valor > maximo;
  const conta = contaDoEstorno(pagamento, valor ?? 0);
  const podeZero = !reportId;
  const valido = valor != null && !passa && (podeZero || valor > 0) && (!reportId || motivo.trim().length >= 5);

  function abrir() {
    setTexto(emTexto(maximo));
    setMotivo(motivoInicial ?? "");
    setErro("");
    setAberto(true);
  }

  async function confirmar() {
    if (!valido || busy) return;
    setBusy(true);
    setErro("");
    try {
      const res = await estornarPagamento({ requestId: pagamento.request_id, valor: valor!, motivo, reportId });
      if (!res.ok) return setErro(res.error ?? "Falhou.");
      setAberto(false);
      router.refresh();
    } catch {
      setErro("Sem resposta do servidor. Recarregue a página antes de tentar de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={abrir}>
        <Undo2 className="h-4 w-4" /> {reportId ? "Estornar cliente" : "Decidir valor"}
      </Button>
      {aberto && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Estorno">
          <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={() => !busy && setAberto(false)} />
          <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-ink">Estorno</h3>
            <div className="mt-4 space-y-4">
              <FieldGroup label="Volta para o cliente (R$)">
                <Input value={texto} onChange={(e) => setTexto(e.target.value)} inputMode="decimal" aria-label="Volta para o cliente" autoFocus />
              </FieldGroup>
              {passa && <p className="text-sm text-danger">Máximo: {brl(maximo)}</p>}
              <dl className="rounded-xl bg-canvas px-4 py-3 text-sm space-y-1.5">
                <Linha rotulo="Pago pelo cliente" valor={brl(Number(pagamento.amount))} />
                {conta.adiantado > 0 && <Linha rotulo="Adiantamento já liberado" valor={brl(conta.adiantado)} />}
                <Linha rotulo="Volta para o cliente" valor={brl(conta.estorno)} forte />
                {!conta.integral && <Linha rotulo="Profissional recebe" valor={brl(conta.liquidoProfissional)} forte />}
              </dl>
              {reportId && (
                <FieldGroup label="O que foi apurado (só a equipe vê)">
                  <Textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="O que foi apurado" />
                </FieldGroup>
              )}
              {erro && <p className="text-sm text-danger">{erro}</p>}
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
              <Button variant="outline" fullWidth onClick={() => setAberto(false)} disabled={busy}>Voltar</Button>
              <Button variant={conta.estorno > 0 ? "danger" : "primary"} fullWidth onClick={confirmar} loading={busy} disabled={!valido}>
                {conta.estorno > 0 ? `Estornar ${brl(conta.estorno)}` : "Pagar o profissional"}
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gray">{rotulo}</dt>
      <dd className={forte ? "font-semibold text-ink" : "text-ink"}>{valor}</dd>
    </div>
  );
}
