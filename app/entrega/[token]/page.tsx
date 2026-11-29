import type { Metadata } from "next";
import { FormularioEntrega } from "@/components/entrega/FormularioEntrega";
import type { AutoAEntregar } from "@/lib/constancias";
import { formatearFecha } from "@/lib/formato";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";
import { entregarConLink } from "./actions";

export const metadata: Metadata = { title: "Entregas del viaje · TrakRoad", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Viaje = {
  empresa: string;
  numero: number;
  origen: string;
  destino: string;
  fecha_salida: string;
  unidad: string | null;
  chofer: string | null;
  autos: AutoAEntregar[];
};

/** Link de entrega para el chofer: sin usuario, solo su viaje y sin precios ni cobros. */
export default async function EntregaChofer({ params }: PageProps<"/entrega/[token]">) {
  const { token } = await params;
  const viaje = TOKEN_SECRETO.test(token) ? await leer(token) : null;

  if (!viaje) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-6 text-center">
        <p className="text-5xl">🔗</p>
        <h1 className="text-2xl font-bold">Este link de entrega no sirve</h1>
        <p className="text-base text-slate-600">Puede haber vencido, o la oficina lo anuló. Pedile un link nuevo a quien te mandó el viaje.</p>
      </main>
    );
  }

  async function registrar(d: Parameters<typeof entregarConLink>[1]) {
    "use server";
    return entregarConLink(token, d);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-10">
      <header>
        <p className="text-sm font-medium text-slate-500">{viaje.empresa} · TrakRoad</p>
        <h1 className="mt-1 text-2xl font-bold break-words">
          Viaje #{viaje.numero}: {viaje.origen} → {viaje.destino}
        </h1>
        <p className="mt-1 text-base text-slate-600">
          Salió el {formatearFecha(viaje.fecha_salida)}
          {viaje.unidad && ` · ${viaje.unidad}`}
          {viaje.chofer && ` · ${viaje.chofer}`}
        </p>
      </header>
      <p className="rounded-xl bg-sky-50 px-4 py-3 text-base text-sky-900">
        En cada entrega: tocá <strong>Entregar con firma</strong>, cargá nombre y DNI de quien recibe y pedile que firme en la pantalla.
      </p>
      <FormularioEntrega autos={viaje.autos} empresa={viaje.empresa} registrar={registrar} />
    </main>
  );
}

async function leer(token: string): Promise<Viaje | null> {
  const { data, error } = await crearClienteAnonimo().rpc("entrega_por_link", { p_token: token });
  if (error) throw new Error(`No se pudo leer el viaje: ${error.message}`);
  return (data as Viaje | null) ?? null;
}
