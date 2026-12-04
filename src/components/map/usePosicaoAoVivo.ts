"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type PosicaoAoVivo = { lat: number; lng: number; atualizadoEm: string };

/**
 * CLIENTE: acompanha a posição real do profissional "a caminho" (0044).
 * Lê a última posição e depois escuta o Realtime. O nome do canal leva o
 * `useId()` — dois componentes com o mesmo nome derrubavam um ao outro.
 */
export function usePosicaoAoVivo(requestId: string, ativo: boolean): PosicaoAoVivo | null {
  const [pos, setPos] = useState<PosicaoAoVivo | null>(null);
  const uid = useId();
  const supabase = useState(() => createClient())[0];

  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    supabase
      .from("posicao_ao_vivo")
      .select("lat, lng, atualizado_em")
      .eq("request_id", requestId)
      .maybeSingle()
      .then(({ data }) => {
        if (vivo && data) setPos({ lat: data.lat, lng: data.lng, atualizadoEm: data.atualizado_em });
      });
    const canal = supabase
      .channel(`posicao:${requestId}:${uid}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "posicao_ao_vivo", filter: `request_id=eq.${requestId}` },
        (payload) => {
          if (payload.eventType === "DELETE") return setPos(null);
          const n = payload.new as { lat: number; lng: number; atualizado_em: string };
          setPos({ lat: n.lat, lng: n.lng, atualizadoEm: n.atualizado_em });
        },
      )
      .subscribe();
    return () => {
      vivo = false;
      supabase.removeChannel(canal);
    };
  }, [supabase, requestId, ativo, uid]);

  return ativo ? pos : null;
}

/**
 * PROFISSIONAL: manda a posição, no máximo a cada 15 s ou quando andou 40 m —
 * o bastante para o ponto andar no mapa sem gastar bateria e banco à toa.
 */
export function useEnviarPosicao(requestId: string, providerId: string, ativo: boolean) {
  const ultimo = useRef<{ t: number; lat: number; lng: number } | null>(null);
  const supabase = useState(() => createClient())[0];
  return async (p: { lat: number; lng: number }, precisao?: number) => {
    if (!ativo) return;
    const agora = Date.now();
    const u = ultimo.current;
    if (u) {
      const dLat = (p.lat - u.lat) * 111_000;
      const dLng = (p.lng - u.lng) * 111_000 * Math.cos((p.lat * Math.PI) / 180);
      const metros = Math.hypot(dLat, dLng);
      if (agora - u.t < 15_000 && metros < 40) return;
    }
    ultimo.current = { t: agora, lat: p.lat, lng: p.lng };
    await supabase.from("posicao_ao_vivo").upsert(
      {
        request_id: requestId,
        provider_id: providerId,
        lat: p.lat,
        lng: p.lng,
        precisao_m: precisao ?? null,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: "request_id" },
    );
  };
}
