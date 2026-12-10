/*
 * Service worker do app instalável do Fixly.
 *
 * De propósito, NÃO guarda páginas nem dados: o sistema tem login, preços e
 * pagamentos — mostrar uma versão velha de qualquer tela seria pior que não
 * mostrar nada. A única coisa guardada é a tela "sem conexão", para o app
 * aberto pelo ícone não cair na página de erro do navegador.
 */
const CACHE = "fixly-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/app/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return; // o resto segue direto para a rede
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});
