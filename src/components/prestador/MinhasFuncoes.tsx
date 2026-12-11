"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ChipSelecao, ChipsLinha } from "@/components/ui/ChipSelecao";
import { salvarMinhasFuncoes } from "@/app/(app)/app/prestador/funcoes.actions";

type Cat = { id: string; name: string; slug: string };

/** Fixly 16, item 4: adicionar e tirar serviços do perfil a qualquer momento. */
export function MinhasFuncoes({ categorias, iniciais }: { categorias: Cat[]; iniciais: string[] }) {
  const [sel, setSel] = useState<string[]>(iniciais);
  const [base, setBase] = useState<string[]>(iniciais);
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState(false);
  const [pend, start] = useTransition();

  const mudou = sel.length !== base.length || sel.some((id) => !base.includes(id));
  const alternar = (id: string) => {
    setSalvo(false);
    setErro("");
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };
  const salvar = () =>
    start(async () => {
      const r = await salvarMinhasFuncoes(sel);
      if ("erro" in r) return setErro(r.erro);
      setBase(sel);
      setSalvo(true);
    });

  // os marcados primeiro: é o que ele faz hoje
  const ordenadas = [...categorias].sort(
    (a, b) => Number(base.includes(b.id)) - Number(base.includes(a.id)) || a.name.localeCompare(b.name, "pt-BR"),
  );

  return (
    <div className="max-w-lg mx-auto mt-4 bg-white rounded-2xl border border-black/5 p-6">
      <h2 className="font-semibold text-ink">Serviços que você faz</h2>
      <p className="text-sm text-gray mt-1 mb-4">Aparecem no seu perfil e definem os pedidos que você recebe.</p>
      <ChipsLinha>
        {ordenadas.map((c) => (
          <ChipSelecao key={c.id} slug={c.slug} nome={c.name} ativo={sel.includes(c.id)} onClick={() => alternar(c.id)} />
        ))}
      </ChipsLinha>
      {erro && <p className="mt-3 text-sm text-danger">{erro}</p>}
      <Button className="mt-4" fullWidth loading={pend} disabled={!mudou || sel.length === 0} onClick={salvar}>
        {salvo && !mudou ? (
          <>
            <Check className="h-4 w-4" /> Salvo
          </>
        ) : (
          `Salvar serviços (${sel.length})`
        )}
      </Button>
    </div>
  );
}
