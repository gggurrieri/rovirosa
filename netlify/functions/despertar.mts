// Mantiene despierto el servidor de la app: con poco uso, Netlify lo "apaga" y la primera pantalla
// después tarda más (arranque en frío + abrir de nuevo la conexión con Supabase).
// Función programada de Netlify (incluida en el plan gratis): cada 3 minutos, de 6 a 22 h de
// Argentina (9 a 1 h UTC), pide /login 3 veces a la vez. Al abrir la app el celular pide varias
// cosas juntas y cada pedido simultáneo usa otra copia del servidor: así quedan 3 copias listas.
// Solo en horario de uso, para no gastar de más el cupo gratis (unas 30.000 visitas por mes).
// No lee ni guarda datos.
const COPIAS = 3;

const despertar = async () => {
  const base = process.env.URL;
  if (!base) return new Response("sin URL", { status: 200 });
  const resultados = await Promise.allSettled(
    Array.from({ length: COPIAS }, () => fetch(`${base}/login`, { headers: { "user-agent": "trakroad-despertar" } }).then((r) => r.status)),
  );
  console.log("despertar", resultados.map((r) => (r.status === "fulfilled" ? r.value : "falló")).join(" "));
  return new Response("ok");
};

export default despertar;

export const config = { schedule: "*/3 0,9-23 * * *" };
