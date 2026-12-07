import { exigirAppRuta } from "@/lib/guardia";
// La foto de la factura de un mantenimiento. RLS decide: solo dueño y administración de la empresa.
import { fotoDelMantenimiento } from "@/lib/datos-mantenimiento";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guardia = await exigirAppRuta(_request);
  if ("respuesta" in guardia) return guardia.respuesta;
  const { id } = await params;
  const foto = UUID.test(id) ? await fotoDelMantenimiento(id) : null;
  if (!foto?.startsWith("data:image/jpeg;base64,")) return new Response("No encontrado", { status: 404 });
  return new Response(Buffer.from(foto.slice(23), "base64"), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}
