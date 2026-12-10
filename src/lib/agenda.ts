import { FUSO_BR } from "@/lib/fuso";

/**
 * FIXLY CALENDAR — regras puras, usadas no navegador e no servidor.
 * (migração 0043; especificação em "Fixly Calendar.pdf")
 */

/** Opções de lembrete do PDF, em minutos antes do início. */
export const LEMBRETE_OPCOES = [
  { min: 30, rotulo: "30 min" },
  { min: 60, rotulo: "1 hora" },
  { min: 120, rotulo: "2 horas" },
  { min: 1440, rotulo: "1 dia" },
  { min: 2880, rotulo: "2 dias" },
] as const;

export const LEMBRETES_PADRAO = [1440, 60];

export const DURACOES = [
  { min: 60, rotulo: "1 h" },
  { min: 120, rotulo: "2 h" },
  { min: 180, rotulo: "3 h" },
  { min: 240, rotulo: "4 h" },
  { min: 360, rotulo: "6 h" },
  { min: 480, rotulo: "8 h" },
  { min: 600, rotulo: "10 h" },
];

/** "3 h de duração" (Fixly 15, pág. 6: "aparece tipo 8 horas e 3 horas de duração"). */
export function rotuloDuracao(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const t = h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h}h${String(m).padStart(2, "0")}`;
  return `${t} de duração`;
}

/** "8h às 11h" */
export function faixaHorario(inicio: string | Date, duracaoMin: number): string {
  const fim = new Date(new Date(inicio).getTime() + duracaoMin * 60_000);
  return `${horaCurta(inicio)} às ${horaCurta(fim)}`;
}

export function rotuloLembretes(offsets: number[]): string {
  const ord = [...offsets].sort((a, b) => b - a);
  if (ord.length === 0) return "sem lembrete";
  return ord
    .map((m) => LEMBRETE_OPCOES.find((o) => o.min === m)?.rotulo ?? `${m} min`)
    .map((r) => `${r} antes`)
    .join(" · ");
}

/** Status que a TELA mostra (o do agendamento + o do pedido). */
export type StatusAgenda = "confirmado" | "aguardando" | "concluido" | "cancelado" | "outra_data";

export function statusDaAgenda(agendamento: string, pedido: string | null | undefined): StatusAgenda {
  if (agendamento === "cancelado" || pedido === "cancelado") return "cancelado";
  if (pedido === "concluido") return "concluido";
  if (agendamento === "confirmado") return "confirmado";
  if (agendamento === "outra_data") return "outra_data";
  return "aguardando";
}

/** Cores do PDF (pág. 3): verde, amarelo, cinza, vermelho riscado. */
export const COR_STATUS: Record<StatusAgenda, { fundo: string; texto: string; ponto: string; rotulo: string }> = {
  confirmado: { fundo: "bg-success/15", texto: "text-success", ponto: "bg-success", rotulo: "Confirmado" },
  aguardando: { fundo: "bg-warning/20", texto: "text-[#8a6100]", ponto: "bg-warning", rotulo: "Aguardando o cliente confirmar" },
  outra_data: { fundo: "bg-warning/20", texto: "text-[#8a6100]", ponto: "bg-warning", rotulo: "Cliente pediu outra data" },
  concluido: { fundo: "bg-black/[0.06]", texto: "text-gray", ponto: "bg-gray-light", rotulo: "Concluído" },
  cancelado: { fundo: "bg-danger/10", texto: "text-danger line-through", ponto: "bg-danger", rotulo: "Cancelado" },
};

const fmtDia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_BR, weekday: "short", day: "2-digit", month: "2-digit" });
const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_BR, hour: "2-digit", minute: "2-digit" });
const partes = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO_BR,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "8h" / "8h30" — como o PDF escreve. */
export function horaCurta(iso: string | Date): string {
  const [h, m] = fmtHora.format(new Date(iso)).split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

/** "Qui, 15/10" */
export function diaCurto(iso: string | Date): string {
  const s = fmtDia.format(new Date(iso)).replace(".", "").replace(",", "");
  // "qui 15/10" → "Qui, 15/10"
  const [sem, data] = s.split(" ");
  return `${sem.charAt(0).toUpperCase()}${sem.slice(1)}, ${data}`;
}

/** "Qui, 15/10 - 8h" */
export function rotuloDia(iso: string | Date): string {
  return `${diaCurto(iso)} - ${horaCurta(iso)}`;
}

/** Data e hora no fuso de Brasília: { ymd: "2026-10-15", hm: "08:00", h, m } */
export function partesBR(iso: string | Date) {
  const p = Object.fromEntries(partes.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, h: Number(p.hour), m: Number(p.minute) };
}

/**
 * "2026-10-15" + "08:00" no horário de Brasília → instante ISO.
 * O Brasil não tem horário de verão desde 2019: o deslocamento é fixo.
 */
export function isoDeBR(ymd: string, hm: string): string {
  return new Date(`${ymd}T${hm}:00-03:00`).toISOString();
}

export function somaDias(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00-03:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return partesBR(d).ymd;
}

// ── Google Agenda e .ics (PDF, item 6: opções A e C) ─────────

const utcCompacto = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export type EventoAgenda = { titulo: string; endereco: string | null; inicio: string; duracaoMin: number; detalhes?: string };

/** Opção A: link do Google Agenda já preenchido. Um por dia. */
export function linkGoogleAgenda(e: EventoAgenda): string {
  const ini = new Date(e.inicio);
  const fim = new Date(ini.getTime() + e.duracaoMin * 60_000);
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: e.titulo,
    dates: `${utcCompacto(ini)}/${utcCompacto(fim)}`,
    details: e.detalhes ?? "Serviço combinado pelo Fixly.",
    ctz: FUSO_BR,
  });
  if (e.endereco) q.set("location", e.endereco);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

const escIcs = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Opção C: arquivo .ics (abre no iPhone, Outlook e Google). Um evento por dia. */
export function arquivoIcs(eventos: EventoAgenda[], uid: string, lembretesMin: number[]): string {
  const agora = utcCompacto(new Date());
  const linhas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fixly//Calendar//PT-BR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  eventos.forEach((e, i) => {
    const ini = new Date(e.inicio);
    const fim = new Date(ini.getTime() + e.duracaoMin * 60_000);
    linhas.push(
      "BEGIN:VEVENT",
      `UID:${uid}-${i}@fixly.company`,
      `DTSTAMP:${agora}`,
      `DTSTART:${utcCompacto(ini)}`,
      `DTEND:${utcCompacto(fim)}`,
      `SUMMARY:${escIcs(e.titulo)}`,
      ...(e.endereco ? [`LOCATION:${escIcs(e.endereco)}`] : []),
      `DESCRIPTION:${escIcs(e.detalhes ?? "Serviço combinado pelo Fixly.")}`,
    );
    for (const m of lembretesMin) {
      linhas.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escIcs(e.titulo)}`, `TRIGGER:-PT${m}M`, "END:VALARM");
    }
    linhas.push("END:VEVENT");
  });
  linhas.push("END:VCALENDAR");
  return linhas.join("\r\n");
}

export function linkMapa(endereco: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}`;
}

/** Título sugerido para o card: a 1ª frase do pedido, curta. */
export function tituloSugerido(descricao: string | null | undefined, categoria: string | null | undefined): string {
  const primeira = (descricao ?? "").split(/[\n.!?]/)[0]?.trim() ?? "";
  const base = primeira.length >= 6 ? primeira : categoria ?? "Serviço";
  return base.length > 70 ? `${base.slice(0, 67).trimEnd()}…` : base.charAt(0).toUpperCase() + base.slice(1);
}
