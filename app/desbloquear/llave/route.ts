// Desbloquear con la llave en UN solo viaje: el celular manda la firma de Face ID y acá (servidor
// al lado de Supabase) se verifica con Supabase, se guarda la sesión nueva y se desbloquea.
// Antes eran dos viajes desde el celular (verificar con Supabase y después /desbloquear/confirmar).
// La firma solo sirve una vez y para el desafío que pidió Supabase: no hay nada que reutilizar.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { COOKIE_BLOQUEO, leerCookieBloqueo, mismoOrigen } from "@/lib/bloqueo";
import { guardarCookieBloqueo } from "@/lib/bloqueo-cookie";
import { crearClienteServidor } from "@/lib/supabase/server";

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

export async function POST(request: Request) {
  if (!mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) return new NextResponse(null, { status: 403 });
  if (Number(request.headers.get("content-length") ?? "0") > 40_000) return new NextResponse(null, { status: 413 });
  const pedido = Pedido.safeParse(await request.json().catch(() => null));
  if (!pedido.success) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });

  const almacen = await cookies();
  const bloqueo = leerCookieBloqueo(almacen.get(COOKIE_BLOQUEO)?.value);
  const supabase = await crearClienteServidor();
  // Quién tenía la sesión abierta (si el pase venció, lo dice la cookie del bloqueo).
  const { data: antes } = await supabase.auth.getClaims();
  const previo = antes?.claims?.sub ?? bloqueo?.uid ?? null;

  const { data, error } = await supabase.auth.passkey.verifyAuthentication({
    challengeId: pedido.data.challengeId,
    credential: pedido.data.credential as Parameters<typeof supabase.auth.passkey.verifyAuthentication>[0]["credential"],
  });
  const uid = data?.user?.id;
  if (error || !uid) {
    return NextResponse.json({ error: { name: error?.name, code: error?.code, message: error?.message } }, { status: 401 });
  }
  if (previo && uid !== previo) {
    // Llave de otra persona (equipo compartido): no se cambia de usuario sin avisar.
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.json({ otraPersona: true }, { status: 409 });
  }
  const respuesta = NextResponse.json({ ok: true, uid });
  if (bloqueo && bloqueo.uid === uid) {
    guardarCookieBloqueo(respuesta, { ...bloqueo, ts: Date.now() }, new URL(request.url).protocol === "https:");
  }
  return respuesta;
}
