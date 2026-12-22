import Link from "next/link";
import { costosDelMes } from "@/lib/costos-fijos";
import { leerCostosFijos } from "@/lib/datos-costos-fijos";
import { ajustesGanancia, gananciaDeViajes, mantenimientosDelPeriodo } from "@/lib/datos-ganancia";
import { codigoViaje, formatearPlata } from "@/lib/formato";
import { formatearMargen, gananciaPorMes, menosRentables, porUnidad, textoCostoChofer } from "@/lib/ganancia";
import { nombreMes } from "@/lib/metricas";

const finDeMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};
const plata = (n: number) => formatearPlata(n);
const conSigno = (n: number) => <span className={n < 0 ? "text-peligro" : ""}>{formatearPlata(n)}</span>;

/** Ganancia real: por mes (con mantenimiento y costos fijos), por unidad y los viajes que menos dejaron. */
export async function Ganancia({ meses, esDueno }: { meses: string[]; esDueno: boolean }) {
  const desde = `${meses[0]}-01`;
  const hasta = finDeMes(meses[meses.length - 1]);
  const ajustes = await ajustesGanancia();
  const [filas, mantenimientos, costosFijos] = await Promise.all([
    gananciaDeViajes({ desde, hasta }, ajustes),
    mantenimientosDelPeriodo(desde, hasta),
    leerCostosFijos(),
  ]);
  const porMes = gananciaPorMes(filas, mantenimientos, meses, (mes) => costosDelMes(costosFijos, mes, ajustes.cotizacionUsd));
  const actual = porMes[porMes.length - 1];
  const delMes = filas.filter((f) => f.fecha_salida.slice(0, 7) === actual.mes);
  const unidades = porUnidad(delMes);
  const peores = menosRentables(delMes, 5);
  const mesTexto = nombreMes(actual.mes, true).split(" ")[0];

  return (
    <section aria-label="Ganancia" className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold">Ganancia</h2>
        <p className="text-base text-tinta-3">
          Precio de los autos − gastos del viaje − chofer − mantenimiento − costos fijos. Los viajes cuentan en el mes en que salieron.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="col-span-2 min-w-0 rounded-2xl bg-superficie p-4 shadow-sm lg:col-span-2">
          <p className="text-sm font-medium text-tinta-3">
            {actual.provisorios > 0 || actual.costos_fijos_sin_cotizacion > 0 ? "Ganancia provisoria" : "Ganancia"} de {mesTexto}
          </p>
          <p className={`mt-1 text-3xl font-bold wrap-anywhere tabular-nums ${actual.ganancia < 0 ? "text-peligro" : ""}`}>{plata(actual.ganancia)}</p>
          <p className="mt-1 text-sm text-tinta-3">
            {actual.viajes === 0
              ? "Todavía no salió ningún viaje este mes."
              : `${actual.viajes} ${actual.viajes === 1 ? "viaje" : "viajes"} · margen ${formatearMargen(actual.margen)}`}
          </p>
          {actual.provisorios > 0 && (
            <p className="mt-2 rounded-xl bg-advertencia-suave px-3 py-2 text-sm font-medium text-advertencia-tinta">
              ⚠️ {actual.provisorios} {actual.provisorios === 1 ? "viaje tiene" : "viajes tienen"} datos incompletos (sin entregar, sin combustible cargado o con gastos sin revisar): el número
              puede cambiar.
            </p>
          )}
          {actual.costos_fijos_sin_cotizacion > 0 && (
            <p className="mt-2 rounded-xl bg-advertencia-suave px-3 py-2 text-sm font-medium text-advertencia-tinta">
              ⚠️ Hay costos fijos en dólares sin sumar porque falta la{" "}
              <Link href="/gastos/cotizaciones" className="underline underline-offset-4">
                cotización del dólar
              </Link>
              .
            </p>
          )}
          {costosFijos.length === 0 && (
            <p className="mt-2 rounded-xl bg-primario-tenue px-3 py-2 text-sm font-medium text-primario-tinta">
              Falta descontar los costos fijos (seguro, patente, GPS…).{" "}
              <Link href="/gastos/costos-fijos" className="inline-flex min-h-toque items-center underline underline-offset-4">
                Cargá tus costos fijos
              </Link>{" "}
              para ver la ganancia real.
            </p>
          )}
        </div>
        <Dato titulo="Gastos de viaje" valor={plata(actual.gastos)} nota={`Chofer: ${plata(actual.chofer)}`} />
        <Dato titulo="Mantenimiento" valor={plata(actual.mantenimiento)} nota="Service, cubiertas y demás del mes" />
        <Dato titulo="Costos fijos" valor={plata(actual.costos_fijos)} nota="Seguro, patente y demás del mes" href="/gastos/costos-fijos" className="col-span-2 lg:col-span-1" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <Tarjeta titulo="Ganancia por mes" ayuda="En rojo, los meses con pérdida.">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="text-tinta-3">
                <tr>
                  <th scope="col" className="py-1 font-medium">Mes</th>
                  <th scope="col" className="py-1 text-right font-medium">Precio</th>
                  <th scope="col" className="py-1 text-right font-medium">Costos</th>
                  <th scope="col" className="py-1 text-right font-medium">Ganancia</th>
                  <th scope="col" className="py-1 text-right font-medium">Margen</th>
                </tr>
              </thead>
              <tbody>
                {porMes.map((m) => (
                  <tr key={m.mes} className="border-t border-borde-suave">
                    <td className="py-2 capitalize">
                      {nombreMes(m.mes)}
                      {(m.provisorios > 0 || m.costos_fijos_sin_cotizacion > 0) && <span title="Con datos incompletos"> *</span>}
                    </td>
                    <td className="py-2 text-right">{plata(m.ingresos)}</td>
                    <td className="py-2 text-right">{plata(m.gastos + m.chofer + m.mantenimiento + m.costos_fijos)}</td>
                    <td className="py-2 text-right font-semibold">{conSigno(m.ganancia)}</td>
                    <td className="py-2 text-right">{formatearMargen(m.margen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {porMes.some((m) => m.provisorios > 0 || m.costos_fijos_sin_cotizacion > 0) && (
            <p className="text-xs text-tinta-3">* Provisoria: hay viajes con datos incompletos o costos en dólares sin cotización.</p>
          )}
        </Tarjeta>

        <Tarjeta titulo={`Por unidad en ${mesTexto}`} ayuda="Ganancia de los viajes de cada unidad (sin mantenimiento ni costos fijos).">
          {unidades.length === 0 ? (
            <p className="text-base text-tinta-3">Sin viajes este mes.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {unidades.map((u) => (
                <li key={u.unidad_id ?? "sin"} className="flex items-baseline justify-between gap-3 border-t border-borde-suave pt-2 first:border-0 first:pt-0">
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{u.unidad}</span>
                    <span className="block text-xs text-tinta-3">
                      {u.viajes} {u.viajes === 1 ? "viaje" : "viajes"} · margen {formatearMargen(u.margen)}
                      {u.provisorios > 0 && ` · ${u.provisorios} provisorio${u.provisorios === 1 ? "" : "s"}`}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{conSigno(u.ganancia)}</span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo="Los que menos dejaron" ayuda={`Viajes de ${mesTexto} con datos completos, el peor margen primero. Tocá uno para ver el detalle.`}>
          {peores.length === 0 ? (
            <p className="text-base text-tinta-3">Todavía no hay viajes de este mes con datos completos (entregados, con combustible y gastos revisados).</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {peores.map((v) => (
                <li key={v.viaje_id}>
                  <Link href={`/viajes/${v.viaje_id}`} className="flex min-h-toque items-center justify-between gap-3 rounded-lg active:bg-superficie-2">
                    <span className="min-w-0">
                      <span className="block font-medium break-words">
                        {codigoViaje(v.numero)} · {v.origen} → {v.destino}
                      </span>
                      <span className="block text-xs text-tinta-3">
                        {v.unidad ?? "Sin unidad"} · margen {formatearMargen(v.margen)}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{conSigno(v.ganancia)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo="Cómo se calcula" ayuda="Para que el número no engañe.">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-tinta-2">
            <li>Precio: lo que vale cada auto del viaje; si se canceló, solo la seña que quedó.</li>
            <li>Dólares: a la cotización de hoy{ajustes.cotizacionUsd ? ` (${formatearPlata(Math.round(ajustes.cotizacionUsd * 100))})` : ", que todavía no está cargada"}.</li>
            <li>Gastos: combustible, peajes, viáticos y otros cargados al viaje, sin los anulados.</li>
            <li>
              Chofer: {textoCostoChofer(ajustes.chofer)}
              {esDueno && (
                <>
                  {" · "}
                  <Link href="/configuracion/empresa#chofer" className="inline-flex min-h-toque items-center font-medium text-primario underline underline-offset-4">
                    Cambiar
                  </Link>
                </>
              )}
            </li>
            <li>
              Costos fijos: seguro, patente y demás, en el mes que corresponden (los anuales, repartidos en 12) ·{" "}
              <Link href="/gastos/costos-fijos" className="py-3 font-medium text-primario underline underline-offset-4">
                Ver
              </Link>
            </li>
            <li>No mira si ya se cobró: eso está en Cobros.</li>
          </ul>
        </Tarjeta>
      </div>
    </section>
  );
}

function Dato({ titulo, valor, nota, href, className = "" }: { titulo: string; valor: string; nota?: string; href?: string; className?: string }) {
  const contenido = (
    <>
      <p className="text-sm font-medium text-tinta-3">{titulo}</p>
      <p className="mt-1 text-xl font-bold wrap-anywhere tabular-nums">{valor}</p>
      {nota && <p className="mt-1 text-xs text-tinta-3">{nota}</p>}
    </>
  );
  return href ? (
    <Link href={href} className={`block min-w-0 rounded-2xl bg-superficie p-4 shadow-sm active:bg-superficie-2 ${className}`}>
      {contenido}
    </Link>
  ) : (
    <div className={`min-w-0 rounded-2xl bg-superficie p-4 shadow-sm ${className}`}>{contenido}</div>
  );
}

function Tarjeta({ titulo, ayuda, children }: { titulo: string; ayuda: string; children: React.ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-3 rounded-2xl bg-superficie p-4 shadow-sm lg:p-5">
      <div>
        <h3 className="text-lg font-semibold">{titulo}</h3>
        <p className="text-sm text-tinta-3">{ayuda}</p>
      </div>
      {children}
    </section>
  );
}
