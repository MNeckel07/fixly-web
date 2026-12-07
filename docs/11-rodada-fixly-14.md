# 11 — Rodada Fixly 14 · 14.2 · 14.3 · Fixly Calendar (dez/2026)

Fontes, lidas inteiras (texto e prints), em `Fixly/Ideia do Projeto/`:
`Fixly 14.pdf` (8 pág.), `Fixly 14.2.pdf` (1), `Fixly celular 14.3.pdf` (3) e
`Fixly Calendar.pdf` (4, especificação com checklist).

Estado de partida: produção em `a383576`; árvore com o conserto do pagamento
ainda sem commit (9 arquivos + `0041`, que JÁ está aplicada no banco).

## Diagnóstico — o que os relatos eram de verdade

| relato | causa achada |
|---|---|
| "ta indo direto pro express" (busca, grade de categorias) | `solicitar/page.tsx`: com `cat` e sem `modo`, a página assumia `express`. Grade, busca e "Pedir outro serviço" mandam só `cat` |
| "Pedir outro serviço" vai pro express | `ServiceDetail.tsx` monta o link com `modo=express` de propósito |
| "pela pesquisa não apareceu o serviço; só pelo Profiler deu certo" | **dado, não código**: o Arthur está com `fix_badge = true` (conta de vitrine) e o Luiz é cliente real. A regra da 0023 esconde de vitrine pedido de cliente real; pedido direto passa na frente. Os 4 pedidos de pintor do Luiz (10/09) foram filtrados |
| "offline some tudo" | `PedidosBoard` esconde a lista inteira quando offline, e o estado nem é guardado (volta a online a cada recarga) |
| "proposta aceita aparece às vezes" | `JobSwitcher` chama de "proposta enviada" todo orçamento com `final_price`, inclusive quando o cliente já aceitou a proposta (`accept_proposal` grava o `final_price`) |
| "12 centavos de adiantamento não pingou antes" | três coisas: (1) o pedido tinha **4 linhas de pagamento** e a liberação do adiantamento procurava uma só — não gravou `advance_released_at` (o conserto sem commit já resolve); (2) `provider_balance` **nunca soma adiantamento ao disponível**; (3) os 4 pagamentos foram liberados (bug de liberar por `request_id`, também já consertado) — **dado de produção a limpar** |
| "aprovar só depois do concluído" | o botão aparece durante todo o andamento |
| Selo com 3 serviços (Arthur) | ✅ já resolvido pela 0040 (`seal_active = false`) |
| "saque não está funcionando" | o código grava o saque e o admin marca pago (3 pagos). Falta o lado operacional: ninguém é avisado quando um saque é pedido |
| 14.3 nomes cortados nos cards | texto sem quebra permitida em card estreito (2 colunas no celular) |
| 14.3 "Ver portfólio" ao seguir | três botões numa linha; "Seguindo" é mais largo e esmaga o "Ver portfólio" |

**Achado de segurança (anterior à rodada):** `profiles` ainda tem as colunas de
PII que a 0006 tinha movido para `profiles_private`, e `profiles` de prestador
aprovado é legível por qualquer um. Hoje só uma está preenchida — a chave Pix da
conta de teste do prestador (telefone do dono). A 0042 zera e remove.

## Plano (ordem de execução)

### Fase 1 — fluxo do app (Fixly 14)
1. Modalidade: categoria sem `modo` abre a escolha (Express / Solicitar serviço)
   levando categoria e descrição; "Pedir outro serviço" vai para o normal; o
   "Solicitar serviço" do aviso do Express vira link.
2. Offline: pedidos normais sempre; Express só online. Estado guardado.
3. Aviso na tela de quem é conta de vitrine (para o caso Arthur não se repetir
   calado). Trocar o `fix_badge` do Arthur é decisão do dono (painel → Usuários).
4. "Proposta aceita · aguardando pagamento" quando houver proposta aceita.
5. Trabalho: contorno no serviço atual + contador de mensagens em cada serviço.
6. Aprovar só depois de o profissional marcar concluído (tela + servidor).
7. E-mail "O profissional chegou" ao apertar Cheguei / Iniciar serviço.
8. Adiantamento: saldo passa a somar o adiantamento liberado ao disponível e a
   descontá-lo de "em serviço"; Ganhos mostra o líquido certo; o % padrão
   aparece no perfil.
9. Apagar conta (anonimiza, bloqueia o login, preserva o financeiro).
10. Admin: contador no menu (Suporte, Denúncias, Saques) + e-mail para a equipe
    quando chega denúncia, chamado ou pedido de saque.

### Fase 2 — Profiler
1. `/profissionais` aberto sem login, com filtro "Perto de mim" e por cidade
   (também na versão logada). Distância calculada no servidor.
2. Perfil com 8 fotos escolhidas pelo profissional + "+" para todas
   (`/p/<handle>/fotos`).
3. "Ver portfólio" no celular (14.3).
4. Vídeo no portfólio (14.3).
5. Empresa vinculada no perfil do profissional e vice-versa (14.3).

### Fase 3 — Empreiteiros (14.2 + 14.3)
"Ver minha empresa", limite de descrição igual ao do Profiler, logo/foto da
empresa, vídeo.

### Fase 4 — Celular 14.3
Nomes de categoria quebrando direito na Início e no Solicitar (os dois modos).

### Fase 5 — Landing (Fixly 14, pág. 1–3)
Textos (apostar, prazo ×2, "qualificados", "serviço concluído", "bairro ou
região"), "Para profissionais" levando à seção certa, Missão mais curta, e
seções novas: Profiler no celular, Empreiteiros, Pagamento protegido, Selo
Fixly, com botão para os profissionais sem login.

### Fase 6 — Fixly Calendar (checklist inteiro do PDF)
Botão "Marcar data" no chat; card preenchido sozinho; Confirmar / Outra data;
vários dias; reagendar e cancelar pelo card; lembretes por pessoa (padrão 1 dia
e 1 hora) por e-mail (não existe push no Fixly); aba Calendário Mês/Semana com
cores e valor previsto; dia indisponível; cláusula nos Termos; "Adicionar ao
Google Agenda" (link) + arquivo .ics (iPhone).

### Fase 7 — Mapa do Express (camada 1 do estudo)
Posição real do profissional enquanto "a caminho" (tabela + Realtime + RLS por
pedido), no lugar da animação.

## Fora desta rodada (esperando o dono)
- Pagamento real: credenciais de produção do Mercado Pago (ver memória/doc 09).
- Limpar os 3 pagamentos duplicados liberados do pedido de 10/09 (dado de
  produção — só com OK).
- Desligar o `fix_badge` do Arthur, se ele for profissional de verdade.

## Migrações
- `0042_rodada_fixly14.sql` — PII, portfólio (destaque/vídeo), empreiteiros
  (logo, limite), saldo com adiantamento, buckets com vídeo.
- `0043_fixly_calendar.sql` — agenda, dias, lembretes, indisponibilidade.
- `0044_posicao_ao_vivo.sql` — posição do profissional a caminho.


## Status da implementação (04/12/2026)

Todas as fases implementadas. `npx tsc --noEmit` limpo; `npm run build` limpo
(`ƒ Proxy`, `/profissionais`, `/app/*/calendario`, `/api/cron/agenda`).
Landing conferida no navegador a 390 px (sem rolagem lateral).

| Fase | Situação |
|---|---|
| 1 — Fluxo do app | ✅ |
| 2 — Profiler | ✅ (destaques e vídeo no editor; `/profissionais` fora do sitemap de propósito: ainda há conta de teste) |
| 3 — Empreiteiros | ✅ |
| 4 — Celular 14.3 | ✅ |
| 5 — Landing | ✅ (o cartão cobra sempre em 1x: a landing NÃO promete parcelamento) |
| 6 — Calendar | ✅ checklist do PDF inteiro; canal = e-mail (não existe push) |
| 7 — Mapa ao vivo | ✅ |

### O que NÃO deu para testar sem publicar
As telas logadas leem colunas/tabelas das migrações novas, e o único banco é
o de produção. Depois de aplicar as migrações, testar: Marcar data → Confirmar
→ card nos dois lados; Calendário Mês/Semana; dia indisponível; destaque e
vídeo no Profiler; logo do empreiteiro; GPS a caminho (Express); excluir conta
(com uma conta de teste descartável).

### Para os lembretes funcionarem
O cron da 0043 usa o MESMO segredo do Vault da 0032 (`fixly_cron_secret`) e o
mesmo `CRON_SECRET` do Render. Sem ele a rota responde 503 e nada é enviado.

### Publicação — feita em 04/12/2026
1. ✅ 0042 → 0043 → 0044 aplicadas em produção (conferido: `pix_key` fora de
   `profiles`, 5 chaves na privada, 6 tabelas novas, cron agendado).
2. ✅ commit `632f7a3` + push; o Render publicou em ~3 min.
3. ✅ HTML servido com o texto novo; `/profissionais` 200; `/api/cron/agenda`
   sem segredo responde 401.
4. ⏳ esperando OK separado: limpar os pagamentos duplicados e o `fix_badge` do Arthur.
5. ⏳ testar as telas logadas listadas acima.
