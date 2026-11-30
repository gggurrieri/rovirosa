import Link from "next/link";

/** Grupo de opciones con título (como la Configuración del celular): una tarjeta, filas separadas por líneas. */
export function GrupoMenu({ titulo, children, className = "" }: { titulo?: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-label={titulo} className={`flex flex-col gap-2 ${className}`}>
      {titulo && <h2 className="px-1 text-sm font-semibold tracking-wide text-tinta-3 uppercase">{titulo}</h2>}
      <ul className="divide-y divide-borde overflow-hidden rounded-tarjeta bg-superficie shadow-tarjeta">{children}</ul>
    </section>
  );
}

/** Una opción del menú: ícono, título y una línea de ayuda debajo (nunca se corta al costado). */
export function ItemMenu({ href, icono, titulo, detalle, className = "" }: { href: string; icono: string; titulo: string; detalle?: string; className?: string }) {
  return (
    <li className={className}>
      <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-fondo">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-fondo text-xl">
          {icono}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-semibold text-tinta">{titulo}</span>
          {detalle && <span className="text-sm text-tinta-3">{detalle}</span>}
        </span>
        <span aria-hidden="true" className="text-xl text-tinta-3">
          ›
        </span>
      </Link>
    </li>
  );
}
