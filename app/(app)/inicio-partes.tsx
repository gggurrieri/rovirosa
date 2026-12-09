import Link from "next/link";
import { BotonAccionRapida } from "@/components/BotonAccionRapida";
import { TituloSeccion } from "@/components/Cobranza";
import { Montos } from "@/components/Montos";
import { Boton } from "@/components/ui";
import { type Alerta, formatearDesvio } from "@/lib/combustible";
import type { obtenerResultados } from "@/lib/datos-hoy";
import { formatearFecha } from "@/lib/formato";
import { esMesFuturo, type Mes, mesAnterior, mesATexto, mesSiguiente, nombreMes, puedeEmpezar, type ViajeHoy } from "@/lib/hoy";
import { type Aviso as AvisoMantenimiento, cuandoToca } from "@/lib/mantenimiento";
import type { Montos as TipoMontos } from "@/lib/tablero";
import { NOMBRE_ESTADO, type EstadoViaje } from "@/lib/viajes";

/** Piezas de Inicio que comparten la versión de siempre y la nueva (InicioNuevo, solo soporte). */

export type Resultados = Awaited<ReturnType<typeof obtenerResultados>>;

export const tieneMonto = (m: TipoMontos) => Object.values(m).some((v) => (v ?? 0) > 0);

/** Facturado, cobrado y recuperado de un mes, con flechas para ir a otros meses. */
export function ResultadosMes({ mes, hoy, resultados, clase = "" }: { mes: Mes; hoy: string; resultados: Resultados; clase?: string }) {
  const siguiente = mesSiguiente(mes);
  const mesVacio = resultados.viajes === 0 && !tieneMonto(resultados.facturado) && !tieneMonto(resultados.cobrado);
  return (
    <section
      className={`rounded-tarjeta bg-superficie p-4 shadow-tarjeta ${clase}`}
      aria-label="Resultados del mes"
    >
      <div className="flex items-center justify-between">
        <Link
          href={`/?mes=${mesATexto(mesAnterior(mes))}`}
          aria-label="Mes anterior"
          className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-primario active:bg-fondo"
        >
          ‹
        </Link>
        <h2 className="text-lg font-semibold">{nombreMes(mes)}</h2>
        {esMesFuturo(siguiente, hoy) ? (
          <span className="h-11 w-11" />
        ) : (
          <Link
            href={`/?mes=${mesATexto(siguiente)}`}
            aria-label="Mes siguiente"
            className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-primario active:bg-fondo"
          >
            ›
          </Link>
        )}
      </div>
      {mesVacio ? (
        <p className="py-3 text-center text-base text-tinta-3">
          Sin viajes este mes.
        </p>
      ) : (
        <dl className="mt-2 divide-y divide-slate-100 text-base">
          <Fila
            titulo="Facturado"
            valor={<Montos montos={resultados.facturado} />}
          />
          <Fila
            titulo="Cobrado"
            valor={<Montos montos={resultados.cobrado} />}
          />
          <Fila
            titulo="Recuperado"
            ayuda="Cobrado de autos que ya estaban vencidos"
            valor={<Montos montos={resultados.recuperado} />}
            destacado={tieneMonto(resultados.recuperado)}
          />
          <Fila titulo="Viajes" valor={resultados.viajes} />
        </dl>
      )}
      <Link href="/metricas" className="mt-1 flex min-h-toque items-center justify-end text-sm font-medium text-primario">
        Ver métricas →
      </Link>
    </section>
  );
}

/** "Gastó de más" en 2 viajes seguidos: un toque lleva al último viaje. */
export function AlertasCombustible({ alertas }: { alertas: Alerta[] }) {
  if (alertas.length === 0) return null;
  return (
    <section aria-label="Avisos de combustible" className="order-4 flex flex-col gap-2 lg:order-none">
      <TituloSeccion titulo="Combustible de más" tono="peligro" />
      <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
        {alertas.map((a) => (
          <li key={a.clave}>
            <Link href={`/viajes/${a.viajes[0].id}`} className="block p-4 active:bg-fondo">
              <p className="text-lg font-semibold break-words">{a.quien}</p>
              <p className="text-base text-tinta-2">
                Gastó más de lo esperado en {a.viajes.length} viajes seguidos:{" "}
                {a.viajes.map((v) => `#${v.numero} (${formatearDesvio(v.desvio)})`).join(", ")}
              </p>
              <p className="mt-1 text-sm font-medium text-primario">Ver el último viaje →</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Service, VTV, seguro… vencidos o por vencer: un toque lleva a la unidad para registrarlo. */
export function AvisosMantenimiento({ avisos }: { avisos: AvisoMantenimiento[] }) {
  if (avisos.length === 0) return null;
  const vencidos = avisos.filter((a) => a.estado.estado === "vencido").length;
  return (
    <section aria-label="Avisos de mantenimiento" className="order-4 flex flex-col gap-2 lg:order-none">
      <TituloSeccion titulo="Mantenimiento" tono={vencidos > 0 ? "peligro" : "advertencia"} />
      <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
        {avisos.slice(0, 4).map((a) => (
          <li key={a.control_id}>
            <Link href={`/mantenimiento/${a.unidad_id}`} className="block p-4 active:bg-fondo">
              <p className="text-lg font-semibold break-words">
                {a.control} · {a.unidad}
              </p>
              <p className={`text-base font-medium ${a.estado.estado === "vencido" ? "text-peligro" : "text-advertencia-fuerte"}`}>{cuandoToca(a.estado)}</p>
            </Link>
          </li>
        ))}
      </ul>
      {avisos.length > 4 && (
        <Link href="/mantenimiento" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
          Ver los {avisos.length} avisos →
        </Link>
      )}
    </section>
  );
}

export function Fila({
  titulo,
  valor,
  ayuda,
  destacado,
}: {
  titulo: string;
  valor: React.ReactNode;
  ayuda?: string;
  destacado?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt>
        <span className="font-medium text-tinta-2">{titulo}</span>
        {ayuda && <span className="block text-xs text-tinta-3">{ayuda}</span>}
      </dt>
      <dd
        className={`text-right font-semibold tabular-nums ${destacado ? "text-exito" : ""}`}
      >
        {valor}
      </dd>
    </div>
  );
}

export function ListaViajes({
  titulo,
  viajes,
  hoy,
  mes,
  vacio,
  tono,
  clase = "",
}: {
  titulo: string;
  viajes: ViajeHoy[];
  hoy: string;
  mes: string | null;
  vacio?: string;
  tono?: "alerta";
  clase?: string;
}) {
  return (
    <section className={`flex flex-col gap-2 ${clase}`}>
      <TituloSeccion titulo={titulo} cantidad={viajes.length} tono={tono === "alerta" ? "advertencia" : undefined} />
      {viajes.length === 0 ? (
        <p className="rounded-tarjeta bg-superficie p-4 text-base text-tinta-3 shadow-tarjeta">{vacio}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
          {viajes.map((v) => (
            <li key={v.id} className="p-4">
              <Link href={`/viajes/${v.id}`} className="block">
                <p className="text-sm text-tinta-3">
                  <span className="font-semibold text-tinta-2">#{v.numero}</span> · {v.fecha_salida === hoy ? "hoy" : formatearFecha(v.fecha_salida)}
                  {tono === "alerta" && <span className="font-medium text-advertencia-fuerte"> · debía salir y no empezó</span>}
                </p>
                <p className="mt-0.5 text-lg font-semibold break-words">
                  {v.origen} → {v.destino}
                </p>
                <p className="text-sm text-tinta-3">
                  {[
                    v.unidad,
                    v.chofer,
                    v.entregados > 0
                      ? `${v.entregados} de ${v.autos} ${v.autos === 1 ? "entregado" : "entregados"}`
                      : `${v.autos} ${v.autos === 1 ? "auto" : "autos"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </Link>
              <div className="mt-3 empty:hidden">
                <Accion viaje={v} hoy={hoy} mes={mes} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Accion({
  viaje,
  hoy,
  mes,
}: {
  viaje: ViajeHoy;
  hoy: string;
  mes: string | null;
}) {
  const comun = {
    viajeId: viaje.id,
    numero: viaje.numero,
    desde: viaje.estado,
    mes,
  };
  // Terminar = entregar con firma: cada entrega deja su constancia (sin firma: en el viaje, "Otras opciones").
  if (viaje.estado === "en_viaje")
    return (
      <Boton href={`/viajes/${viaje.id}/entregar`} tamano="accion" ancho>
        Entregar con firma
      </Boton>
    );
  if (viaje.estado === "en_retiro")
    return (
      <BotonAccionRapida {...comun} hacia="en_viaje" texto="Empezó el viaje" />
    );
  if (puedeEmpezar(viaje, hoy))
    return (
      <BotonAccionRapida {...comun} hacia="en_viaje" texto="Empezó el viaje" />
    );
  return (
    <p className="text-sm text-tinta-3">
      Sale el {formatearFecha(viaje.fecha_salida)}
    </p>
  );
}

/** Confirmación de la última acción, con Deshacer para un toque equivocado. */
export function AvisoAccion({
  sp,
  mes,
}: {
  sp: Record<string, string | string[] | undefined>;
  mes: string | null;
}) {
  const { hecho, n, desde, hacia } = sp;
  if (
    typeof hecho !== "string" ||
    typeof desde !== "string" ||
    typeof hacia !== "string" ||
    !(hacia in NOMBRE_ESTADO)
  ) {
    return null;
  }
  const numero = Number(n);
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-base text-emerald-900"
    >
      <span>
        Viaje #{numero}: {NOMBRE_ESTADO[hacia as EstadoViaje].toLowerCase()}.
      </span>
      <BotonAccionRapida
        viajeId={hecho}
        numero={numero}
        desde={hacia}
        hacia={desde}
        mes={mes}
        texto="Deshacer"
        variante="link"
      />
    </div>
  );
}
