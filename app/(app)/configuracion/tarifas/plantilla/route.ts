import { exigirAppRuta } from "@/lib/guardia";
// Planilla de ejemplo para importar tarifas (CSV que Excel abre en español).
import { PLANTILLA_CSV } from "@/lib/configuracion";

export async function GET(request: Request) {
  const guardia = await exigirAppRuta(request);
  if ("respuesta" in guardia) return guardia.respuesta;
  return new Response(`﻿${PLANTILLA_CSV}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="tarifas-ejemplo.csv"',
    },
  });
}
