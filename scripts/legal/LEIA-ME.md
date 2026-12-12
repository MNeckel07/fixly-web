# Regerar os documentos jurídicos (PDF → texto do site)

O texto de `src/content/legal/v2.ts` NÃO é digitado: é extraído dos PDFs validados
em `Fixly/Documentos/` (Termos, Privacidade, Cancelamento, Selo). Para uma versão nova:

1. Colocar os PDFs novos em `Fixly/Documentos/`.
2. Num diretório de trabalho (fora do repositório):
   - `swift linhas.swift <pdf> legal/<Nome>.json` — linhas com posição e tamanho da fonte;
   - `python3 -I negrito.py <pasta-dos-pdfs>` — trechos em negrito (fonte `*-Bold`);
   - `python3 -I pdf2md.py` — gera `legal/<slug>.md`.
3. Conferir a contagem de palavras contra o texto puro do PDF (tem de bater).
4. Gerar `src/content/legal/vN.ts` e subir `LEGAL_VERSION` em `src/lib/legal.ts`.
   Quem já tem conta será chamado a aceitar de novo (porta em `AtualizacaoTermos`).


## Edições feitas à mão em `src/content/legal/v2.ts`

Regerar a partir dos PDFs APAGA estas edições — reaplicar ou atualizar o PDF antes:

- 12/12/2026 — Cancelamento, item 2: reembolso integral só antes do aceite; após o aceite valem as retenções do item 3 (parágrafo em negrito). Decisão do dono.
