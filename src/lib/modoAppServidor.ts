import "server-only";
import { cookies } from "next/headers";
import { COOKIE_MODO_APP } from "@/lib/modoApp";

/** A tela está sendo aberta dentro do app instalado? (ver lib/modoApp.ts) */
export async function emModoApp(): Promise<boolean> {
  return (await cookies()).get(COOKIE_MODO_APP)?.value === "1";
}
