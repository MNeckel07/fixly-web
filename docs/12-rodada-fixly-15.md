# 12 — Rodada Fixly 15 (dez/2026) + plano do Stripe

Fonte: `Fixly/Ideia do Projeto/Fixly 15.pdf` (7 páginas, 10 prints), lido inteiro.
Estado de partida: produção em `2e04970`, árvore limpa.

## Diagnóstico — o que os relatos eram de verdade

| relato | causa achada |
|---|---|
| "coloquei um vídeo e ele não carrega" | **CSP sem `media-src`**: todo `<video>` vindo do Supabase caía no `default-src 'self'` e o navegador barrava calado (player preto em 0:00). O arquivo (H.264 em .mov) está bom. Nunca funcionou em lugar nenhum: portfólio, feed, empresa |
| logo da jaqueta com cores diferentes | as fotos da landing (`pro-um-busto`, `pro-tres-busto`) tinham o "F" bordado em **amarelo + verde-menta**; a marca é amarelo + grafite |
| "Conversar com o" (faltou "cliente") | o nome do cliente vem nulo para o profissional (RLS) e cai em `"o cliente"`; o botão pegava a 1ª palavra → `"o"` |
| "pedi pra conversar e não chegou notificação no app" | **não existia notificação no app** — só o contador de mensagens não lidas. Convite de conversa não tem mensagem, então nada acendia |
| "cancelei um serviço e ele não saiu do calendário" | cancelar o serviço não mexia em `agendamentos`; o calendário mostrava cancelado riscado em vermelho, que se lê como compromisso |
| duração não aparece | `agendamento_dias.duracao_min` sempre existiu (0043) e o compositor já pedia — só o card não mostrava |
| "quando ele pede outra data, o cliente também tem que ter a telinha" | "Outra data" era só um texto livre; só o profissional propunha dias |

## O que foi feito

### Migração `0045_rodada_fixly15.sql` (aditiva — ensaiada com rollback no banco real)
- `portfolio_items.poster_path` e `empreiteiro_items.poster_path` (capa do vídeo)
- `service_requests.material` (`cliente` / `profissional` / `combinar`)
- `agendamentos.proposto_por` (backfill = profissional) — quem propôs; a outra ponta confirma
- trigger `trg_agenda_segue_pedido`: pedido cancelado cancela a agenda; profissional que sai do
  pedido (ou candidato que perdeu quando o cliente fechou com outro) tem a data cancelada.
  Provado no ensaio: 3 vivos → 2 ao cancelar um pedido. Backfill dos cancelados antigos.
- tabela `notificacoes` (RLS: só as minhas; update só do `lida_em`, garantido por trigger) + Realtime

### Landing
- Selo no topo do Hero: **"Pague no Pix ou parcele em até 12x no cartão"** + pergunta "Dá para parcelar?" no FAQ.
  Só entrou porque o parcelamento passou a existir de verdade (abaixo).
- Fotos das jaquetas repintadas: o verde do "F" virou branco-gelo (mesmo tom do "Fixly" bordado),
  nas 4 jaquetas. Amarelo da marca mantido.

### Pagamento
- **Parcelamento no cartão (Mercado Pago)**: o formulário pergunta ao MP as parcelas do BIN do
  cartão (novo ou salvo) e mostra "3x de R$ …". Juros da operadora, pagos por quem parcela; o
  Fixly recebe o mesmo valor à vista → escrow, comissão e repasse não mudam. Servidor limita 1–12.

### Profiler
- CSP com `media-src 'self' blob: https://*.supabase.co` (o conserto do vídeo).
- **Capa do vídeo**: nasce sozinha no envio (quadro do 1º segundo); botão "Capa" no vídeo abre um
  seletor — arrasta até o quadro ou envia uma foto. A capa aparece em perfil, fotos, feed e busca.
  `.mov` sobe como `video/mp4` (Firefox/Android recusavam `video/quicktime`).
- "Meu Profiler": botões **Ver perfil público** e **Minha empresa / Sou empreiteiro** no topo;
  abas **Meu Profiler | Comunidade** (a comunidade saiu do editor e virou página própria);
  **"O que os clientes dizem"** só para leitura (contestar continua em Perfil).
- Explorar: **busca por região** (cidade ou bairro). Cidade com profissional filtra pela cidade;
  qualquer outro lugar é localizado (Nominatim) e vira "quem atende ali" (raio de atendimento).

### Pedido e propostas
- Solicitar: bloco em destaque **"E o material?"** — Já tenho / Profissional traz / A combinar.
  Aparece para o profissional (card do pedido e trabalho atual) e para o cliente.
- Meus Serviços: tarja **EXPRESS**.
- Proposta de pedido normal com **4 ações**: Ver perfil · Negociar · Marcar data · Aceitar
  (2×2 no celular). "Marcar data" abre a conversa com aquele profissional se ainda não havia.
- Tela do serviço cancelado: faixa vermelha **"Serviço cancelado"** com quem cancelou e o motivo.

### Trabalho (profissional)
- Abas **Trabalhos atuais | Propostas enviadas | Calendário**; Ganhos saiu das abas (está no menu).
  "Trabalho" fica aceso no menu também no Calendário.
- "Conversar com o cliente" corrigido.

### Agenda
- Card mostra **duração** ("Dom, 06/12 - 8h · 3 h de duração"); o compositor mostra "8h às 11h".
- **Qualquer ponta propõe data**; quem confirma é a outra. **"Outra data" abre a mesma tela** de
  dias e duração (vira uma contraproposta; o card anterior fica "reagendado").
- **Conflito de horário**: não deixa propor (nem confirmar) data que bata com outro serviço vivo do
  profissional; o compositor avisa antes ("O profissional já está ocupado das 8h às 11h").
- Calendário só com datas vivas; cancelado sai.

### Notificações
- **Sininho** no topo (celular e computador), contador vermelho, lista com "marcar todas como
  lidas", tempo real. Avisos: proposta, contraproposta, convite de conversa, pedido pelo Profiler,
  "chegou", data proposta/confirmada/cancelada/outra data, **cancelamento** (vermelho, pulsando).
- **Cancelamento explícito por e-mail**, com faixa vermelha "Serviço cancelado", para a outra ponta
  (cliente → profissional ou candidatos; profissional → cliente, com o desfecho: estorno, voltou
  para a fila, no-show).

### Express — "módulo iFood ou mapa?"
Os dois, porque respondem perguntas diferentes. O mapa ao vivo já existia (0044, "onde ele está").
Entrou o acompanhamento por etapas em cima do mapa: **Pago → A caminho → Chegou → Pronto**, com o
horário de cada uma, usando carimbos que o banco já grava. Funciona mesmo sem GPS.

## ⏳ Em aberto

1. **Landing, "as duas animações"** — não ficou claro quais. Leitura mais provável: os celulares
   da seção Vitrine (perfil rolando, com barras no lugar do texto) não combinam com os celulares
   do topo (telas reais do app). Opções: (A) trocar os de baixo por telas reais no mesmo estilo
   do topo; (B) animar os de cima no estilo dos de baixo. **Esperando o dono confirmar.**
2. Migração 0045 **não aplicada**; código **não publicado**.

## Plano do Stripe (Apple Pay e Google Pay)

**Onde está:** o código já existe desde a rodada 13 — `lib/stripe.ts` (PaymentIntent, consulta,
estorno), `WalletPayButton` (botão nativo do Stripe), `confirmWalletPayment` (o servidor confere no
Stripe se pagou e se o valor bate), rota de domínio do Apple Pay e CSP liberado. Está **desligado
só porque não há chave** — a opção "Carteira" aparece sozinha quando `STRIPE_SECRET_KEY` existe.

**Por que dois gateways:** o Mercado Pago não oferece Apple Pay nem Google Pay no Brasil. Pix e
cartão digitado continuam no MP (Pix mais barato, parcelamento pronto). Stripe só para carteira.

**Passo a passo (do dono):**
1. Criar a conta em stripe.com/br. Aceita **pessoa física (CPF)**; CNPJ é opcional. A conta
   bancária de saque precisa estar no **mesmo CPF** (ou CNPJ, se a conta for PJ).
2. Painel → Desenvolvedores → Chaves: começar com as de **teste** (`sk_test_…`, `pk_test_…`).
3. Render → Environment: `STRIPE_SECRET_KEY` e `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (e no
   `.env.local` para testar aqui). Google Pay já funciona no Chrome/Android com cartão salvo.
4. **Apple Pay**: Painel → Configurações → Métodos de pagamento → Apple Pay → adicionar o domínio
   `fixly.company`, baixar o arquivo de verificação e colar o conteúdo em
   `APPLE_PAY_DOMAIN_ASSOCIATION` no Render. Não precisa de conta de desenvolvedor Apple.
5. Testar com as chaves de teste (o Stripe não cobra de verdade) e trocar pelas `live`.

**O que eu faço quando houver chave (código):**
- **Webhook do Stripe** (`payment_intent.succeeded` / `payment_failed`) com assinatura
  (`STRIPE_WEBHOOK_SECRET`). Hoje a confirmação depende do navegador voltar; se a pessoa fechar o
  app logo depois da digital, o serviço só aparece pago quando ela reabrir a tela.
- **Botão da carteira no topo do pagamento** ("Pagar com Apple Pay" em um toque, como checkout
  expresso), e Pix/Cartão logo abaixo — hoje é um 3º botão "Carteira" ao lado dos outros dois.
- Mostrar o total da carteira já com a tarifa (3,99% + R$ 0,39, repassada como no cartão).

**Parcelamento:** fica no cartão do MP (feito nesta rodada). Pela carteira é à vista.
