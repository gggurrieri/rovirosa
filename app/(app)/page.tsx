import Link from "next/link";
import { BotonAccionRapida } from "@/components/BotonAccionRapida";
import { ListaParaLlamar, ListaParaReclamar } from "@/components/Cobranza";
import { Montos } from "@/components/Montos";
import { Boton } from "@/components/ui";
import { type Alerta, alertasRepetidas, formatearDesvio } from "@/lib/combustible";
import { obtenerItemsSaldo, obtenerSesion } from "@/lib/datos";
import { combustibleDeViajes, umbralesCombustible } from "@/lib/datos-combustible";
import { avisosDeMantenimiento } from "@/lib/datos-mantenimiento";
import { type Aviso as AvisoMantenimiento, cuandoToca } from "@/lib/mantenimiento";
import { agruparPendientes } from "@/lib/cobranza";
import { obtenerCobranza } from "@/lib/datos-cobranza";
import { obtenerResultados, obtenerViajesHoy } from "@/lib/datos-hoy";
import { formatearFecha, hoyEnArgentina, sumarDias } from "@/lib/formato";
import {
  clasificarViajesHoy,
  esMesFuturo,
  type Mes,
  mesAnterior,
  mesATexto,
  mesDe,
  mesDesdeTexto,
  mesSiguiente,
  nombreMes,
  puedeEmpezar,
  type ViajeHoy,
} from "@/lib/hoy";
import { resumenCobros, type Montos as TipoMontos } from "@/lib/tablero";
import { NOMBRE_ESTADO, type EstadoViaje } from "@/lib/viajes";

const tieneMonto = (m: TipoMontos) =>
  Object.values(m).some((v) => (v ?? 0) > 0);

export default async function Inicio({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const hoy = hoyEnArgentina();
  const pedido = mesDesdeTexto(sp.mes);
  const mes: Mes = pedido && !esMesFuturo(pedido, hoy) ? pedido : mesDe(hoy);
  const mesTexto = pedido ? mesATexto(mes) : null;

  const { perfil } = await obtenerSesion();
  const esDueno = perfil?.rol === "dueno";
  const [resultados, items, viajes, cobranza, alertasCombustible, avisosMant] = await Promise.all([
    obtenerResultados(mes),
    obtenerItemsSaldo(),
    obtenerViajesHoy(hoy),
    obtenerCobranza(),
    // Combustible de más en 2 viajes seguidos (últimos 90 días): solo para el dueño
    esDueno
      ? Promise.all([combustibleDeViajes({ desde: sumarDias(hoy, -90), hasta: hoy }), umbralesCombustible()]).then(([v, u]) => alertasRepetidas(v, u))
      : Promise.resolve([] as Alerta[]),
    // Mantenimiento vencido o por vencer: solo para el dueño
    esDueno ? avisosDeMantenimiento(hoy) : Promise.resolve([] as AvisoMantenimiento[]),
  ]);
  // Cobranza escalonada: los recordatorios que tocan hoy (los 3 más atrasados) y las llamadas del dueño.
  const { recordar, llamar } = agruparPendientes(cobranza);
  const { porCobrar, vencido } = resumenCobros(items);
  const { atrasados, enCurso, proximos } = clasificarViajesHoy(viajes, hoy);
  const siguiente = mesSiguiente(mes);
  const mesVacio =
    resultados.viajes === 0 &&
    !tieneMonto(resultados.facturado) &&
    !tieneMonto(resultados.cobrado);

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="empty:hidden lg:col-span-2">
        <AvisoAccion sp={sp} mes={mesTexto} />
      </div>

      {/* Celular: una sola columna en este orden (order-*), con "contents" las dos columnas se
          mezclan: 1) lo que se debe, 2) atrasados y en curso (empezar o terminar un viaje sin
          bajar), 3) el mes, ¿quién está libre? y para reclamar, 4) próximos.
          Computadora: dos columnas como siempre (lg:order-none). */}
      {/* Columna izquierda (en la computadora): cómo va el negocio */}
      <div className="contents lg:flex lg:flex-col lg:gap-5">
        {/* Ahora: lo que se debe hoy. El monto se achica con el ancho de la tarjeta (cqi): en un
            celular angosto o con letra ancha entra igual en un renglón, sin cortar el número. */}
        <section className="order-1 grid grid-cols-2 gap-3 lg:order-none">
          <Link
            href="/cobros?ver=todos"
            className="@container min-w-0 rounded-2xl bg-white p-4 shadow-sm active:bg-slate-50"
          >
            <p className="text-sm font-medium text-slate-600">Por cobrar</p>
            <p className="mt-1 text-[clamp(0.9rem,11.5cqi,1.25rem)] font-bold wrap-anywhere tabular-nums">
              <Montos montos={porCobrar} />
            </p>
          </Link>
          <Link
            href="/cobros?ver=vencidos"
            className={`@container min-w-0 rounded-2xl bg-white p-4 shadow-sm active:bg-slate-50 ${tieneMonto(vencido) ? "border-l-4 border-red-600" : ""}`}
          >
            <p className="text-sm font-medium text-slate-600">Vencido</p>
            <p
              className={`mt-1 text-[clamp(0.9rem,11.5cqi,1.25rem)] font-bold wrap-anywhere tabular-nums ${tieneMonto(vencido) ? "text-red-700" : ""}`}
            >
              <Montos montos={vencido} />
            </p>
          </Link>
        </section>

        {/* Resultados del mes */}
        <section
          className="order-3 rounded-2xl bg-white p-4 shadow-sm lg:order-none"
          aria-label="Resultados del mes"
        >
          <div className="flex items-center justify-between">
            <Link
              href={`/?mes=${mesATexto(mesAnterior(mes))}`}
              aria-label="Mes anterior"
              className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-sky-700 active:bg-slate-100"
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
                className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-sky-700 active:bg-slate-100"
              >
                ›
              </Link>
            )}
          </div>
          {mesVacio ? (
            <p className="py-4 text-center text-base text-slate-600">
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
          <Link href="/metricas" className="mt-3 flex min-h-11 items-center justify-end text-sm font-medium text-sky-700">
            Ver métricas con gráficos →
          </Link>
        </section>

        <Link
          href="/calendario"
          className="order-3 flex min-h-14 items-center justify-between rounded-2xl bg-white px-4 py-3 text-base font-semibold shadow-sm active:bg-slate-50 lg:hidden"
        >
          <span>🚚 ¿Quién está libre?</span>
          <span className="text-sm font-normal text-slate-600">Unidades por día →</span>
        </Link>

        <AlertasCombustible alertas={alertasCombustible} />
        <AvisosMantenimiento avisos={avisosMant} />

        <ListaParaReclamar filas={recordar.slice(0, 3)} total={recordar.length} clase="order-3 lg:order-none" />
        <ListaParaLlamar filas={llamar.slice(0, 3)} total={llamar.length} clase="order-3 lg:order-none" />
      </div>

      {/* Columna derecha (en la computadora): los viajes del día */}
      <div className="contents lg:flex lg:flex-col lg:gap-5">
        {atrasados.length > 0 && (
          <ListaViajes
            titulo={`Atrasados (${atrasados.length})`}
            tono="alerta"
            viajes={atrasados}
            hoy={hoy}
            mes={mesTexto}
            clase="order-2 lg:order-none"
          />
        )}
        <ListaViajes
          titulo={`En curso (${enCurso.length})`}
          vacio="Ningún viaje en la ruta."
          viajes={enCurso}
          hoy={hoy}
          mes={mesTexto}
          // Sin viajes en la ruta, el aviso "Ningún viaje" no ocupa el lugar de arriba
          clase={enCurso.length > 0 ? "order-2 lg:order-none" : "order-4 lg:order-none"}
        />
        <ListaViajes
          titulo={`Próximos 7 días (${proximos.length})`}
          vacio="Sin viajes programados."
          viajes={proximos}
          hoy={hoy}
          mes={mesTexto}
          clase="order-4 lg:order-none"
        />
      </div>
    </div>
  );
}

/** "Gastó de más" en 2 viajes seguidos: un toque lleva al último viaje. */
function AlertasCombustible({ alertas }: { alertas: Alerta[] }) {
  if (alertas.length === 0) return null;
  return (
    <section aria-label="Avisos de combustible" className="order-2 flex flex-col gap-3 lg:order-none">
      <h2 className="text-lg font-semibold text-red-800">⛽ Combustible de más</h2>
      <ul className="flex flex-col gap-3">
        {alertas.map((a) => (
          <li key={a.clave}>
            <Link href={`/viajes/${a.viajes[0].id}`} className="block rounded-2xl border-l-4 border-red-600 bg-white p-4 shadow-sm active:bg-slate-50">
              <p className="text-lg font-semibold break-words">{a.quien}</p>
              <p className="text-base text-slate-700">
                Gastó más de lo esperado en {a.viajes.length} viajes seguidos:{" "}
                {a.viajes.map((v) => `#${v.numero} (${formatearDesvio(v.desvio)})`).join(", ")}
              </p>
              <p className="mt-1 text-sm font-medium text-sky-700">Ver el último viaje →</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Service, VTV, seguro… vencidos o por vencer: un toque lleva a la unidad para registrarlo. */
function AvisosMantenimiento({ avisos }: { avisos: AvisoMantenimiento[] }) {
  if (avisos.length === 0) return null;
  const vencidos = avisos.filter((a) => a.estado.estado === "vencido").length;
  return (
    <section aria-label="Avisos de mantenimiento" className="order-2 flex flex-col gap-3 lg:order-none">
      <h2 className={`text-lg font-semibold ${vencidos > 0 ? "text-red-800" : "text-amber-900"}`}>🔧 Mantenimiento</h2>
      <ul className="flex flex-col gap-3">
        {avisos.slice(0, 4).map((a) => (
          <li key={a.control_id}>
            <Link
              href={`/mantenimiento/${a.unidad_id}`}
              className={`block rounded-2xl border-l-4 bg-white p-4 shadow-sm active:bg-slate-50 ${a.estado.estado === "vencido" ? "border-red-600" : "border-amber-500"}`}
            >
              <p className="text-lg font-semibold break-words">
                {a.control} · {a.unidad}
              </p>
              <p className="text-base text-slate-700">{cuandoToca(a.estado)}</p>
            </Link>
          </li>
        ))}
      </ul>
      {avisos.length > 4 && (
        <Link href="/mantenimiento" className="text-base font-medium text-sky-700">
          Ver los {avisos.length} avisos →
        </Link>
      )}
    </section>
  );
}

function Fila({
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
        <span className="font-medium text-slate-700">{titulo}</span>
        {ayuda && <span className="block text-xs text-slate-600">{ayuda}</span>}
      </dt>
      <dd
        className={`text-right font-semibold tabular-nums ${destacado ? "text-emerald-700" : ""}`}
      >
        {valor}
      </dd>
    </div>
  );
}

function ListaViajes({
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
    <section className={`flex flex-col gap-3 ${clase}`}>
      <h2
        className={`text-lg font-semibold ${tono === "alerta" ? "text-amber-800" : ""}`}
      >
        {tono === "alerta" && "⚠️ "}
        {titulo}
      </h2>
      {viajes.length === 0 ? (
        <p className="rounded-2xl bg-white p-4 text-base text-slate-600 shadow-sm">
          {vacio}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {viajes.map((v) => (
            <li
              key={v.id}
              className={`rounded-2xl bg-white p-4 shadow-sm ${tono === "alerta" ? "border-l-4 border-amber-500" : ""}`}
            >
              <Link href={`/viajes/${v.id}`} className="block">
                <p className="text-sm text-slate-600">
                  <span className="font-semibold text-slate-700">
                    #{v.numero}
                  </span>{" "}
                  ·{" "}
                  {v.fecha_salida === hoy
                    ? "hoy"
                    : formatearFecha(v.fecha_salida)}
                  {tono === "alerta" && " · debía salir y no empezó"}
                </p>
                <p className="mt-1 text-lg font-semibold break-words">
                  {v.origen} → {v.destino}
                </p>
                <p className="text-sm text-slate-600">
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
              <div className="mt-3">
                <Accion viaje={v} hoy={hoy} mes={mes} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Accion({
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
        ✍️ Entregar con firma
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
    <p className="text-sm text-slate-600">
      Sale el {formatearFecha(viaje.fecha_salida)}
    </p>
  );
}

/** Confirmación de la última acción, con Deshacer para un toque equivocado. */
function AvisoAccion({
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
        ✅ Viaje #{numero}: {NOMBRE_ESTADO[hacia as EstadoViaje].toLowerCase()}.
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
