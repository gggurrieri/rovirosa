/** Ruedita de "cargando". Con "reducir movimiento" activado en el celular, queda quieta. */
export function Girando({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-5 w-5 shrink-0 rounded-full border-[3px] border-current border-r-transparent motion-safe:animate-spin ${className}`}
    />
  );
}
