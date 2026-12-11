/** Globo de diálogo con chispa: el código común de "asistente". */
export function IconoAsistente({ tamano = 30, chispa = "currentColor" }: { tamano?: number; chispa?: string }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H14M19 11v3.5a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.4c-.5.4-1.3.1-1.3-.6V17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 7.5V17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M18.5 1.5l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" fill={chispa} />
    </svg>
  );
}
