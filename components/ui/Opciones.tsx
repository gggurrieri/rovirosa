/**
 * Elegir entre pocas opciones con forma de chip (radio) o varias (checkbox). Cada opción mide
 * al menos 44 px. Se usa con formularios comunes (name/value) o controlado (valor/onCambio).
 */
export function Opciones<T extends string>({
  nombre,
  opciones,
  valor,
  onCambio,
  multiple = false,
  columnas = 0,
  etiqueta,
}: {
  nombre: string;
  opciones: readonly { valor: T; texto: React.ReactNode }[];
  valor?: T | T[];
  onCambio?: (v: T, marcado: boolean) => void;
  multiple?: boolean;
  columnas?: 0 | 2 | 3 | 4;
  etiqueta?: string;
}) {
  const elegidos = Array.isArray(valor) ? valor : valor !== undefined ? [valor] : [];
  const grilla = columnas ? `grid gap-2 ${{ 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2 sm:grid-cols-4" }[columnas]}` : "flex flex-wrap gap-2";
  return (
    <fieldset className="flex flex-col gap-2">
      {etiqueta && <legend className="mb-1 text-base font-medium text-tinta-2">{etiqueta}</legend>}
      <div className={grilla}>
        {opciones.map((o) => (
          <label key={o.valor} className="relative">
            <input
              type={multiple ? "checkbox" : "radio"}
              name={nombre}
              value={o.valor}
              checked={valor !== undefined ? elegidos.includes(o.valor) : undefined}
              onChange={onCambio ? (e) => onCambio(o.valor, e.target.checked) : undefined}
              className="peer sr-only"
            />
            <span className="flex min-h-toque cursor-pointer items-center justify-center rounded-full border border-borde-campo bg-superficie px-4 text-base font-medium text-tinta-2 peer-checked:border-primario peer-checked:bg-primario peer-checked:text-sobre-color peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primario">
              {o.texto}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
