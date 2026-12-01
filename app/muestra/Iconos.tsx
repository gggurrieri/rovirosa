// Íconos de la muestra "Billete": trazo único de 1,75 px, esquinas redondeadas, 24 × 24.

type Props = { className?: string };

function Base({ className = "h-6 w-6", children }: Props & { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  );
}

export const IconoInicio = (p: Props) => (
  <Base {...p}>
    <path d="M3.5 10.5 12 3.5l8.5 7" />
    <path d="M5.5 9v11h13V9" />
    <path d="M10 20v-5.5h4V20" />
  </Base>
);

export const IconoCamion = (p: Props) => (
  <Base {...p}>
    <path d="M2.5 6.5h11v9.5h-11z" />
    <path d="M13.5 9.5h4l3.5 3.5v3h-7.5" />
    <circle cx="6.5" cy="17.5" r="1.75" />
    <circle cx="17" cy="17.5" r="1.75" />
  </Base>
);

export const IconoCobros = (p: Props) => (
  <Base {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="1.5" />
    <circle cx="12" cy="12" r="2.75" />
    <path d="M5.5 9v6M18.5 9v6" />
  </Base>
);

export const IconoMetricas = (p: Props) => (
  <Base {...p}>
    <path d="M3 20.5h18" />
    <path d="M6 20.5v-6M11 20.5V9M16 20.5v-9M21 4.5l-5 4-4-2.5-6 4" />
  </Base>
);

export const IconoMas = (p: Props) => (
  <Base {...p}>
    <circle cx="5.5" cy="12" r="0.9" />
    <circle cx="12" cy="12" r="0.9" />
    <circle cx="18.5" cy="12" r="0.9" />
  </Base>
);

export const IconoMensaje = (p: Props) => (
  <Base {...p}>
    <path d="M20.5 11.6a8.4 8.4 0 0 1-12.3 7.4L3.5 20.5l1.5-4.6a8.4 8.4 0 1 1 15.5-4.3Z" />
    <path d="M8.5 11.5h7M8.5 8.5h4.5" />
  </Base>
);

export const IconoTelefono = (p: Props) => (
  <Base {...p}>
    <path d="M5 3.5h3.5l1.8 4.6-2.3 1.4a11 11 0 0 0 6.5 6.5l1.4-2.3 4.6 1.8V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.1 1.5 1.5 0 0 1 5 3.5Z" />
  </Base>
);

export const IconoFirma = (p: Props) => (
  <Base {...p}>
    <path d="M3.5 18.5c2.5 0 3.5-6 5.5-6s1 4 3 4 2-2.5 3.5-2.5 1.5 1.5 3 1.5" />
    <path d="M3.5 21h17" />
  </Base>
);

export const IconoFlecha = (p: Props) => (
  <Base {...p}>
    <path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5" />
  </Base>
);
