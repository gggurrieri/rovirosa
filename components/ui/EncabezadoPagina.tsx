import Link from "next/link";

/** "← Volver", título (con contador opcional) y acciones a la derecha. El volver mide 44 px. */
export function EncabezadoPagina({
  volver,
  titulo,
  contador,
  acciones,
}: {
  volver?: { href: string; texto: string };
  titulo: React.ReactNode;
  contador?: number;
  acciones?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      {volver && <LinkVolver href={volver.href}>{volver.texto}</LinkVolver>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-bold break-words text-tinta">
          {titulo}
          {contador !== undefined && <span className="ml-2 text-lg font-medium text-tinta-3">({contador})</span>}
        </h1>
        {acciones}
      </div>
    </div>
  );
}

export function LinkVolver({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
      ← {children}
    </Link>
  );
}
