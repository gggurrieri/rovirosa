import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { Aviso, EncabezadoPagina } from "@/components/ui";
import { Asistente } from "./Asistente";

export const metadata: Metadata = { title: "Preguntale a TrakRoad · Prototipo" };

/**
 * Prototipo del asistente para el dueño (docs/asistente-propuesta.md). Respuestas fijas con datos de
 * ejemplo: no usa IA, no lee la base y no guarda nada. Se llega con el link (Más → TrakRoad, solo soporte).
 */
export default async function PrototipoAsistente() {
  await exigirApp();
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <EncabezadoPagina volver={{ href: "/mas", texto: "Más" }} titulo="Preguntale a TrakRoad" />
      <Aviso tono="advertencia">Prototipo con datos de ejemplo: no son tus datos reales y no se guarda nada.</Aviso>
      <Asistente />
    </div>
  );
}
