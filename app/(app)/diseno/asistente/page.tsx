import { notFound } from "next/navigation";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { Aviso, EncabezadoPagina } from "@/components/ui";
import { Conversacion } from "@/components/asistente/Conversacion";
import { soyAdminPlataforma } from "@/lib/datos-plataforma";
import { SUGERENCIAS } from "@/lib/asistente-prototipo";

export const metadata: Metadata = { title: "Preguntale a TrakRoad · Prototipo" };

/**
 * Prototipo del asistente para el dueño (docs/asistente-propuesta.md). Respuestas fijas con datos de
 * ejemplo: no usa IA, no lee la base y no guarda nada. Solo para soporte (Más → TrakRoad).
 */
export default async function PrototipoAsistente() {
  await exigirApp();
  if (!(await soyAdminPlataforma())) notFound();
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <EncabezadoPagina volver={{ href: "/mas", texto: "Más" }} titulo="Preguntale a TrakRoad" />
      <Aviso tono="advertencia">Prototipo con datos de ejemplo: no son tus datos reales. No guardamos lo que escribís: solo contamos qué tipo de pregunta fue, para mejorarlo.</Aviso>
      <Conversacion sugerencias={SUGERENCIAS} />
    </div>
  );
}
