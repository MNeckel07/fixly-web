/**
 * CAPA DO VÍDEO (Fixly 15, pág. 1: "importante deixar a pessoa escolher a capa
 * do vídeo, ou o vídeo já mostrar alguma imagem").
 *
 * Tira um quadro do vídeo num `<canvas>` e devolve JPEG. Roda no navegador:
 *  • no ENVIO, a partir do arquivo local (blob:, sem CORS) — toda capa nasce
 *    sozinha, no segundo 1;
 *  • na TROCA, a partir do vídeo já no Storage — funciona porque o Supabase
 *    responde `Access-Control-Allow-Origin: *` e o vídeo é aberto com
 *    `crossOrigin="anonymous"` (sem isso o canvas fica "sujo" e o toBlob falha).
 */
export function quadroDoVideo(video: HTMLVideoElement, larguraMax = 1080): Promise<Blob> {
  const escala = Math.min(1, larguraMax / (video.videoWidth || larguraMax));
  const w = Math.max(1, Math.round((video.videoWidth || 640) * escala));
  const h = Math.max(1, Math.round((video.videoHeight || 360) * escala));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas indisponível"));
  ctx.drawImage(video, 0, 0, w, h);
  return new Promise((ok, erro) =>
    canvas.toBlob((b) => (b ? ok(b) : erro(new Error("Não foi possível gerar a capa"))), "image/jpeg", 0.82),
  );
}

/** Capa automática de um arquivo recém-escolhido (segundo 1, ou o meio se o vídeo for mais curto). */
export async function capaDoArquivo(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise<void>((ok, erro) => {
      video.onloadedmetadata = () => ok();
      video.onerror = () => erro(new Error("vídeo ilegível"));
      setTimeout(() => erro(new Error("tempo esgotado")), 15_000);
    });
    const alvo = Math.min(1, (video.duration || 2) / 2);
    await new Promise<void>((ok, erro) => {
      video.onseeked = () => ok();
      video.currentTime = alvo;
      setTimeout(() => erro(new Error("tempo esgotado")), 15_000);
    });
    return await quadroDoVideo(video);
  } catch {
    // formato que o navegador não decodifica (ex.: HEVC no Chrome/Windows):
    // o vídeo sobe sem capa e a pessoa pode enviar uma foto como capa depois
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Content-Type para o Storage. `.mov` do iPhone com H.264 toca em qualquer
 * navegador quando servido como mp4; como `video/quicktime`, o Firefox e
 * alguns Android recusam.
 */
export function tipoDoVideo(file: File): string {
  return file.type === "video/quicktime" ? "video/mp4" : file.type || "video/mp4";
}
