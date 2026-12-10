import { tieneFuncion } from "@/lib/datos-funciones";
import { exigirAppRuta } from "@/lib/guardia";
// Exporta a Excel (CSV) exactamente los gastos que muestra la pantalla con estos filtros.
import { leerGastos } from "@/lib/datos-gastos";
import { hoyEnArgentina } from "@/lib/formato";
import { csvGastos, filtrosGastosDesdeURL } from "@/lib/gastos";

export async function GET(request: Request) {
  const guardia = await exigirAppRuta(request);
  if ("respuesta" in guardia) return guardia.respuesta;
  if (!(await tieneFuncion("gastos"))) return new Response("No encontrado", { status: 404 });
  const filtros = filtrosGastosDesdeURL(new URL(request.url).searchParams, hoyEnArgentina());
  const gastos = await leerGastos(filtros);
  const filas = gastos.map((g) => ({ ...g, ruta: `${g.origen} → ${g.destino}` }));
  return new Response(csvGastos(filas), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="gastos-${filtros.desde}-a-${filtros.hasta}.csv"`,
      "cache-control": "no-store",
    },
  });
}
