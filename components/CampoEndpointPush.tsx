"use client";

import { useEffect, useState } from "react";
import { endpointDeEsteNavegador } from "@/components/useNotificaciones";

/** Dentro del formulario de «Cerrar sesión»: manda qué navegador dar de baja de las notificaciones. */
export function CampoEndpointPush() {
  const [endpoint, setEndpoint] = useState("");
  useEffect(() => {
    endpointDeEsteNavegador().then((e) => setEndpoint(e ?? ""));
  }, []);
  return <input type="hidden" name="endpoint_push" value={endpoint} />;
}
