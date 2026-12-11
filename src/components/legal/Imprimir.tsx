"use client";

import { Printer } from "lucide-react";

/** "Formato que permite sua conservação e reprodução" (Termos item 1): imprimir ou salvar em PDF. */
export function Imprimir() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-primary-dark hover:bg-primary/10"
    >
      <Printer className="h-4 w-4" /> Imprimir ou salvar em PDF
    </button>
  );
}
