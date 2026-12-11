"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { deleteMyAccount } from "@/app/(app)/app/conta.actions";

/**
 * Excluir a própria conta (Fixly 14, pág. 8). Fica fechado por padrão, no fim
 * do perfil, e pede para digitar EXCLUIR — é irreversível.
 */
export function DeleteAccount() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function excluir() {
    setBusy(true);
    setError("");
    const res = await deleteMyAccount(texto);
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Não foi possível excluir a conta.");
    router.replace("/login?conta=excluida");
    router.refresh();
  }

  if (!open) {
    return (
      <div className="max-w-lg mx-auto mt-4 mb-8">
        <button
          onClick={() => { setOpen(true); setError(""); setTexto(""); }}
          className="w-full flex items-center gap-2 rounded-2xl border border-danger/20 bg-white px-6 py-4 text-left hover:bg-danger/[0.03] transition"
        >
          <Trash2 className="h-5 w-5 text-danger shrink-0" />
          <span className="block font-semibold text-danger">Excluir minha conta</span>
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto mt-4 mb-8 bg-white rounded-2xl border border-danger/30 p-6">
      <h2 className="font-semibold text-ink flex items-center gap-2">
        <Trash2 className="h-5 w-5 text-danger" /> Excluir minha conta
      </h2>
      <ul className="text-sm text-gray mt-3 space-y-1.5 list-disc pl-5">
        <li>Seu perfil, fotos, seguidores e contatos são apagados, e o login deixa de funcionar.</li>
        <li>Pedidos que ainda procuram profissional são cancelados.</li>
        <li>Guardamos só o exigido por lei para pagamentos (CPF e histórico dos serviços).</li>
        <li>Não dá para desfazer. Se quiser voltar, será um cadastro novo.</li>
      </ul>
      <label className="block text-sm text-ink mt-4 mb-1.5">
        Digite <b>EXCLUIR</b> para confirmar
      </label>
      <Input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
      {error && <p className="text-sm text-danger mt-2">{error}</p>}
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
        <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Voltar</Button>
        <Button
          variant="danger"
          loading={busy}
          disabled={texto.trim().toUpperCase() !== "EXCLUIR"}
          onClick={excluir}
        >
          Excluir definitivamente
        </Button>
      </div>
    </div>
  );
}
