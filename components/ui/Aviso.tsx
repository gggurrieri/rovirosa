export type TonoAviso = "exito" | "error" | "advertencia" | "info";

const TONOS: Record<TonoAviso, { clase: string; icono: string; rol: "status" | "alert" }> = {
  exito: { clase: "bg-exito-suave text-exito-fuerte", icono: "✅", rol: "status" },
  error: { clase: "bg-peligro-suave text-peligro-fuerte", icono: "", rol: "alert" },
  advertencia: { clase: "bg-advertencia-suave text-advertencia-fuerte", icono: "⚠️", rol: "alert" },
  info: { clase: "bg-primario-suave text-primario-fuerte", icono: "", rol: "status" },
};

/** Mensaje en bloque. Los errores y advertencias se anuncian (role=alert); el resto, sin interrumpir. */
export function Aviso({ tono = "exito", children, accion }: { tono?: TonoAviso; children: React.ReactNode; accion?: React.ReactNode }) {
  const t = TONOS[tono];
  return (
    <div role={t.rol} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-control px-4 py-3 text-base ${t.clase}`}>
      <p className="min-w-0 font-medium">
        {t.icono && <span aria-hidden="true">{t.icono} </span>}
        {children}
      </p>
      {accion}
    </div>
  );
}

/** Error de un formulario: no muestra nada si no hay error. */
export function ErrorFormulario({ error }: { error: string | null | undefined }) {
  return error ? <Aviso tono="error">{error}</Aviso> : null;
}
