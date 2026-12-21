# 13 — Rodada Fixly 16 (dez/2026): tipografia no celular + documentos jurídicos

Fonte: `Fixly/Ideia do Projeto/Fixly 16.pdf` (12 páginas, 11 itens) e os documentos
validados em `Fixly/Documentos/` (Termos de Uso, Privacidade, Cancelamento, Selo e o
anexo "Pontos em Aberto"), lidos inteiros. Partida: produção em `6b6600a`, árvore limpa.

**Migração: `0047_rodada_fixly16.sql`** — só acrescenta (coluna `destaque` nos troféus,
tabela `aceites_legais`, 2 funções). O código tolera ela ausente. Ordem para publicar:
aplicar a 0047 → push.

## Como a varredura foi feita (item 10: "passar pelo app inteiro")

Em vez de procurar quebra no olho, um detector em Playwright abre **36 telas** a 390 px
(iPhone 13), no modo app, logado como contratante e como prestador, e mede em cada
elemento: rótulo curto (≤ 4 palavras) que quebrou em 2+ linhas, texto que sai da própria
caixa e rolagem lateral da página. Antes: 34 achados em 17 telas. Depois: 0 (os dois
"quebra" que sobram são os botões do material, que quebram **de propósito** em 2 linhas
equilibradas). Ver "Regras de tipografia" abaixo.

## Status por item do PDF

| item | o que era | o que foi feito |
|---|---|---|
| 1 Selo no perfil | o texto solto dentro de um `flex` virava 3 colunas (cada nó de texto é um item) | ícone + bloco de 2 linhas: "Serviços com **garantia Fixly**" e, menor, "10+ serviços concluídos e avaliação acima de 4,5 estrelas · regulamento" (link para `/legal/selo`) |
| 2 Troféus no perfil | faixa escura abaixo do card | card "Ver premiações do perfil" entre o Selo e os botões, mesmo desenho do card da Empresa, com os 2 troféus em destaque → `/p/[handle]/trofeus` com todos. Prestador escolhe os 2 em **Conquistas › Destaque no perfil**. Sem escolha (ou sem a 0047): os 2 de maior peso. Sem troféu: o card não aparece (hoje ninguém tem troféu — ver rodada 15) |
| 3a Salvar anúncio | link "Ver meu perfil público" espremia o botão | link removido (o "Ver minha empresa" do topo faz o mesmo); botão em largura total |
| 3b Impermeabilização | grade de 2 colunas com caixa de largura fixa (~120 px para o nome) | `ChipSelecao`: pílula do tamanho do texto, em linhas que se acomodam. Usado em Empresa, cadastro do prestador, cartão do Profiler e no editor novo de funções |
| 4 Adicionar funções | não existia | Perfil › **Serviços que você faz** (`MinhasFuncoes` + `funcoes.actions.ts`). Grava `provider_categories` (o que a vitrine e o `dispatch_request` leem) — a função nova aparece no perfil e os pedidos chegam. Se tirar a principal, a primeira restante assume `category_id` |
| 5 Botões do material | 13 px em 88 px de largura: "A / combinar" | 12 px, `text-balance`, espaço inquebrável em "A combinar" |
| 6 Proposta recebida | o `Badge` encolhia no flex e quebrava | `Badge` nunca quebra nem encolhe; título do card cede espaço (`min-w-0` + `truncate` na descrição) |
| 7 Termos × app | — | conferência completa abaixo |
| 8 Cadastre-se | ia direto ao cadastro do contratante | vai para `/cadastro` (as duas opções) |
| 9 Parcelas | o campo só nascia depois do 6º dígito do cartão **e** com 2+ opções do MP — com o serviço de teste de R$ 1,05 (parcela mínima da operadora ~R$ 5) nunca aparecia | campo sempre visível; sem cartão pede o número; com cartão mostra "Nx de R$ … · total R$ …" ou "sem juros"; valor que só aceita à vista diz isso |
| 10 Quebras no app inteiro | — | regras de base (abaixo) + varredura |
| 11 Botão Hoje | funcionava (testado: semana +2 → Hoje volta), mas na print o dono já estava na semana atual e o clique não mudava nada | fica apagado quando já se está em hoje; ao voltar, rola até o dia |

### Regras de tipografia (o "padrão próprio" pedido no item 10)

Em `globals.css` (`@layer base`, então utilitário da tela ainda vence):
- pílula (`inline-flex rounded-full`), botão (`button.inline-flex`) e aba **nunca quebram**;
- títulos com `text-wrap: balance` (sem palavra sozinha embaixo); parágrafos com `pretty`;
- `Button` com `whitespace-nowrap`.

Consequência a respeitar: **dois botões lado a lado com rótulo longo não cabem a 390 px**.
O padrão agora é empilhar no celular com a ação principal em cima
(`flex flex-col-reverse gap-2 sm:flex-row`) — aplicado em Solicitar, ConfirmDialog,
denúncia, troca de senha, excluir conta, chave Pix e editar pedido.

## Documentos jurídicos — onde entram na jornada

Os PDFs viraram páginas do sistema **por conversão, não redigitação** (`scripts/legal/`):
Termos, Cancelamento e Selo batem palavra por palavra com o PDF; na Privacidade só caem
os cabeçalhos de tabela repetidos na quebra de página. Negrito do PDF (cláusula limitativa)
vira bloco destacado; corpo em 16 px (CDC art. 54 §§ 3º e 4º).

| momento | o que acontece | base |
|---|---|---|
| **Consulta a qualquer hora** | `/legal` (público, sem login): os 4 documentos, versão, "Imprimir ou salvar em PDF", versões anteriores (`/legal/versoes/1.3` = o texto que o app usava), identificação da empresa e DPO | Termos 1 (histórico de versões); Decreto 7.962 art. 2º |
| Acesso no site | rodapé da landing: os 4 documentos + razão social/CNPJ/endereço | Decreto 7.962 art. 2º |
| Acesso no app | Perfil › **Termos e políticas** (mostra "Você aceitou a versão X em dd/mm/aaaa"); login e escolha de cadastro com links | — |
| **Cadastro** (os dois papéis) | caixa de aceite (desmarcada) cobrindo os **4** documentos; cada nome abre o leitor em abas sem sair do formulário; o servidor carimba data, hora, IP, dispositivo e versão (`aceites_legais`) e guarda a via em texto na pasta de documentos | Termos 1 |
| **Mudança de versão** | quem aceitou versão anterior vê "Atualizamos os termos do Fixly" ao entrar, lê e aceita (mesmo carimbo). Liga só com `LEGAL_PRONTO` | Termos 24 |
| **Antes de pagar** | "Resumo da contratação" acima do botão: valor retido, 7 dias para aprovar (aprovação tácita), cancelamento/arrependimento (ou janela do Express), Garantia sim/não conforme o Selo, adiantamento fora da proteção — cada linha com link para o item. O pagamento registra o aceite com o id do pedido | Decreto 7.962 art. 4º, I; Termos 6, 9, 10 |
| Cancelamento | o diálogo já citava o item; agora o item é link para a cláusula | Política 3–5 |
| Selo | a caixa do Selo no perfil leva ao regulamento | Regulamento 10 (critérios públicos) |

### Pendente do dono para publicar (`src/lib/legal.ts`)

`LEGAL_PRONTO` só vira `true` com tudo preenchido — até lá as páginas mostram o campo em
vermelho e **ninguém é chamado a re-aceitar**: razão social, CNPJ, endereço, foro
(cidade/UF), prazo de análise da Garantia (Termos 9.6, dias úteis), nome do Encarregado
(DPO) e a data de vigência. E-mails usados: `suporte@fixly.company` e
`privacidade@fixly.company` — confirmar que existem.

## Item 7 — conferência dos documentos com o app

Legenda: ✅ bate · ⚠️ parcial · ❌ o app não faz. Recomendação: **T** = mudar o termo
(com o advogado) · **A** = mudar o app.

| documento / item | o documento diz | o app hoje | rec. |
|---|---|---|---|
| Cancelamento 2 — arrependimento | 7 dias, reembolso **integral** se o serviço não começou (CDC 49) | retém 30% logo após o aceite, mesmo dentro dos 7 dias | ✅ **T** — DONO decidiu em 12/12: muda o termo, mantém 30%. Item 2 reescrito (reembolso integral só antes do aceite; depois, retenções do item 3, em negrito). ⚠️ CDC 49 não se renuncia por contrato (art. 51): advogado valida o texto novo antes da vigência e atualiza o .docx/PDF de origem |
| Cancelamento 5.1 — no-show do cliente | devida "a taxa de deslocamento" | a taxa acabou (0039); o app retém 30% | **T** — trocar por "30% do valor do Serviço" |
| Cancelamento 3.3 | 50% "ou a taxa de deslocamento, o que for maior" | 50% | ✅ (taxa = 0) — **T** opcional: tirar a menção à taxa |
| Cancelamento 6 — Express | 5 min grátis | 5 min | ✅ |
| Termos 6 — aprovação tácita | 7 dias, com aviso | o cron nunca funcionou (status errado) e não havia aviso | corrigido em 21/12 — ver `docs/14` |
| Regulamento 3.1 / Termos 9.2 — nota | **igual ou superior** a 4,5 | `> 4,5` (0040) e o texto do site diz "acima de" | **A** (trocar `>` por `>=` em `fixly_merece_selo`) ou **T** |
| Regulamento 3.1 — outros requisitos | cancelamento < 5% em 3 meses, sem reclamação procedente em 6 meses, documentos, conduta | só 10 serviços + nota | **A** (ou T enquanto não houver o cálculo) |
| Regulamento 5/6 — aviso e 15 dias antes de suspender | notificação e prazo | o selo cai na hora pelo gatilho | **A** |
| Regulamento 5 — painel de requisitos | status de cada requisito no Profiler | parcial | **A** |
| Termos 9.6 — acionar a Garantia | em até 7 dias da aprovação, pela plataforma, com evidências | não há botão nem fluxo | **A** (botão em Meus Serviços por 7 dias após aprovar → suporte) |
| Termos 10.3 — adiantamento | por solicitação, com finalidade e valor, autorização a cada vez, comprovação em 5 dias | % fixo na proposta (até 50% ✅), aprovação do cliente (`approveAdvance`) ✅, sem finalidade nem comprovação | **A** (finalidade + botão "pedir comprovante") |
| Termos 5.1 — uma conta por CPF/telefone/e-mail | vedada duplicidade | só o e-mail é único | **A** (índice único em `profiles_private.cpf`/`phone` — conferir duplicados antes) |
| Termos 5 / Privacidade 4.3 — certidão anual | renovação a cada 12 meses, sem guardar o inteiro teor | guarda o arquivo, sem renovação | **A** (aviso de vencimento; apagar o arquivo após a análise) |
| Privacidade 4.2 — selfie | apagada após a aprovação | guardada | **A** (apagar na aprovação). Consentimento biométrico separado só se houver reconhecimento facial — hoje a conferência é humana, então não se aplica |
| Termos 8.5 — seguro RC | obrigatório em elétrica, gás, altura e Reformas | não existe | **A** — afeta o item 4: hoje o prestador pode se dar "Eletricista" sem apólice. Ou **T** até haver o campo |
| Termos 15 — avaliação mútua | cliente e profissional se avaliam | só o cliente avalia | **A** ou **T** ("poderão") — o texto já é facultativo, aceitável |
| Termos 15 — critérios de ranqueamento públicos | página com os critérios | não há | **A** |
| Termos 20.1 — denúncia grave | bloqueio imediato até a análise; decisão em 10 dias úteis | denúncia vai para a fila do suporte, sem bloqueio | **A** (Pontos em Aberto: só quem contratou o denunciado pode denunciar) |
| Termos 12.3 — Empreiteiros | "mediante mensalidade" | gratuito | **T** ("poderá ser cobrada mensalidade") |
| Termos 14.1 — contato no perfil | vedado telefone/e-mail/rede no Profiler, portfólio, propostas | o chat mascara; bio e legendas não | **A** (mesma máscara nos campos do Profiler) |
| Pontos em Aberto — cartão/QR | indicar "profissional autônomo" | não indica | **A** (uma linha no `QrCard`) |
| Privacidade 12 — painel de cookies | painel na plataforma | só há cookies essenciais (sessão, modo app); sem painel | **T** (dizer que só há essenciais) ou **A** |
| Termos 1 — registro do aceite com IP e dispositivo | — | ✅ desta rodada | ✅ |
| Termos 1 — histórico de versões | — | ✅ desta rodada | ✅ |
| Decreto 7.962 — identificação e sumário | — | ✅ desta rodada (falta preencher os dados) | ✅ |
| **Novos desta rodada** | | | |
| Troféus | não mencionados | existem | **T** — sugestão para o advogado, no item 15: "A Plataforma pode exibir no Profiler distintivos de reconhecimento concedidos automaticamente por marcos de atividade (número de Serviços concluídos e tempo de cadastro). Os distintivos não constituem certificação, não se confundem com o Selo FIXly e não geram direito à Garantia FIXly." |
| Adicionar funções | Termos 7: manter Profiler verdadeiro e atualizado | ✅ coberto | **T** só para amarrar o 8.5: "a ativação posterior de categoria de risco depende da comprovação da apólice" |

## Arquivos

- tipografia: `globals.css`, `ui/Button.tsx`, `ui/Badge.tsx`, `ui/ChipSelecao.tsx` (novo)
- itens: `p/[handle]/page.tsx`, `p/[handle]/trofeus/page.tsx` (novo), `trofeus/CardPremiacoes.tsx`,
  `trofeus/EscolherDestaques.tsx` (novos), `prestador/MinhasFuncoes.tsx` + `funcoes.actions.ts` (novos),
  `EmpreiteiroForm`, `SolicitarFlow`, `CardForm`, `Calendario`, `site/Header`
- jurídico: `lib/legal.ts`, `content/legal/v2.ts` (gerado), `components/legal/*`, `app/(app)/legal/*`,
  `SignupForm`, layouts do contratante/prestador (re-aceite), `pay.actions.ts` (aceite na contratação),
  `ServiceDetail` (resumo), `CancelServiceDialog`, `site/Footer`, perfis
- conversor: `scripts/legal/` (LEIA-ME)
