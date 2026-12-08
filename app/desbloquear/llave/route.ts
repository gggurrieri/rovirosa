// Desbloquear con la llave en UN solo viaje: el celular manda la firma de Face ID y acá (servidor
// al lado de Supabase) se verifica con Supabase, se guarda la sesión nueva y se desbloquea.
// Antes eran dos viajes desde el celular (verificar con Supabase y después /desbloquear/confirmar).
//
// Solo DESBLOQUEA: hace falta una sesión abierta (la de quien se bloqueó). Para entrar sin sesión
// está el login. La sesión nueva se guarda recién después de comprobar que es la misma persona.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { mismoOrigen } from "@/lib/bloqueo";
import { personaVerificada } from "@/lib/llave-verificacion";
import { guardarCookieBloqueo } from "@/lib/bloqueo-cookie";
import { minutosDeBloqueoDe } from "@/lib/datos";
import { anotarFlujo, inicio } from "@/lib/flujos";
import { crearClienteServidor } from "@/lib/supabase/server";
import { configSupabase } from "@/lib/supabase/config";
import { esCookieDeSesion } from "@/lib/supabase/sesion-cookies";

const MAXIMO_BYTES = 40_000;
const b64u = z.string().max(8000).regex(/^[\w-]*={0,2}$/);
const Pedido = z.object({
  challengeId: z.string().min(1).max(100),
  credential: z.object({
    id: b64u,
    rawId: b64u,
    type: z.literal("public-key"),
    authenticatorAttachment: z.string().max(40).nullish(),
    clientExtensionResults: z.record(z.string(), z.unknown()).optional(),
    response: z.object({
      clientDataJSON: b64u,
      authenticatorData: b64u,
      signature: b64u,
      userHandle: b64u.nullish(),
    }),
  }),
});

type CookieNueva = { name: string; value: string; options: Record<string, unknown> };

export async function POST(request: Request) {
  // Solo desde la propia app: Origin obligatorio (no alcanza con que falte) y JSON.
  const origen = request.headers.get("origin");
  if (!origen || !mismoOrigen(origen, request.headers.get("host"))) return new NextResponse(null, { status: 403 });
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return new NextResponse(null, { status: 415 });
  const texto = await request.text();
  if (texto.length > MAXIMO_BYTES) return new NextResponse(null, { status: 413 });
  let json: unknown = null;
  try {
    json = JSON.parse(texto);
  } catch {}
  const pedido = Pedido.safeParse(json);
  if (!pedido.success) return NextResponse.json({ error: { code: "pedido_invalido" } }, { status: 400 });

  // Desbloquear exige que el equipo haya verificado a la persona (Face ID, huella o PIN), no
  // solo que alguien tocó la llave. Se revisa antes de mandar nada a Supabase.
  if (!personaVerificada(pedido.data.credential.response.authenticatorData)) {
    return NextResponse.json({ error: { code: "sin_verificacion" } }, { status: 401 });
  }

  const desde = inicio();
  // Verificar con un cliente aparte que NO guarda nada todavía: las cookies de la sesión nueva
  // quedan en espera hasta comprobar que es la misma persona.
  let enEspera: CookieNueva[] = [];
  const { url, anonKey } = configSupabase();
  const verificador = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => [],
      setAll: (c) => {
        enEspera = enEspera.concat(c as CookieNueva[]);
      },
    },
  });
  // Quién se bloqueó (sesión verificada; si el pase venció, acá se renueva) y la firma de la llave,
  // en paralelo: son dos idas y vueltas a Supabase que no dependen una de la otra.
  const supabase = await crearClienteServidor();
  const [{ data: claims }, { data, error }] = await Promise.all([
    supabase.auth.getClaims(),
    verificador.auth.passkey.verifyAuthentication({
      challengeId: pedido.data.challengeId,
      credential: pedido.data.credential as Parameters<typeof verificador.auth.passkey.verifyAuthentication>[0]["credential"],
    }),
  ]);
  const userId = claims?.claims?.sub;
  const uid = data?.user?.id;
  const cerrarSesionNueva = async () => {
    // La sesión que Supabase acaba de crear no se va a usar: que no quede abierta.
    if (data?.session?.access_token) await verificador.auth.admin.signOut(data.session.access_token, "local").catch(() => {});
  };
  if (!userId) {
    // Solo desbloquea: sin sesión abierta (se cerró en otro lado), al login.
    await cerrarSesionNueva();
    return NextResponse.json({ error: { code: "sin_sesion" } }, { status: 401 });
  }
  if (error || !uid) {
    // Sin código (Supabase caído, sin red): es un problema pasajero, no de la llave.
    const code = error?.code ?? "error_temporal";
    // Rechazo de la llave (4xx) o falla de Supabase (5xx o sin respuesta)
    const status = error && "status" in error ? Number(error.status) : 0;
    anotarFlujo(supabase, "desbloqueo_llave", desde, status >= 400 && status < 500 ? "rechazado" : "error_servidor");
    return NextResponse.json({ error: { code } }, { status: code === "error_temporal" ? 502 : 401 });
  }
  if (uid !== userId) {
    // Llave de otra persona (equipo compartido): no se cambia de usuario sin avisar. No se guarda
    // nada y la sesión de quien estaba sigue como estaba (bloqueada).
    await cerrarSesionNueva();
    return NextResponse.json({ otraPersona: true }, { status: 409 });
  }

  // Misma persona: se guarda la sesión nueva (y se borran partes viejas de la cookie que sobren)…
  const almacen = await cookies();
  const nuevas = new Set(enEspera.map((c) => c.name));
  for (const c of almacen.getAll()) if (esCookieDeSesion(c.name) && !nuevas.has(c.name)) almacen.delete(c.name);
  for (const c of enEspera) almacen.set(c.name, c.value, c.options);
  // …y el servidor también desbloquea, con el plazo que tiene hoy la empresa.
  const respuesta = NextResponse.json({ ok: true, uid });
  const minutos = await minutosDeBloqueoDe(supabase, uid);
  if (minutos !== null) guardarCookieBloqueo(respuesta, { uid, minutos, ts: Date.now() }, new URL(request.url).protocol === "https:");
  anotarFlujo(supabase, "desbloqueo_llave", desde);
  return respuesta;
}
