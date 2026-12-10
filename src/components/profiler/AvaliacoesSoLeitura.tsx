import { Star, MessageSquareQuote } from "lucide-react";

type Avaliacao = {
  id: string;
  rating: number;
  review: string | null;
  created_at: string;
  category: string | null;
  clientName: string | null;
};

/**
 * As avaliações como o cliente vê no perfil público — SÓ PARA LER (Fixly 15,
 * pág. 2: "dá pra ver os comentários ali, mas sem dar pra escolher; você só vai
 * ver"). Contestar continua em Perfil → Minhas avaliações, de propósito: aqui é
 * vitrine, não balcão de reclamação.
 */
export function AvaliacoesSoLeitura({ avaliacoes, rating }: { avaliacoes: Avaliacao[]; rating: number | null }) {
  return (
    <section className="max-w-2xl mx-auto bg-white rounded-2xl border border-black/5 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-ink">O que os clientes dizem</h2>
        {rating != null && avaliacoes.length > 0 && (
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-ink">
            <Star className="h-4 w-4 fill-primary text-primary" /> {Number(rating).toFixed(1)}
          </span>
        )}
      </div>
      {avaliacoes.length === 0 ? (
        <div className="text-center py-6 text-gray-light">
          <MessageSquareQuote className="h-8 w-8 mx-auto mb-2" strokeWidth={1.5} />
          <p className="text-sm">As avaliações dos seus clientes aparecem aqui e no seu perfil público.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {avaliacoes.map((a) => (
            <li key={a.id} className="rounded-xl bg-canvas px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex gap-0.5" aria-label={`${a.rating} de 5 estrelas`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={`h-3.5 w-3.5 ${n <= a.rating ? "fill-primary text-primary" : "text-black/15"}`} />
                  ))}
                </span>
                <span className="text-xs text-gray-light">{new Date(a.created_at).toLocaleDateString("pt-BR")}</span>
              </div>
              {a.review && <p className="text-sm text-ink mt-1.5 break-words">“{a.review}”</p>}
              <p className="text-xs text-gray-light mt-1">
                {a.clientName?.split(" ")[0] ?? "Cliente"}
                {a.category ? ` · ${a.category}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
