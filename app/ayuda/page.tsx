import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Aviso } from "@/components/ui";
import { MarcoAyuda } from "@/components/ayuda/MarcoAyuda";
import { conDesde, desdeValido, temaPorClave } from "@/lib/ayuda";
import { destinoSeguro } from "@/lib/bloqueo";

export const metadata: Metadata = { title: "Ayuda para entrar · TrakRoad", robots: { index: false, follow: false } };

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * «Ayuda para entrar»: pública, sin sesión y sin leerla (quien llega desde el bloqueo tiene sesión
 * y no tiene que ir a Inicio). No pide ni muestra datos. La lista no se mide: solo el tema abierto.
 */
export default async function PaginaAyuda({ searchParams }: PageProps<"/ayuda">) {
  const p = await searchParams;
  const desde = desdeValido(uno(p.desde));
  const volver = desde === "desbloquear" && uno(p.volver) ? destinoSeguro(uno(p.volver)) : null;
  const tema = uno(p.tema);
  if (tema && temaPorClave(tema)) redirect(conDesde(`/ayuda/${tema}`, desde, volver));
  return (
    <MarcoAyuda
      actual={null}
      desde={desde}
      volver={volver}
      aviso={
        uno(p.noexiste) || tema ? (
          <Aviso tono="advertencia">Ese tema no existe. Elegí uno de la lista.</Aviso>
        ) : uno(p.otro) ? (
          <Aviso tono="info">Elegí otro tema. Si ninguno te sirve, probá con «Olvidé mi contraseña»: casi siempre lo resuelve.</Aviso>
        ) : null
      }
    >
      <div>
        <p className="hidden rounded-tarjeta border-2 border-dashed border-borde px-6 py-16 text-center text-lg text-tinta-3 lg:block">
          👈 Elegí un tema de la lista.
        </p>
      </div>
    </MarcoAyuda>
  );
}
