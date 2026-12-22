# 14 — Fixly 16 – Pendências (21/12/2026)

Fonte: `Fixly/Ideia do Projeto/Fixly 16 - Pendencias.pdf` (5 itens) e
`FIXly_Pontos_em_Aberto 2.pdf` (idêntico, byte a byte, ao de `Fixly/Documentos/`).
Partida: `26e8066`. **Migração 0048** aplicada em 21/12/2026.


## Itens

| item | causa | o que foi feito |
|---|---|---|
| 1 Troféus | duas contas: perfil = `jobs_done`; Conquistas = concluído **com pagamento liberado**. Serviço sem cobrança (`no_charge`) e número de demonstração ficavam de fora | 0048: uma conta só, a do perfil. João 152 → 10/50/100; Arthur 7 e "7 de 10". "Destaque no perfil" aparece sempre, acima das prateleiras |
| 2 Calendário | a trava só conferia a agenda do **profissional**; o print é da cliente | confere as duas pontas ao propor e ao confirmar, na tela e no servidor (`lib/agendaConflito.ts`); conflitos antigos lado a lado, com o dia mais largo; rolar a semana para o lado não troca mais de semana |
| 3 Parcelas | — | confirmado com o SDK do Mercado Pago: R$ 263,10 → 1x a 12x, valor da parcela e total. Em R$ 1,05 a operadora só oferece 1x |
| 4 Termos | — | lidos inteiros na rodada 16; diferenças em `docs/13`, item 7 |
| 5 Carteira | a rota existia (0028), sem credencial | cartão redesenhado (faixa, nota no topo, "Profissional autônomo"), botão "Adicionar à Carteira" conforme o aparelho. **Só aparece com as credenciais** — passo a passo em `docs/06`, "Cartão na carteira do celular" |

### Carteira: o que falta
- Credenciais da Apple (conta paga) e do Google (emissor aprovado).
- Atualização automática: não foi feita, porque não dá para testar sem credencial. A Apple exige um
  serviço de registro + push, e o cartão precisa **já nascer** com `webServiceURL`: fazer isso ANTES
  de liberar o botão, senão os cartões já baixados nunca se atualizam.

## Pontos em Aberto × projeto (conferido no código em 21/12/2026)

| ponto | situação |
|---|---|
| Sumário antes de contratar (Decreto 7.962, art. 4º) | ✅ `ResumoContratacao` |
| "Profissional autônomo" no cartão/QR | ✅ nesta rodada |
| Identificação da empresa, foro, DPO, prazo 9.6 | ⚠️ telas prontas, dados vazios em `lib/legal.ts` |
| Fonte corpo 12 (16 px) | ⚠️ `/legal` ok; leitor do cadastro e resumo antes de pagar em 15 px |
| 6 — avisar conclusão e prazo de 7 dias | ✅ no ar em 21/12 — ver "Aviso de conclusão" abaixo |
| 10.3 — adiantamento | ⚠️ limite de 50% e aprovação do cliente ok; sem finalidade, comprovação, prazo de 5 dias nem bloqueio |
| 20.1 — denúncia | ⚠️ o botão fica no serviço, mas a policy `reports_insert` aceita `request_id` nulo; sem bloqueio automático nem prazo de 10 dias úteis |
| 8.5 — apólice de seguro | ❌ |
| 5 — renovação anual da certidão | ❌ |
| 15 — página de critérios de ranqueamento | ❌ |
| 14.2 — notificação e defesa de 15 dias | ❌ |
| 11.2 — marcar anúncio/posição patrocinada | ❌ empresas não têm a marca "Anúncio" |
| Garantia 7 dias, retenção de 50%, SUSEP, Banco Central, tributário | decisão com advogado/contador |

## Aviso de conclusão e liberação em 7 dias — no ar em 21/12/2026

**O que estava errado:** a rotina diária (0032) procurava só `status = 'aceito'`, mas o profissional só conclui em
`em_andamento`. Rodava todo dia, respondia "ok" e nunca liberou pagamento nem mandou o e-mail do 5º dia.

- `lib/avisoConclusao.ts`: sininho + e-mail ao cliente quando o profissional conclui (`notifyDone`), uma vez por conclusão.
- O prazo conta do **aviso** (`notification_log`, `kind = concluiu_<instante>`), não de `provider_done_at` (hora do aparelho).
- Aviso perdido: a rotina avisa na manhã seguinte e o prazo começa ali. Sem aviso, nada é liberado.
- "até 28/12" = o dia 28 inteiro; a liberação sai na rodada do dia seguinte.
- Denúncia do cliente `aberta`/`em_analise` naquele serviço segura lembrete e liberação.
- Serviço cobrado sem pagamento `retido`/`liberado` não é concluído sozinho.
- Encerrar a denúncia SEM estornar devolve o serviço à rotina: passado o prazo, o profissional recebe.

## Estorno pelo painel — migração 0049 aplicada e código no ar em 22/12/2026

- **Onde:** Denúncias → "Estornar cliente" (só com valor retido); e a lista "Cancelados com valor retido", com "Decidir valor"
  (cancelamento com execução iniciada, 3.4: esse dinheiro não aparecia em tela nenhuma).
- **Conta** (`lib/estorno.ts`): total ou parcial. Parcial = abatimento proporcional; líquido do profissional e comissão caem juntos.
  Adiantamento já liberado fica fora do máximo (Cancelamento 3.5).
- **Quem executa:** o SITE (`/api/pagamentos/estorno`), com a sessão do admin; o painel segue sem credencial do gateway (`docs/10`).
- **Sem devolver duas vezes:** trava no banco + pergunta ao gateway quanto já voltou antes de pedir.
- **Depois:** integral → serviço cancelado; parcial em serviço terminado → concluído. As duas partes são avisadas, sem citar denúncia.
- **Fora:** pagamento já liberado ao profissional não tem estorno pelo painel (pós-aprovação é Garantia, Termos 9).

Corrigido junto: webhook do MP devolvia para `retido` um valor já decidido; cancelamento do cliente não estornava quando
havia tentativa de pagamento abandonada; prazo do Pix na tela era 30 dias úteis e nos Termos é 5.

## Provas
- `node --experimental-strip-types --test scripts/checks/agenda-conflito.test.ts`
- `dry-run-migration.mjs 0048_… scripts/checks/0048_trofeus.sql`
- tela a 390 px em Playwright, com um intermediário que bloqueia escrita no banco
