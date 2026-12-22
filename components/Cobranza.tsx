import { type Etapa, nombreEtapa } from "@/lib/cobranza";

/** Etiqueta de la etapa que toca: ámbar el 1.º, rojo el 2.º y la llamada. */
export function ChipEtapa({ etapa }: { etapa: Etapa }) {
  if (etapa === 0) return null;
  const color = etapa === 1 ? "bg-advertencia-suave text-advertencia-tinta" : "bg-peligro-suave text-peligro-fuerte";
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${color}`}>{nombreEtapa(etapa)}</span>;
}

export function TituloSeccion({ titulo, cantidad, tono }: { titulo: string; cantidad?: number; tono?: "peligro" | "advertencia" }) {
  const color = tono === "peligro" ? "text-peligro-fuerte" : tono === "advertencia" ? "text-advertencia-fuerte" : "text-tinta";
  return (
    <h2 className={`text-lg font-semibold ${color}`}>
      {titulo}
      {cantidad !== undefined && (
        <>
          {" "}
          <span className="font-normal text-tinta-3 tabular-nums">({cantidad})</span>
        </>
      )}
    </h2>
  );
}
