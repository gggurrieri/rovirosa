import Link from "next/link";

/** Botones para elegir la empresa dentro de una pestaña del backoffice (entran con el dedo a 375 px). */
export function SelectorEmpresa({ empresas, elegida, vista }: { empresas: { id: string; nombre: string; es_prueba?: boolean }[]; elegida: string; vista: string }) {
  return (
    <nav aria-label="Elegí la empresa" className="flex flex-wrap gap-2">
      {empresas.map((e) => (
        <Link
          key={e.id}
          href={`/plataforma?vista=${vista}&empresa=${e.id}`}
          aria-current={e.id === elegida ? "true" : undefined}
          className={`flex min-h-toque items-center rounded-control border px-3 text-base font-medium ${
            e.id === elegida ? "border-primario bg-primario text-sobre-color" : "border-borde-campo bg-superficie text-tinta-2"
          }`}
        >
          {e.nombre}
          {e.es_prueba && <span className="ml-1 text-sm opacity-80">(prueba)</span>}
        </Link>
      ))}
    </nav>
  );
}
