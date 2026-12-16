import { exigirAppRuta } from "@/lib/guardia";
// Exporta a Excel (CSV) los pagos que muestra «Todos los pagos» con estos filtros.
import { pagosParaExportar } from "@/lib/datos-cobros";
import { hoyEnArgentina } from "@/lib/formato";
import { csvPagos, filtrosPagosDesdeURL } from "@/lib/pagos-grilla";

const MAXIMO = 5000;

export async function GET(request: Request) {
  const guardia = await exigirAppRuta(request);
  if ("respuesta" in guardia) return guardia.respuesta;
  const filtros = { ...filtrosPagosDesdeURL(new URL(request.url).searchParams), pagina: 1 };
  const filas = await pagosParaExportar(filtros, MAXIMO);
  // Si se llegó al tope, el nombre del archivo lo dice: un Excel incompleto no puede pasar por completo.
  const recortado = filas.length >= MAXIMO ? `-primeros-${MAXIMO}` : "";
  return new Response(csvPagos(filas), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pagos-${hoyEnArgentina()}${recortado}.csv"`,
      "cache-control": "no-store",
    },
  });
}
