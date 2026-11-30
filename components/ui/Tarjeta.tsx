import Link from "next/link";

const ACENTO = { ninguno: "", peligro: "border-l-4 border-peligro", advertencia: "border-l-4 border-advertencia", exito: "border-l-4 border-exito" };

/** Tarjeta blanca de TrakRoad. Con `href`, toda la tarjeta es un link. */
export function Tarjeta({
  children,
  acento = "ninguno",
  relleno = "normal",
  href,
  className = "",
  ...resto
}: {
  children: React.ReactNode;
  acento?: keyof typeof ACENTO;
  relleno?: "normal" | "amplio";
  href?: string;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  const clase = `block min-w-0 break-words rounded-tarjeta bg-superficie shadow-tarjeta ${relleno === "amplio" ? "p-5" : "p-4"} ${ACENTO[acento]} ${className}`.trim();
  return href ? (
    <Link href={href} className={`${clase} active:bg-fondo`}>
      {children}
    </Link>
  ) : (
    <section className={clase} {...resto}>
      {children}
    </section>
  );
}
