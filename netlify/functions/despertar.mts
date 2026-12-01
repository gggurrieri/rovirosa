// Mantiene despierto el servidor de la app: con poco uso, Netlify lo "apaga" y la primera pantalla
// después tarda más (arranque en frío + abrir de nuevo la conexión con Supabase).
// Función programada de Netlify (incluida en el plan gratis): cada 5 minutos pide /login, que pasa
// por el mismo servidor que todas las pantallas. No lee ni guarda datos.
const despertar = async () => {
  const base = process.env.URL;
  if (!base) return new Response("sin URL", { status: 200 });
  try {
    const r = await fetch(`${base}/login`, { headers: { "user-agent": "trakroad-despertar" } });
    console.log("despertar", r.status);
  } catch (e) {
    console.log("despertar falló", e);
  }
  return new Response("ok");
};

export default despertar;

export const config = { schedule: "*/5 * * * *" };
