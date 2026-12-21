// Exportar todos los datos: el dueño baja un ZIP con un CSV por tema, sin secretos ni datos ajenos.
const c = require("./comun.cjs");
const { inflateRawSync } = require("node:zlib");

/** Abre el ZIP como cualquier descompresor (directorio central → cada archivo). */
function leerZip(b) {
  const fin = b.length - 22;
  if (b.readUInt32LE(fin) !== 0x06054b50) throw new Error("No es un ZIP");
  let p = b.readUInt32LE(fin + 16);
  const archivos = {};
  for (let i = 0; i < b.readUInt16LE(fin + 10); i++) {
    const tamano = b.readUInt32LE(p + 20), largo = b.readUInt16LE(p + 28), local = b.readUInt32LE(p + 42);
    const nombre = b.toString("ascii", p + 46, p + 46 + largo);
    const inicio = local + 30 + b.readUInt16LE(local + 26);
    archivos[nombre] = inflateRawSync(b.subarray(inicio, inicio + tamano)).toString("utf8");
    p += 46 + largo;
  }
  return archivos;
}
const filas = (csv) => csv.replace(/^﻿/, "").split("\r\n").length - 1;

(async () => {
  const navegador = await c.abrirNavegador();

  // Secretos que NO pueden salir en el ZIP: un link del chofer y un calendario vigentes
  const V12 = c.sql("select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12");
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes/${V12}`);
  await pc.locator("section[aria-label='Entregas con firma'] button:has-text('Link del chofer')").click();
  await pc.waitForSelector("a:has-text('Mandar por WhatsApp')");
  const tokenLink = c.sql("select token from public.links_entrega order by creado_en desc limit 1");
  c.ok(/^[0-9a-f]{64}$/.test(tokenLink), "Hay un link del chofer vigente (secreto que no debe exportarse)");

  // 1. El dueño, desde el celular: Más → Exportar todos los datos → un toque
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/mas`);
  await Promise.all([cel.waitForURL(/\/mas\/exportar$/), cel.click("a:has-text('Exportar todos los datos')")]);
  c.ok(await c.sinScrollHorizontal(cel), "Exportar sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/exportar-1.png` });
  const inicio = Date.now();
  const [descarga] = await Promise.all([cel.waitForEvent("download"), cel.click("button:has-text('Bajar todos los datos')")]);
  const ruta = await descarga.path();
  const zip = require("node:fs").readFileSync(ruta);
  c.ok(/^trakroad-datos-\d{4}-\d{2}-\d{2}\.zip$/.test(descarga.suggestedFilename()), `Baja ${descarga.suggestedFilename()} (${Math.round(zip.length / 1024)} KB, ${Date.now() - inicio} ms)`);

  // 2. Adentro: LEEME y un CSV por tema, completos
  const a = leerZip(zip);
  const nombres = Object.keys(a);
  c.ok(nombres[0] === "LEEME.txt" && nombres.length === 22, `El ZIP trae LEEME y 21 planillas (${nombres.length - 1})`);
  const viajes = Number(c.sql("select count(*) from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001'"));
  const autos = Number(c.sql("select count(*) from public.items_viaje where empresa_id = '00000000-0000-4000-8000-000000000001'"));
  const pagos = Number(c.sql("select count(*) from public.pagos where empresa_id = '00000000-0000-4000-8000-000000000001'"));
  c.ok(filas(a["viajes.csv"]) === viajes && filas(a["autos.csv"]) === autos && filas(a["pagos.csv"]) === pagos,
    `Están todos los viajes (${viajes}), autos (${autos}) y pagos (${pagos}) de la empresa`);
  c.ok(a["viajes.csv"].startsWith("﻿Código;Número anterior;Salida") && /\d{2}\/\d{2}\/\d{4}/.test(a["viajes.csv"]), "Formato de Excel en español: BOM, \";\" y fechas dd/mm/aaaa");
  c.ok(a["LEEME.txt"].includes(`- viajes.csv: ${viajes}`) && a["LEEME.txt"].includes("Ley 25.326"), "El LEEME cuenta las filas y avisa de los datos personales");

  // 3. Nada de secretos ni de otra empresa
  const todo = Object.values(a).join("\n");
  c.ok(!todo.includes(tokenLink), "El link del chofer no aparece en ningún archivo (tampoco en el historial)");
  c.ok(!/data:image\/png/.test(todo) && !todo.includes("@demo.com"), "Sin imágenes de firmas ni emails de usuarios");
  c.ok(!todo.includes("Otra transportista") && !a["usuarios.csv"].includes("Otra"), "Nada de la otra empresa");
  c.ok(c.sql("select count(*) from public.auditoria where tabla = 'exportacion'") === "1", "La exportación queda en el historial");

  // 4. Quien no es dueño no exporta (ni con la ruta directa) y un POST de otro sitio se rechaza
  const chofer = await c.nuevaPagina(navegador);
  await c.entrar(chofer, "chofer@demo.com");
  await chofer.goto(`${c.APP}/mas`);
  c.ok((await chofer.locator("a:has-text('Exportar todos los datos')").count()) === 0, "El chofer no ve la opción");
  const directo = await chofer.request.post(`${c.APP}/mas/exportar/descargar`, { headers: { origin: c.APP }, maxRedirects: 0 });
  c.ok(directo.status() === 303 && directo.headers()["location"].includes("error=permiso"), "Por la ruta directa tampoco: vuelve con \"Solo el dueño\"");
  const ajeno = await cel.request.post(`${c.APP}/mas/exportar/descargar`, { headers: { origin: "https://otro-sitio.com" }, maxRedirects: 0 });
  const sinOrigen = await cel.request.post(`${c.APP}/mas/exportar/descargar`, { maxRedirects: 0 });
  c.ok(ajeno.status() === 403 && sinOrigen.status() === 403, "Un pedido desde otro sitio (o sin decir de dónde viene) se rechaza");
  c.ok(c.sql("select count(*) from public.auditoria where tabla = 'exportacion'") === "1", "Los intentos rechazados no exportan nada");

  for (const p of [pc, cel, chofer]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
