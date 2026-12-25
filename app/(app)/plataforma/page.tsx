import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Columnas } from "@/components/graficos/Columnas";
import { Aviso, Chip, EncabezadoPagina, Tarjeta, type TonoChip } from "@/components/ui";
import { obtenerAdopcion, obtenerAsistente, obtenerAyuda, obtenerAvisos, obtenerFunciones, obtenerRegistroAvisos, obtenerPreguntasBeta, obtenerSalud, obtenerAsistenteIA } from "@/lib/datos-plataforma";
import { formatearFecha, formatearPlata } from "@/lib/formato";
import { type EmpresaResumida, type Montos, type Semaforo, nombreSemana, resumirAdopcion } from "@/lib/plataforma";
import { resumirSalud } from "@/lib/salud";
import { Asistente } from "./Asistente";
import { AyudaPublica } from "./AyudaPublica";
import { AsistenteBeta } from "./AsistenteBeta";
import { AsistenteIA } from "./AsistenteIA";
import { Avisos } from "./Avisos";
import { Funciones } from "./Funciones";
import { Salud } from "./Salud";
import { SelectorEmpresa } from "./SelectorEmpresa";

export const metadata: Metadata = { title: "Backoffice · TrakRoad" };

const VISTAS = [
  { clave: "empresas", texto: "Empresas" },
  { clave: "funciones", texto: "Funciones" },
  { clave: "avisos", texto: "Avisos" },
  { clave: "salud", texto: "Salud" },
  { clave: "asistente", texto: "Asistente" },
] as const;
type Vista = (typeof VISTAS)[number]["clave"];

const SEMAFORO: Record<Semaforo, { tono: TonoChip; texto: string; acento: "peligro" | "advertencia" | "exito" | "ninguno" }> = {
  rojo: { tono: "peligro", texto: "Necesita atención", acento: "peligro" },
  amarillo: { tono: "advertencia", texto: "A mirar", acento: "advertencia" },
  verde: { tono: "exito", texto: "En uso", acento: "exito" },
  nueva: { tono: "info", texto: "Recién empieza", acento: "ninguno" },
  prueba: { tono: "neutro", texto: "De prueba", acento: "ninguno" },
};

// Paleta de Métricas (azul y naranja: se distinguen también con daltonismo)
const AZUL = "#257de0";
const NARANJA = "#f47230";

/** "$ 1.250.000" y, si hay, "US$ 300" abajo. Sin nada: "$ 0". */
function Plata({ m }: { m: Montos }) {
  const hay = (["ARS", "USD"] as const).filter((k) => (m[k] ?? 0) > 0);
  if (!hay.length) return <>{formatearPlata(0)}</>;
  return (
    <>
      {hay.map((k, i) => (
        <span key={k} className={i ? "block text-base font-semibold text-tinta-2" : "block"}>
          {formatearPlata(m[k] ?? 0, k)}
        </span>
      ))}
    </>
  );
}

function ultimoIngreso(ultimo: string | null, hoy: string) {
  if (!ultimo) return "Nunca";
  return ultimo === hoy ? "Hoy" : formatearFecha(ultimo);
}

/**
 * Backoffice: para quien administra TrakRoad (no aparece en el menú de las empresas). Pestañas:
 *  · Empresas: ¿cada empresa usa la herramienta? Uso por persona, carga, plata recuperada y alertas.
 *  · Funciones: prender y apagar funcionalidades por empresa o para todas.
 *  · Avisos: mensajes para los usuarios de todas las empresas o de una, con inicio y fin.
 *  · Salud: ¿la plataforma anda? · Asistente: qué se pregunta (medición y beta).
 * Todo exige soporte que entró con Face ID (lo controla la base).
 */
export default async function Plataforma({ searchParams }: PageProps<"/plataforma">) {
  await exigirApp();
  const sp = await searchParams;
  const vista: Vista = VISTAS.find((v) => v.clave === sp.vista)?.clave ?? "empresas";
  const [adopcion, salud] = await Promise.all([obtenerAdopcion(), obtenerSalud()]);
  if (!adopcion) notFound();
  if (adopcion === "requiere_llave") {
    return (
      <div className="flex flex-col gap-5 lg:max-w-xl">
        <EncabezadoPagina titulo="Backoffice" />
        <Aviso tono="advertencia">El backoffice muestra todas las empresas: para verlo, entrá con Face ID (o tu huella), no con la contraseña.</Aviso>
        <p className="text-base text-tinta-2">
          Cerrá sesión y entrá con Face ID. Si todavía no lo activaste en este equipo, hacelo en{" "}
          <Link href="/mas/seguridad" className="font-semibold text-primario underline">
            Más → Face ID y bloqueo
          </Link>
          .
        </p>
      </div>
    );
  }
  const empresas = resumirAdopcion(adopcion);
  const pedida = typeof sp.empresa === "string" ? sp.empresa : undefined;
  const encontrada = empresas.find((e) => e.id === pedida);
  const elegida = encontrada ?? empresas[0];
  const saludOk = salud && salud !== "requiere_llave" ? salud : null;
  const alertaSalud = saludOk ? resumirSalud(saludOk).estado !== "bien" : false;
  const [funciones, avisos, registroAvisos, asistente, preguntas, ayuda, asistenteIA] = await Promise.all([
    vista === "funciones" ? obtenerFunciones() : null,
    vista === "avisos" ? obtenerAvisos() : null,
    vista === "avisos" ? obtenerRegistroAvisos() : null,
    vista === "asistente" ? obtenerAsistente() : null,
    vista === "asistente" && elegida ? obtenerPreguntasBeta(elegida.id) : null,
    vista === "asistente" ? obtenerAyuda() : null,
    vista === "asistente" ? obtenerAsistenteIA() : null,
  ]);

  return (
    <div className="flex flex-col gap-5">
      <EncabezadoPagina titulo="Backoffice" />
      <nav aria-label="Secciones del backoffice" className="-mt-2 flex border-b border-borde lg:gap-2">
        {VISTAS.map((v) => (
          <Link
            key={v.clave}
            href={v.clave === "empresas" ? "/plataforma" : `/plataforma?vista=${v.clave}`}
            aria-current={v.clave === vista ? "page" : undefined}
            className={`flex min-h-toque flex-1 items-center justify-center gap-1 border-b-2 px-1 text-sm font-medium sm:text-base lg:flex-none lg:px-3 ${
              v.clave === vista ? "border-primario text-primario" : "border-transparent text-tinta-2"
            }`}
          >
            {v.texto}
            {v.clave === "salud" && alertaSalud && (
              <span className="text-peligro" title="Hay un problema">
                ●<span className="sr-only"> (hay un problema)</span>
              </span>
            )}
          </Link>
        ))}
      </nav>

      {vista === "funciones" && (funciones ? <Funciones f={funciones} elegida={pedida} /> : <Tarjeta>No pudimos leer las funcionalidades.</Tarjeta>)}

      {vista === "avisos" &&
        (avisos ? (
          <Avisos avisos={avisos} registro={registroAvisos ?? []} empresas={empresas.map((e) => ({ id: e.id, nombre: e.nombre }))} ahora={new Date()} />
        ) : (
          <Tarjeta>No pudimos leer los avisos.</Tarjeta>
        ))}

      {vista === "salud" && (saludOk ? <Salud s={saludOk} /> : <Tarjeta>No pudimos leer la salud de la plataforma.</Tarjeta>)}

      {vista === "asistente" && (
        <>
          {asistente && <Asistente a={asistente} />}
          {ayuda && <AyudaPublica a={ayuda} />}
          {elegida && (
            <>
              <SelectorEmpresa empresas={empresas} elegida={elegida.id} vista="asistente" />
              {asistenteIA && <AsistenteIA key={elegida.id} a={asistenteIA} elegida={{ id: elegida.id, nombre: elegida.nombre }} />}
              {preguntas && <AsistenteBeta key={elegida.id} empresa={elegida.id} nombre={elegida.nombre} p={preguntas} />}
            </>
          )}
        </>
      )}

      {vista === "empresas" && (
        <p className="-mt-2 text-base text-tinta-2">¿Las empresas usan TrakRoad? Los ingresos de soporte (admins de la plataforma) no cuentan como uso.</p>
      )}
      {vista !== "empresas" ? null : empresas.length === 0 ? (
        <Tarjeta>Todavía no hay empresas.</Tarjeta>
      ) : (
        <>
          {pedida && !encontrada && <Aviso tono="advertencia">No encontramos esa empresa: te mostramos la que más atención necesita.</Aviso>}
          <nav aria-label="Empresas" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {empresas.map((e) => (
              <TarjetaEmpresa key={e.id} e={e} elegida={e.id === elegida.id} />
            ))}
          </nav>
          <Detalle e={elegida} hoy={adopcion.hoy} semanas={adopcion.semanas} />
        </>
      )}
    </div>
  );
}

function TarjetaEmpresa({ e, elegida }: { e: EmpresaResumida; elegida: boolean }) {
  const s = SEMAFORO[e.semaforo];
  const graves = e.alertas.filter((a) => a.gravedad === "grave").length;
  return (
    <Tarjeta
      href={`/plataforma?empresa=${e.id}`}
      acento={s.acento}
      aria-current={elegida ? "true" : undefined}
      className={elegida ? "ring-2 ring-primario" : ""}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 text-lg font-semibold break-words">{e.nombre}</h2>
        <Chip tono={s.tono}>{s.texto}</Chip>
      </div>
      <p className="mt-1 text-base text-tinta-2">
        {e.semaforo === "prueba"
          ? "No cuenta como uso"
          : e.alertas.length === 0
          ? "Sin alertas"
          : `${e.alertas.length} ${e.alertas.length === 1 ? "alerta" : "alertas"}${graves ? ` (${graves} ${graves === 1 ? "grave" : "graves"})` : ""}`}
      </p>
      <p className="text-sm text-tinta-3 tabular-nums">
        Últimas 4 semanas: {e.viajes4} {e.viajes4 === 1 ? "viaje" : "viajes"} · {e.cobros4} {e.cobros4 === 1 ? "cobro" : "cobros"}
      </p>
    </Tarjeta>
  );
}

function Detalle({ e, hoy, semanas }: { e: EmpresaResumida; hoy: string; semanas: string[] }) {
  const nombres = semanas.map(nombreSemana);
  const sinCarga = e.semanas.every((s) => s.viajes + s.autos + s.cobros + s.recordatorios === 0);
  // En una empresa de prueba lo recuperado no es plata real: no se destaca.
  const prueba = e.semaforo === "prueba";
  return (
    <section aria-label={`Detalle de ${e.nombre}`} className="flex flex-col gap-4">
      <h2 className="text-xl font-bold break-words">{e.nombre}</h2>

      <div className="flex flex-col gap-2" aria-label="Alertas">
        {e.semaforo === "prueba" ? (
          <Aviso tono="info">Empresa de prueba: no genera alertas ni aparece en el resumen diario de Telegram.</Aviso>
        ) : e.alertas.length === 0 ? (
          <Aviso tono="exito">Sin alertas: la empresa usa la app.</Aviso>
        ) : (
          e.alertas.map((a) => (
            <Aviso key={a.clave} tono={a.gravedad === "grave" ? "error" : "advertencia"}>
              {a.texto}
            </Aviso>
          ))
        )}
      </div>

      <section aria-label="Resumen" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Dato titulo="Recuperado este mes" nota="Cobrado de autos que ya estaban vencidos" destacado={!prueba}>
          <Plata m={e.recuperadoMes} />
        </Dato>
        <Dato titulo="Recuperado en total" nota="Todo lo cobrado de autos que ya estaban vencidos">
          <Plata m={e.recuperadoTotal} />
        </Dato>
        <Dato titulo="Vencido hoy" nota={`${e.vencidos[2]} ${e.vencidos[2] === 1 ? "auto" : "autos"} (hace 2 semanas: ${e.vencidos[0]})`}>
          <Plata m={e.vencido} />
        </Dato>
        <Dato
          titulo="Días de cobro"
          nota={e.cobradosPct === null ? "Sin entregas en 90 días" : `${e.cobradosPct} % de lo entregado en 90 días ya está cobrado`}
        >
          {e.diasCobro90 === null ? "—" : `${e.diasCobro90} ${e.diasCobro90 === 1 ? "día" : "días"}`}
        </Dato>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <Tarjeta relleno="amplio">
          <h3 className="text-lg font-semibold">Quién la usa</h3>
          <p className="text-sm text-tinta-3">
            Días que entró cada persona (por rol: el tablero no muestra nombres).
            {e.soporte > 0 && ` No cuenta ${e.soporte === 1 ? "1 usuario" : `${e.soporte} usuarios`} de soporte.`}
          </p>
          {e.personas.length === 0 ? (
            <p className="mt-3 text-base text-tinta-2">Nadie de la empresa tiene usuario todavía.</p>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-borde">
              {e.personas.map((p) => (
                <li key={p.clave} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-base font-semibold break-words">{p.nombre}</p>
                    <p className="text-sm text-tinta-2">Último ingreso: {ultimoIngreso(p.ultimo, hoy)}</p>
                  </div>
                  <p className="text-sm text-tinta-2 tabular-nums">
                    {p.dias7} de los últimos 7 días · {p.dias30} de los últimos 30 · {p.llave ? "con Face ID" : "sin Face ID"}
                  </p>
                  <Semanas valores={p.porSemana} nombres={nombres} />
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta relleno="amplio">
          <h3 className="text-lg font-semibold">Activación</h3>
          <p className="text-sm text-tinta-3">Los pasos para que la empresa use TrakRoad de verdad.</p>
          <ol className="mt-3 flex flex-col gap-2">
            {e.embudo.map((paso) => (
              <li key={paso.clave} className="flex items-start gap-3 text-base">
                <span aria-hidden="true" className={paso.hecho ? "text-exito" : "text-tinta-3"}>
                  {paso.hecho ? "✓" : "○"}
                </span>
                <span className={paso.hecho ? "" : "text-tinta-2"}>
                  {paso.texto}
                  <span className="sr-only">{paso.hecho ? ": hecho" : ": pendiente"}</span>
                  {paso.hecho && paso.fecha && <span className="text-sm text-tinta-3"> · {formatearFecha(paso.fecha)}</span>}
                </span>
              </li>
            ))}
          </ol>
        </Tarjeta>
      </div>

      <Tarjeta relleno="amplio">
        <h3 className="text-lg font-semibold">Carga por semana</h3>
        <p className="mb-3 text-sm text-tinta-3">Viajes y cobros que cargó la empresa en la app cada semana (de lunes a domingo). No cuenta lo que cargó soporte.</p>
        {sinCarga ? (
          <p className="text-base text-tinta-2">Todavía no cargó viajes, cobros ni recordatorios en las últimas 8 semanas.</p>
        ) : (
          <>
            <Columnas
              categorias={nombres}
              series={[
                { nombre: "Viajes", color: AZUL, valores: e.semanas.map((s) => s.viajes) },
                { nombre: "Cobros", color: NARANJA, valores: e.semanas.map((s) => s.cobros) },
              ]}
              formatoEje={(n) => String(n)}
              formatoValor={(n) => String(n)}
              etiqueta="Viajes y cobros cargados por semana, últimas 8 semanas"
              cadaEtiqueta={2}
            />
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="text-tinta-3">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Semana del</th>
                    <th className="py-1 pr-3 text-right font-medium">Viajes</th>
                    <th className="hidden py-1 pr-3 text-right font-medium sm:table-cell">Autos</th>
                    <th className="py-1 pr-3 text-right font-medium">Cobros</th>
                    <th className="py-1 text-right font-medium">Recordatorios</th>
                  </tr>
                </thead>
                <tbody>
                  {e.semanas.map((s, i) => (
                    <tr key={semanas[i]} className="border-t border-borde">
                      <td className="py-1 pr-3">{nombres[i]}</td>
                      <td className="py-1 pr-3 text-right">{s.viajes}</td>
                      <td className="hidden py-1 pr-3 text-right sm:table-cell">{s.autos}</td>
                      <td className="py-1 pr-3 text-right">{s.cobros}</td>
                      <td className="py-1 text-right">{s.recordatorios}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Tarjeta>

      <p className="text-sm text-tinta-3">
        <Link href={`/plataforma?empresa=${e.id}`} className="underline">
          Actualizar
        </Link>{" "}
        · Empresa creada el {formatearFecha(e.creada)}.
      </p>
    </section>
  );
}

function Dato({ titulo, nota, destacado, children }: { titulo: string; nota?: string; destacado?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 rounded-tarjeta p-4 shadow-tarjeta ${destacado ? "bg-primario text-sobre-color" : "bg-superficie"}`}>
      <p className={`text-sm font-medium ${destacado ? "text-sobre-color/90" : "text-tinta-2"}`}>{titulo}</p>
      <div className="text-xl font-bold break-words tabular-nums">{children}</div>
      {nota && <p className={`text-sm ${destacado ? "text-sobre-color/90" : "text-tinta-3"}`}>{nota}</p>}
    </div>
  );
}

/** Una celdita por semana: más oscura cuantos más días entró (0 a 7). */
function Semanas({ valores, nombres }: { valores: number[]; nombres: string[] }) {
  const tono = (n: number) => (n === 0 ? "bg-apagado" : n <= 2 ? "bg-primario/40" : n <= 4 ? "bg-primario/70" : "bg-primario");
  return (
    <div className="flex flex-col gap-1">
      <ol className="flex gap-1" aria-label="Días de uso por semana">
        {valores.map((n, i) => (
          <li key={nombres[i]} title={`Semana del ${nombres[i]}: ${n} ${n === 1 ? "día" : "días"}`} className={`h-6 flex-1 rounded ${tono(n)}`}>
            <span className="sr-only">
              Semana del {nombres[i]}: {n} {n === 1 ? "día" : "días"}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex justify-between text-xs text-tinta-3" aria-hidden="true">
        <span>{nombres[0]}</span>
        <span>Esta semana</span>
      </div>
    </div>
  );
}
