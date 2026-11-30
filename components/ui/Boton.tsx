import Link from "next/link";

export type VarianteBoton = "principal" | "exito" | "secundario" | "peligro" | "texto";
export type TamanoBoton = "accion" | "normal" | "compacto";

const VARIANTES: Record<VarianteBoton, string> = {
  principal: "bg-primario text-white active:bg-primario-fuerte font-semibold",
  exito: "bg-exito text-white active:bg-exito-fuerte font-semibold",
  secundario: "border border-borde-campo bg-superficie text-tinta active:bg-fondo font-medium",
  peligro: "border border-peligro bg-superficie text-peligro active:bg-peligro-suave font-medium",
  texto: "text-primario font-medium underline-offset-4 active:underline",
};
// Acción principal del celular 56 px; normal 48 px; compacto 44 px (el mínimo para tocar cómodo).
const TAMANOS: Record<TamanoBoton, string> = {
  accion: "min-h-accion px-5 text-lg",
  normal: "min-h-campo px-5 text-base",
  compacto: "min-h-toque px-3 text-sm",
};

export function claseBoton({ variante = "principal", tamano = "normal", ancho = false }: { variante?: VarianteBoton; tamano?: TamanoBoton; ancho?: boolean } = {}) {
  const forma = variante === "texto" ? "" : "rounded-control";
  return [
    "inline-flex items-center justify-center gap-2 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario",
    forma,
    VARIANTES[variante],
    TAMANOS[tamano],
    ancho ? "w-full" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

type Comun = { variante?: VarianteBoton; tamano?: TamanoBoton; ancho?: boolean; className?: string; children: React.ReactNode };

/**
 * Botón de TrakRoad. Con `href` es un link con forma de botón. Con `enviando`, se desactiva y
 * muestra `textoEnviando` (lo cargado no se pierde: el formulario sigue en pantalla).
 */
type PropsLink = Comun & { href: string; externo?: boolean } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "className" | "children">;
type PropsBoton = Comun & { href?: undefined; enviando?: boolean; textoEnviando?: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">;

/** Saca las props propias del botón para pasar el resto al elemento HTML. */
function sinPropias<T extends Comun>(p: T, extra: string[]): Record<string, unknown> {
  const fuera = new Set(["variante", "tamano", "ancho", "className", "children", ...extra]);
  return Object.fromEntries(Object.entries(p).filter(([k]) => !fuera.has(k)));
}

/**
 * Botón de TrakRoad. Con `href` es un link con forma de botón. Con `enviando`, se desactiva y
 * muestra `textoEnviando` (lo cargado no se pierde: el formulario sigue en pantalla).
 */
export function Boton(props: PropsLink | PropsBoton) {
  const { variante, tamano, ancho, className, children } = props;
  const clase = `${claseBoton({ variante, tamano, ancho })} ${className ?? ""}`.trim();
  if (props.href !== undefined) {
    const resto = sinPropias(props, ["href", "externo"]);
    return props.externo ? (
      <a href={props.href} target="_blank" rel="noopener noreferrer" className={clase} {...resto}>
        {children}
      </a>
    ) : (
      <Link href={props.href} className={clase} {...resto}>
        {children}
      </Link>
    );
  }
  const resto = sinPropias(props, ["href", "enviando", "textoEnviando", "type", "disabled"]);
  return (
    <button
      type={props.type ?? "button"}
      disabled={props.disabled || props.enviando}
      aria-busy={props.enviando || undefined}
      className={clase}
      {...resto}
    >
      {props.enviando ? (props.textoEnviando ?? "Guardando…") : children}
    </button>
  );
}
