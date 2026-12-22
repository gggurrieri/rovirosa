import Link from "next/link";
import { BotonAccionRapida } from "@/components/BotonAccionRapida";
import { TituloSeccion } from "@/components/Cobranza";
import { Montos } from "@/components/Montos";
import { type Alerta, formatearDesvio } from "@/lib/combustible";
import type { obtenerResultados } from "@/lib/datos-hoy";
import { esMesFuturo, type Mes, mesAnterior, mesATexto, mesSiguiente, nombreMes } from "@/lib/hoy";
import { destinoSinMandar, type SinMandar, textoSinMandar } from "@/lib/envio-constancia";
import { textoSinIdentificar } from "@/lib/identificacion-auto";
import { type Aviso as AvisoMantenimiento, cuandoToca } from "@/lib/mantenimiento";
import type { Montos as TipoMontos } from "@/lib/tablero";
import { codigoViaje } from "@/lib/formato";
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
        <dl className="mt-2 divide-y divide-borde-suave text-base">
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
      <ul className="divide-y divide-borde rounded-tarjeta bg-superficie shadow-tarjeta">
        {alertas.map((a) => (
          <li key={a.clave}>
            <Link href={`/viajes/${a.viajes[0].id}`} className="block p-4 active:bg-fondo">
              <p className="text-lg font-semibold break-words">{a.quien}</p>
              <p className="text-base text-tinta-2">
                Gastó más de lo esperado en {a.viajes.length} viajes seguidos:{" "}
                {a.viajes.map((v) => `${codigoViaje(v.numero)} (${formatearDesvio(v.desvio)})`).join(", ")}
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
      <ul className="divide-y divide-borde rounded-tarjeta bg-superficie shadow-tarjeta">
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

/** Autos sin patente ni chasis por entregar: una sola fila que lleva a la lista de Viajes filtrada. */
export function AvisoIdentificacion({ total }: { total: number }) {
  if (total === 0) return null;
  return (
    <section aria-label="Autos sin patente ni chasis" className="order-5 flex flex-col gap-2 lg:order-none">
      <TituloSeccion titulo="Patente o chasis" tono="advertencia" />
      <Link href="/viajes?falta=identificacion" className="block rounded-tarjeta bg-superficie p-4 shadow-tarjeta active:bg-fondo">
        <p className="text-lg font-semibold">{textoSinIdentificar(total)}</p>
        <p className="text-base text-tinta-2">Sin eso no se puede entregar.</p>
        <p className="mt-1 text-base font-medium text-primario">Ver cuáles →</p>
      </Link>
    </section>
  );
}

/** Constancias firmadas que el cliente todavía no tiene: una fila que lleva a mandarlas. */
export function AvisoConstancias({ datos }: { datos: SinMandar }) {
  if (datos.total === 0) return null;
  return (
    <section aria-label="Constancias sin mandar" className="order-5 flex flex-col gap-2 lg:order-none">
      <TituloSeccion titulo="Constancias" tono="advertencia" />
      <Link href={destinoSinMandar(datos)} className="block rounded-tarjeta bg-superficie p-4 shadow-tarjeta active:bg-fondo">
        <p className="text-lg font-semibold">{textoSinMandar(datos.total)}</p>
        <p className="text-base text-tinta-2">Las firmaron en la entrega y el cliente todavía no las tiene.</p>
        <p className="mt-1 text-base font-medium text-primario">Mandar →</p>
      </Link>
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
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-exito-suave px-4 py-3 text-base text-exito-tinta"
    >
      <span>
        Viaje {codigoViaje(numero)}: {NOMBRE_ESTADO[hacia as EstadoViaje].toLowerCase()}.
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
