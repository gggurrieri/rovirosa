import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Bloqueo } from "@/components/Bloqueo";
import { destinoSeguro } from "@/lib/bloqueo";
import { obtenerSesion } from "@/lib/datos";
import { scriptDesafio } from "@/lib/desafio-llave";
import { configSupabase } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Desbloquear · TrakRoad" };

/**
 * A dónde manda el servidor cuando venció el tiempo sin uso (por ejemplo, si alguien escribe
 * una dirección en un celular bloqueado). Pide Face ID y vuelve a donde se quería ir.
 */
export default async function Desbloquear({ searchParams }: PageProps<"/desbloquear">) {
  const { userId, perfil } = await obtenerSesion();
  if (!perfil) redirect("/");
  const { volver } = await searchParams;
  const { url, anonKey } = configSupabase();
  return (
    <>
      {/* Pide ya el desafío de la llave, sin esperar a que cargue el resto (Face ID sale antes). */}
      <script dangerouslySetInnerHTML={{ __html: scriptDesafio(url, anonKey, false) }} />
      <Bloqueo userId={userId} minutos={perfil.bloqueo_minutos} volver={destinoSeguro(typeof volver === "string" ? volver : null)} />
    </>
  );
}
