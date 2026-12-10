/**
 * "Específico se é com material ou não" (Fixly 15, pág. 4). Coluna
 * `service_requests.material` (0045). Sem escolha = NULL = "a combinar".
 */
export type Material = "cliente" | "profissional" | "combinar";

export const MATERIAL_OPCOES: { valor: Material; rotulo: string; curto: string }[] = [
  { valor: "cliente", rotulo: "Já tenho o material", curto: "Cliente tem o material" },
  { valor: "profissional", rotulo: "Profissional traz", curto: "Com material do profissional" },
  { valor: "combinar", rotulo: "A combinar", curto: "Material a combinar" },
];

export function rotuloMaterial(m: string | null | undefined): string | null {
  return MATERIAL_OPCOES.find((o) => o.valor === m)?.curto ?? null;
}
