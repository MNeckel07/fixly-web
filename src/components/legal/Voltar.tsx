"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** Volta para onde a pessoa estava (o app, o cadastro, o rodapé do site). */
export function Voltar({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white"
    >
      <ArrowLeft className="h-4 w-4" /> Voltar
    </button>
  );
}
