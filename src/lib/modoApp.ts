/**
 * MODO APP — o Fixly aberto pelo ícone da tela de início.
 *
 * O site e o app usam as mesmas telas, mas o app não pode PARECER site: sem
 * zoom de pinça, sem barra de rolagem, sem cabeçalho com logo e "Sair", com
 * barra de título + voltar e as abas sempre embaixo.
 *
 * Como o servidor sabe que é o app: o ícone abre `/app?origem=app` (perfil do
 * iPhone e manifesto do Android). O proxy grava o cookie abaixo nessa
 * primeira entrada; daí em diante toda tela renderiza já na versão de app,
 * sem piscar a versão de site antes. O app instalado tem cookies próprios
 * (separados do Safari/Chrome), então o site no navegador não é afetado.
 *
 * Reserva: se o cookie faltar mas a tela estiver em tela cheia
 * (`display-mode: standalone`), o <ModoApp/> grava o cookie no cliente.
 */
export const COOKIE_MODO_APP = "fixly_app";
export const MODO_APP_MAX_AGE = 60 * 60 * 24 * 400; // o máximo que os navegadores aceitam

// a leitura no servidor fica em lib/modoAppServidor.ts (este arquivo também vai para o navegador)
