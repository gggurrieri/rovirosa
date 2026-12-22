import type { Metadata } from "next";
import { FormularioEntrega } from "@/components/entrega/FormularioEntrega";
import { ColaFotos } from "@/components/entrega/fotos/ColaFotos";
import { RetiroAutos } from "@/components/entrega/fotos/RetiroAutos";
import { type GastoChofer, GastosChofer } from "@/components/gastos/GastosChofer";
import { type AutoAEntregar, textoSalida } from "@/lib/constancias";
import { codigoViaje, hoyEnArgentina } from "@/lib/formato";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";
import { fotosHabilitadas } from "@/lib/supabase/servicio";
import { anularGastoConLink, entregarConLink, fotoConLink, gastoConLink, retirarConLink } from "./actions";

export const metadata: Metadata = { title: "Viaje del chofer · TrakRoad", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Viaje = {
  empresa: string;
  numero: number;
  origen: string;
  destino: string;
  fecha_salida: string;
  unidad: string | null;
  chofer: string | null;
  /** null: ya no quedan autos por entregar (no se muestran direcciones ni contactos). */
  autos: AutoAEntregar[] | null;
  gastos: GastoChofer[];
  hoy: string;
  /** Monedas extranjeras con cotización (solo los códigos). */
  monedas?: string[];
  /** La empresa pide frente, trasera y tablero al retirar y al entregar. */
  fotos_obligatorias?: boolean;
};

/** Link del chofer: sin usuario, solo su viaje y sin precios ni cobros. Entregas con firma y gastos. */
export default async function EntregaChofer({ params }: PageProps<"/entrega/[token]">) {
  const { token } = await params;
  const [viaje, activas] = TOKEN_SECRETO.test(token) ? await Promise.all([leer(token), funcionesDelLink(token)]) : [null, new Set<string>()];

  if (!viaje) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-6 text-center">
        <p className="text-5xl">🔗</p>
        <h1 className="text-2xl font-bold">Este link del viaje no sirve</h1>
        <p className="text-base text-tinta-3">Puede haber vencido, o la oficina lo anuló. Pedile un link nuevo a quien te mandó el viaje.</p>
      </main>
    );
  }

  async function registrar(d: Parameters<typeof entregarConLink>[1]) {
    "use server";
    return entregarConLink(token, d);
  }
  async function registrarGasto(d: Parameters<typeof gastoConLink>[1]) {
    "use server";
    return gastoConLink(token, d);
  }
  async function anularGasto(id: string) {
    "use server";
    return anularGastoConLink(token, id);
  }
  async function subirFoto(f: FormData) {
    "use server";
    return fotoConLink(token, f);
  }
  async function retirar(item: string, ubicacion: unknown, identificacion?: { dominio: string; chasis: string }) {
    "use server";
    return retirarConLink(token, item, ubicacion, identificacion);
  }

  // Sin la clave de Storage en el servidor no se pueden subir fotos: el link sigue como antes.
  const conFotos = fotosHabilitadas() && activas.has("fotos");
  // Lo que la empresa tiene apagado en el backoffice no aparece (la base tampoco lo deja guardar).
  const conEntregas = activas.has("constancia");
  const conGastos = activas.has("gastos");
  const obligatorias = viaje.fotos_obligatorias ?? false;
  const iniciales = (viaje.autos ?? []).flatMap((a) => (a.fotos ?? []).map((f) => ({ ...f, item: a.item_id })));

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-10">
      <header>
        <p className="text-sm font-medium text-tinta-3">{viaje.empresa} · TrakRoad</p>
        <h1 className="mt-1 text-2xl font-bold break-words">
          Viaje {codigoViaje(viaje.numero)}: {viaje.origen} → {viaje.destino}
        </h1>
        <p className="mt-1 text-base text-tinta-3">
          {textoSalida(viaje.fecha_salida, hoyEnArgentina())}
          {viaje.unidad && ` · ${viaje.unidad}`}
          {viaje.chofer && ` · ${viaje.chofer}`}
        </p>
      </header>
      {!conEntregas && !conGastos && (
        <p className="rounded-2xl bg-superficie p-5 text-base text-tinta-3 shadow-sm">Por ahora no hay nada para cargar en este link. Si tenés que avisar algo, hablá con la oficina.</p>
      )}
      {!conEntregas ? null : viaje.autos?.some((a) => !a.entregado) ? (
        <ColaFotos link={token.slice(0, 16)} subir={subirFoto} iniciales={conFotos ? iniciales : []}>
          {conFotos && <RetiroAutos autos={viaje.autos} empresa={viaje.empresa} obligatorias={obligatorias} retirar={retirar} />}
          <p className="rounded-xl bg-primario-suave px-4 py-3 text-base text-primario-fuerte">
            En cada entrega: tocá <strong>Entregar con firma</strong>, {conFotos ? "sacale las fotos al auto, " : ""}cargá nombre y DNI de quien recibe y pedile que firme en la pantalla.
          </p>
          <FormularioEntrega autos={viaje.autos} empresa={viaje.empresa} registrar={registrar} fotos={conFotos ? { obligatorias } : undefined} />
        </ColaFotos>
      ) : (
        <p className="rounded-2xl bg-superficie p-5 text-center text-lg font-semibold shadow-sm">🎉 Todos los autos de este viaje están entregados.</p>
      )}
      {conGastos && (
      <GastosChofer
        gastos={viaje.gastos}
        hoy={viaje.hoy}
        salida={viaje.fecha_salida}
        registrar={registrarGasto}
        anular={anularGasto}
        claveBorrador={`gasto-sin-mandar-${token.slice(0, 16)}`}
        monedas={viaje.monedas ?? []}
      />
      )}
    </main>
  );
}

/** Qué funcionalidades tiene prendidas la empresa del link. Si la consulta falla, se muestra todo (la base igual decide al guardar). */
async function funcionesDelLink(token: string): Promise<Set<string>> {
  const { data, error } = await crearClienteAnonimo().rpc("funciones_por_link", { p_token: token });
  if (error || !Array.isArray(data)) return new Set(["constancia", "fotos", "gastos"]);
  return new Set(data as string[]);
}

async function leer(token: string): Promise<Viaje | null> {
  const { data, error } = await crearClienteAnonimo().rpc("chofer_por_link", { p_token: token });
  if (error) throw new Error(`No se pudo leer el viaje: ${error.message}`);
  return (data as Viaje | null) ?? null;
}
