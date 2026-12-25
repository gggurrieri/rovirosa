import Link from "next/link";
import { Tour } from "@/components/tour/Tour";
import { PedidosAsistente } from "@/components/asistente/PedidosAsistente";
import { BotonAccionRapida } from "@/components/BotonAccionRapida";
import { BotonRecordar } from "@/components/BotonRecordar";
import { BotonYaLlame } from "@/components/BotonYaLlame";
import { Montos } from "@/components/Montos";
import { ChipEtapa } from "@/components/Cobranza";
import { Boton } from "@/components/ui";
import { FilaPedidoLugar } from "@/components/pedidos/FilaPedidoLugar";
import type { PedidoOficina } from "@/lib/salidas";
import type { Alerta } from "@/lib/combustible";
import { type FilaCobranza, linkLlamada } from "@/lib/cobranza";
import { codigoViaje, formatearFecha } from "@/lib/formato";
import { type Mes, puedeEmpezar, type ViajeHoy } from "@/lib/hoy";
import { type Bloque, fechaLarga, horaEnArgentina, nombreDePila, ordenarBloques, saludo } from "@/lib/inicio";
import type { Aviso as AvisoMantenimiento } from "@/lib/mantenimiento";
import type { Montos as TipoMontos } from "@/lib/tablero";
import type { PrimerosPasos as DatosPrimerosPasos } from "@/lib/primeros-pasos";
import { PrimerosPasos } from "./PrimerosPasos";
import type { SinMandar } from "@/lib/envio-constancia";
import { AlertasCombustible, AvisoAccion, AvisoConstancias, AvisoIdentificacion, AvisosMantenimiento, type Resultados, ResultadosMes, tieneMonto } from "./inicio-partes";

/**
 * Inicio responde dos preguntas: «¿qué tengo que hacer hoy?» (lo que necesita atención y los
 * viajes) y «¿cómo estoy de plata?» (lo que te deben y lo vencido). El resumen del mes queda
 * debajo de la plata; lo recuperado vive ahí, una sola vez. El asistente se abre con el botón
 * flotante (y sus pedidos, en el prototipo, salen arriba).
 */
export function InicioNuevo({
  nombre,
  hoy,
  mes,
  mesTexto,
  sp,
  resultados,
  porCobrar,
  vencido,
  atrasados,
  enCurso,
  proximos,
  recordar,
  llamar,
  alertasCombustible,
  avisosMant,
  sinIdentificar,
  sinMandar = { total: 0, viajes: [] },
  pedidosLugar = [],
  reservasCargar = [],
  asistente,
  rol,
  conFirma,
  primerosPasos,
}: {
  nombre: string;
  hoy: string;
  mes: Mes;
  mesTexto: string | null;
  sp: Record<string, string | string[] | undefined>;
  resultados: Resultados;
  porCobrar: TipoMontos;
  vencido: TipoMontos;
  atrasados: ViajeHoy[];
  enCurso: ViajeHoy[];
  proximos: ViajeHoy[];
  recordar: FilaCobranza[];
  llamar: FilaCobranza[];
  alertasCombustible: Alerta[];
  avisosMant: AvisoMantenimiento[];
  /** Autos sin patente ni chasis por entregar (0 si el rol no ve la operación). */
  sinIdentificar: number;
  /** Constancias firmadas sin mandarle al cliente (total 0 si el rol no ve la operación). */
  sinMandar?: SinMandar;
  /** Pedidos de lugar esperando respuesta (próximas salidas; dueño y administración). */
  pedidosLugar?: PedidoOficina[];
  /** Reservas aprobadas con autos por cargar (administración). */
  reservasCargar?: PedidoOficina[];
  asistente: "prototipo" | "beta" | "ia" | null;
  rol: "dueno" | "administrativo" | "chofer" | null | undefined;
  /** Entrega con firma prendida: «Entregar» va a firmar; si no, al viaje. */
  conFirma: boolean;
  /** «Empezá a usar TrakRoad»; null = sin tarjeta. */
  primerosPasos: DatosPrimerosPasos | null;
}) {
  const salenHoy = proximos.filter((v) => v.fecha_salida === hoy).length;
  const pila = nombreDePila(nombre);
  const nadaPendiente = atrasados.length + recordar.length + llamar.length + alertasCombustible.length + avisosMant.length + sinIdentificar + sinMandar.total + pedidosLugar.length + reservasCargar.length === 0;
  // Orden inteligente en el celular (docs/inicio-orden-inteligente.md); en la compu, dos columnas fijas.
  const { orden, paraHoy } = ordenarBloques({
    rol,
    hoy,
    atrasados: atrasados.length,
    enCurso,
    salenHoy,
    cobranza: recordar.length + llamar.length,
    hayAtencion: !nadaPendiente,
    proximos: proximos.length,
  });
  const lugar = (b: Bloque) => `${ORDEN[orden.indexOf(b)]} lg:order-none`;

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-x-8 lg:gap-y-6">
      <header className="flex flex-col gap-4 lg:col-span-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 break-words">
          <h1 className="text-2xl font-bold text-balance">
            {saludo(horaEnArgentina())}
            {pila && `, ${pila}`}
          </h1>
          <p className="text-base text-tinta-3">{fechaLarga(hoy)}</p>
          </div>
          <Tour id="inicio" />
        </div>
        {/* Los atrasados ya encabezan «Necesita tu atención»: acá no se repiten. */}
        <nav aria-label="Tu día" className="grid grid-cols-3 divide-x divide-borde rounded-tarjeta bg-superficie shadow-tarjeta">
          <Numero href="#proximos" valor={salenHoy} texto={salenHoy === 1 ? "sale hoy" : "salen hoy"} />
          <Numero href="#en-curso" valor={enCurso.length} texto="en viaje" />
          <Numero href="#proximos" valor={proximos.length} texto="esta semana" />
        </nav>
      </header>

      <div className="empty:hidden lg:col-span-2">
        <AvisoAccion sp={sp} mes={mesTexto} />
      </div>
      {/* Al final, en los dos anchos: es para cuando hay tiempo y nunca empuja lo urgente del día. */}
      {primerosPasos && (
        <div className="order-last lg:col-span-2">
          <PrimerosPasos datos={primerosPasos} />
        </div>
      )}
      {asistente === "prototipo" && (
        <div className="empty:hidden lg:col-span-2">
          <PedidosAsistente compacto />
        </div>
      )}

      {/* Celular: el orden lo elige ordenarBloques (lo urgente del día arriba). Compu: lo que hay que
          hacer en la columna ancha (izquierda); la plata y el mes, a la derecha. */}
      <div className="contents lg:flex lg:flex-col lg:gap-6">
        <section id="atencion" aria-labelledby="titulo-atencion" className={`${lugar("atencion")} flex scroll-mt-20 flex-col gap-3`}>
          <h2 id="titulo-atencion" className="text-lg font-semibold">
            Necesita tu atención
            {paraHoy === "atencion" && <ParaHoy />}
          </h2>
          {nadaPendiente ? (
            <p className="rounded-tarjeta bg-exito-suave px-4 py-3 text-base font-medium text-exito-fuerte">Todo al día: no hay viajes atrasados ni cobros para reclamar.</p>
          ) : (
            <>
              {atrasados.length > 0 && (
                <Filas titulo="Viajes que no salieron" cantidad={atrasados.length}>
                  {atrasados.map((v) => (
                    <FilaViaje key={v.id} v={v} hoy={hoy} detalle={`${v.unidad ?? "Sin unidad"} · debía salir el ${formatearFecha(v.fecha_salida)}`} alerta>
                      <BotonAccionRapida viajeId={v.id} numero={v.numero} desde={v.estado} mes={mesTexto} hacia="en_viaje" texto="Empezó" clase={CLASE_ACCION} />
                      <Link href={`/viajes/${v.id}/editar`} className="flex min-h-toque items-center px-2 text-base font-medium text-primario">
                        Reprogramar
                      </Link>
                    </FilaViaje>
                  ))}
                </Filas>
              )}
              {pedidosLugar.length > 0 && (
                <Filas titulo="Pedidos de lugar" cantidad={pedidosLugar.length} mas={pedidosLugar.length > 3 ? `Ver los ${pedidosLugar.length} pedidos →` : undefined} masHref="/pedidos">
                  {pedidosLugar.slice(0, 3).map((p) => (
                    <FilaPedidoLugar key={p.id} p={p} hoy={hoy} modo="pendiente" />
                  ))}
                </Filas>
              )}
              {reservasCargar.length > 0 && (
                <Filas titulo="Reservas para cargar" cantidad={reservasCargar.length} mas={reservasCargar.length > 3 ? `Ver las ${reservasCargar.length} reservas →` : undefined} masHref="/pedidos?ver=cargar">
                  {reservasCargar.slice(0, 3).map((p) => (
                    <FilaPedidoLugar key={p.id} p={p} hoy={hoy} modo="cargar" />
                  ))}
                </Filas>
              )}
              {recordar.length > 0 && (
                <Filas titulo="Para reclamar por WhatsApp" cantidad={recordar.length} mas={recordar.length > 3 ? `Ver los ${recordar.length} en Cobros →` : undefined}>
                  {recordar.slice(0, 3).map((f) => (
                    <FilaCobro key={f.cliente_id} f={f}>
                      <BotonRecordar clienteId={f.cliente_id} contenido="Recordar" clase={CLASE_WHATSAPP} />
                    </FilaCobro>
                  ))}
                </Filas>
              )}
              {llamar.length > 0 && (
                <Filas titulo="Para que llames vos" cantidad={llamar.length} mas={llamar.length > 3 ? `Ver los ${llamar.length} en Cobros →` : undefined}>
                  {llamar.slice(0, 3).map((f) => {
                    const tel = linkLlamada(f.whatsapp);
                    return (
                      <FilaCobro key={f.cliente_id} f={f}>
                        {tel ? (
                          <a href={tel} className={CLASE_ACCION}>
                            Llamar
                          </a>
                        ) : (
                          <Link href={`/clientes/${f.cliente_id}#contacto`} className="flex min-h-toque items-center px-2 text-base font-medium text-primario">
                            Cargar teléfono
                          </Link>
                        )}
                        <BotonYaLlame clienteId={f.cliente_id} />
                      </FilaCobro>
                    );
                  })}
                </Filas>
              )}
              <AlertasCombustible alertas={alertasCombustible} />
              <AvisosMantenimiento avisos={avisosMant} />
              <AvisoIdentificacion total={sinIdentificar} />
              <AvisoConstancias datos={sinMandar} />
            </>
          )}
        </section>

        <section id="en-curso" aria-label="En viaje" className={`${lugar("enViaje")} scroll-mt-20`}>
          <Filas principal titulo="En viaje" cantidad={enCurso.length} vacio="Ningún viaje en la ruta." paraHoy={paraHoy === "enViaje"}>
            {enCurso.map((v) => (
              <FilaViaje key={v.id} v={v} hoy={hoy} detalle={detalleViaje(v)}>
                <AccionCompacta v={v} hoy={hoy} mes={mesTexto} conFirma={conFirma} />
              </FilaViaje>
            ))}
          </Filas>
        </section>

        <section id="proximos" aria-label="Próximos 7 días" className={`${lugar("proximos")} scroll-mt-20`}>
          <Filas
            principal
            titulo="Próximos 7 días"
            cantidad={proximos.length}
            paraHoy={paraHoy === "proximos"}
            vacio={
              <>
                Sin viajes programados.{" "}
                <Link href="/viajes/nuevo" className="inline-flex min-h-toque items-center font-medium text-primario">
                  Cargá un viaje →
                </Link>
              </>
            }
          >
            {proximos.map((v) => (
              <FilaViaje key={v.id} v={v} hoy={hoy} detalle={detalleViaje(v)}>
                {puedeEmpezar(v, hoy) && <AccionCompacta v={v} hoy={hoy} mes={mesTexto} conFirma={conFirma} />}
              </FilaViaje>
            ))}
          </Filas>
        </section>

        <Link
          href="/calendario"
          className={`${lugar("libre")} flex min-h-14 items-center justify-between rounded-tarjeta bg-superficie px-4 py-3 text-base font-semibold shadow-tarjeta active:bg-fondo lg:hidden`}
        >
          <span>¿Quién está libre?</span>
          <span className="text-sm font-medium text-primario">Unidades por día →</span>
        </Link>
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-6">
        <Plata clase={lugar("plata")} porCobrar={porCobrar} vencido={vencido} />
        <ResultadosMes mes={mes} hoy={hoy} resultados={resultados} clase={lugar("mes")} />
      </div>
    </div>
  );
}

/** Clases literales (Tailwind solo genera las que ve escritas). */
const ORDEN = ["order-1", "order-2", "order-3", "order-4", "order-5", "order-6"];

/** Marca el bloque que subió por algo de hoy, para que el cambio de orden no parezca un error. */
function ParaHoy() {
  return <span className="ml-2 inline-block rounded-full bg-primario-suave px-2 py-0.5 align-middle text-xs font-semibold text-primario-fuerte">Para hoy</span>;
}

const CLASE_ACCION =
  "flex min-h-toque items-center rounded-control bg-primario px-4 text-base font-semibold text-sobre-color active:bg-primario-fuerte disabled:opacity-60";

function Numero({ href, valor, texto }: { href: string; valor: number; texto: string }) {
  return (
    <a href={href} className="flex min-h-18 flex-col items-center justify-center px-2 py-3 text-center active:bg-fondo">
      <span className="text-2xl leading-none font-bold text-tinta tabular-nums">{valor}</span>
      <span className="mt-1 text-sm text-tinta-3">{texto}</span>
    </a>
  );
}

/**
 * La plata en una mirada: cuánto te deben (grande) y cuánto de eso ya está vencido. Lo recuperado
 * va en el resumen del mes, para no mostrar dos veces el mismo número ni un «$ 0» gigante.
 */
function Plata({ clase, porCobrar, vencido }: { clase: string; porCobrar: TipoMontos; vencido: TipoMontos }) {
  return (
    <section aria-label="Plata" className={`${clase} divide-y divide-borde-suave rounded-tarjeta bg-superficie shadow-tarjeta`}>
      <Link href="/cobros?ver=todos" className="@container flex min-w-0 flex-col px-4 pt-4 pb-3 active:bg-fondo">
        <span className="text-base font-medium text-tinta-2">Por cobrar</span>
        <span data-monto className="block text-[clamp(1.25rem,12cqi,2rem)] leading-tight font-bold wrap-anywhere tabular-nums">
          <Montos montos={porCobrar} />
        </span>
        <span className="mt-1 text-sm font-medium text-primario">Ver quién debe →</span>
      </Link>
      <FilaPlata href="/cobros?ver=vencidos" titulo="Vencido" montos={vencido} color={tieneMonto(vencido) ? "text-peligro" : undefined} />
    </section>
  );
}

function FilaPlata({ href, titulo, montos, color = "" }: { href: string; titulo: string; montos: TipoMontos; color?: string }) {
  return (
    <Link href={href} className="flex min-h-toque min-w-0 items-center justify-between gap-3 px-4 py-2.5 active:bg-fondo">
      <span className="text-base text-tinta-2">{titulo}</span>
      <span className="flex min-w-0 items-center gap-2">
        <span data-monto className={`text-lg font-semibold wrap-anywhere tabular-nums ${color}`}>
          <Montos montos={montos} />
        </span>
        <span aria-hidden="true" className="text-tinta-3">
          ›
        </span>
      </span>
    </Link>
  );
}

const CLASE_WHATSAPP =
  "flex min-h-toque items-center rounded-control bg-exito px-4 text-base font-semibold text-sobre-color active:bg-exito-fuerte disabled:opacity-60";

/** Un cliente que debe: nombre, cuánto y desde cuándo, y a la derecha su acción. */
function FilaCobro({ f, children }: { f: FilaCobranza; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-44">
        <Link href={`/clientes/${f.cliente_id}`} className="inline-flex min-h-toque items-center text-base font-semibold break-words">
          {f.nombre}
        </Link>
        <p className="text-base font-semibold text-peligro tabular-nums">
          <Montos montos={f.saldo} />
        </p>
        <p className="flex flex-wrap items-center gap-2 text-sm text-tinta-3">
          {/* El recordatorio que toca (1.º o 2.º); en «Para que llames vos» ya lo dice el título */}
          {f.etapa < 3 && <ChipEtapa etapa={f.etapa} />}
          <span>debe desde hace {f.dias} días</span>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </li>
  );
}

function Filas({
  titulo,
  cantidad,
  vacio,
  mas,
  masHref = "/cobros",
  principal = false,
  paraHoy = false,
  children,
}: {
  titulo: string;
  cantidad: number;
  vacio?: React.ReactNode;
  paraHoy?: boolean;
  mas?: string;
  /** A dónde lleva «Ver los N …» (de entrada, Cobros). */
  masHref?: string;
  /** Título de sección (h2, como «Necesita tu atención») o de un grupo dentro de ella (h3). */
  principal?: boolean;
  children: React.ReactNode;
}) {
  const Titulo = principal ? "h2" : "h3";
  // Los grupos de «Necesita tu atención» llevan nombre (lectores de pantalla y pruebas); las
  // secciones principales ya lo tienen afuera.
  const Caja = principal ? "div" : "section";
  return (
    <Caja aria-label={principal ? undefined : titulo} className="flex flex-col gap-2">
      <Titulo className={principal ? "text-lg font-semibold" : "text-base font-semibold text-tinta-2"}>
        {titulo} <span className="font-normal text-tinta-3">({cantidad})</span>
        {paraHoy && <ParaHoy />}
      </Titulo>
      {cantidad === 0 ? (
        <p className="rounded-tarjeta bg-superficie px-4 py-3 text-base text-tinta-3 shadow-tarjeta">{vacio}</p>
      ) : (
        <ul className="divide-y divide-borde-suave rounded-tarjeta bg-superficie shadow-tarjeta">{children}</ul>
      )}
      {mas && (
        <Link href={masHref} className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
          {mas}
        </Link>
      )}
    </Caja>
  );
}

/** Una fila por viaje: ruta y detalle (un toque abre el viaje) y, a la derecha o abajo, su acción. */
function FilaViaje({ v, hoy, detalle, alerta = false, children }: { v: ViajeHoy; hoy: string; detalle: string; alerta?: boolean; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
      <Link href={`/viajes/${v.id}`} className="min-w-0 flex-1 basis-48">
        <p className="text-base font-semibold break-words">
          {v.origen} → {v.destino}
        </p>
        <p className={`text-sm ${alerta ? "font-medium text-advertencia-fuerte" : "text-tinta-3"}`}>
          {codigoViaje(v.numero)} · {alerta ? detalle : `${v.fecha_salida === hoy ? "hoy" : formatearFecha(v.fecha_salida)} · ${detalle}`}
        </p>
      </Link>
      {children && <div className="flex shrink-0 items-center gap-1 empty:hidden">{children}</div>}
    </li>
  );
}

function detalleViaje(v: ViajeHoy): string {
  return [
    v.unidad,
    v.entregados > 0 ? `${v.entregados} de ${v.autos} ${v.autos === 1 ? "entregado" : "entregados"}` : `${v.autos} ${v.autos === 1 ? "auto" : "autos"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function AccionCompacta({ v, hoy, mes, conFirma }: { v: ViajeHoy; hoy: string; mes: string | null; conFirma: boolean }) {
  if (v.estado === "en_viaje")
    return (
      <Boton href={conFirma ? `/viajes/${v.id}/entregar` : `/viajes/${v.id}`} tamano="compacto">
        Entregar
      </Boton>
    );
  if (v.estado === "en_retiro" || puedeEmpezar(v, hoy))
    return <BotonAccionRapida viajeId={v.id} numero={v.numero} desde={v.estado} mes={mes} hacia="en_viaje" texto="Empezó" clase={CLASE_ACCION} />;
  return null;
}
