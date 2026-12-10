"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { quadroDoVideo } from "@/lib/videoCapa";

/**
 * Escolher a CAPA de um vídeo já enviado: arrasta até o quadro que quer e
 * "Usar este quadro" — ou manda uma foto qualquer como capa.
 *
 * Grava em `<tabela>.poster_path` (0045), no mesmo bucket `portfolio`, na
 * pasta do dono (a política de Storage já exige isso).
 */
export function VideoCapaPicker({
  tabela,
  itemId,
  videoUrl,
  pasta,
  posterAtual,
  onClose,
  onSaved,
}: {
  tabela: "portfolio_items" | "empreiteiro_items";
  itemId: string;
  videoUrl: string;
  /** pasta no bucket `portfolio` (o id do dono) */
  pasta: string;
  posterAtual: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = useRef(createClient()).current;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fotoRef = useRef<HTMLInputElement | null>(null);
  const [duracao, setDuracao] = useState(0);
  const [t, setT] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function salvar(blob: Blob, ext: string) {
    setBusy(true);
    setError("");
    const path = `${pasta}/capa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const { error: up } = await supabase.storage.from("portfolio").upload(path, blob, { contentType: blob.type || "image/jpeg" });
    if (up) {
      setBusy(false);
      return setError("Não foi possível enviar a capa: " + up.message);
    }
    const { error: e } = await supabase.from(tabela).update({ poster_path: path }).eq("id", itemId);
    if (e) {
      await supabase.storage.from("portfolio").remove([path]);
      setBusy(false);
      return setError(e.message);
    }
    if (posterAtual) await supabase.storage.from("portfolio").remove([posterAtual]);
    setBusy(false);
    onSaved();
    onClose();
  }

  async function usarQuadro() {
    const v = videoRef.current;
    if (!v) return;
    try {
      await salvar(await quadroDoVideo(v), "jpg");
    } catch {
      setError("Este navegador não conseguiu ler o quadro. Envie uma foto como capa.");
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" onClick={onClose}>
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Escolher capa do vídeo"
      >
        <div className="flex items-center justify-between mb-3">
          <p className="font-semibold text-ink">Capa do vídeo</p>
          <button onClick={onClose} aria-label="Fechar" className="p-1.5 rounded-lg hover:bg-black/[0.04]">
            <X className="h-5 w-5 text-gray" />
          </button>
        </div>

        <video
          ref={videoRef}
          src={videoUrl}
          crossOrigin="anonymous"
          muted
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration || 0;
            setDuracao(d);
            const ini = Math.min(1, d / 2);
            e.currentTarget.currentTime = ini;
            setT(ini);
          }}
          onError={() => setError("Não foi possível abrir o vídeo neste navegador. Envie uma foto como capa.")}
          className="w-full max-h-[50vh] rounded-xl bg-black object-contain"
        />

        <input
          type="range"
          min={0}
          max={duracao || 0}
          step={0.05}
          value={t}
          disabled={!duracao}
          onChange={(e) => {
            const v = Number(e.target.value);
            setT(v);
            if (videoRef.current) videoRef.current.currentTime = v;
          }}
          className="w-full mt-4 accent-[#ffc107]"
          aria-label="Quadro da capa"
        />
        <p className="text-xs text-gray-light text-center">Arraste até a imagem que deve aparecer antes do play.</p>

        {error && <p className="text-sm text-danger mt-3">{error}</p>}

        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <Button fullWidth loading={busy} disabled={!duracao} onClick={usarQuadro}>
            Usar este quadro
          </Button>
          <Button fullWidth variant="outline" disabled={busy} onClick={() => fotoRef.current?.click()}>
            <ImagePlus className="h-4 w-4" /> Enviar uma foto
          </Button>
          <input
            ref={fotoRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) salvar(f, (f.name.split(".").pop() || "jpg").toLowerCase());
            }}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
