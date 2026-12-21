// Gastos de viaje: el chofer los carga desde su link (con foto del ticket, litros y km),
// la oficina los controla en la pantalla Gastos (aprobar, observar, ticket, Excel) y en el viaje.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const V = c.sql(`insert into public.viajes (empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado, unidad_id, chofer_id, notas)
  values ('${EMPRESA}', '${c.dias(-1)}', '${c.dias(1)}', 'Buenos Aires', 'Neuquén', 'en_viaje',
          (select id from public.unidades where nombre = 'Mosquito 1'), (select id from public.choferes where empresa_id = '${EMPRESA}' order by nombre limit 1),
          'Prueba gastos') returning id`).split("\n")[0];
const NUMERO = c.sql(`select numero from public.viajes where id = '${V}'`);
const TOKEN = "ab".repeat(32);
c.sql(`insert into public.links_entrega (empresa_id, viaje_id, token, vence) values ('${EMPRESA}', '${V}', '${TOKEN}', '${c.dias(3)}')`);
const gastos = (where = "true") => c.sql(`select count(*) from public.gastos where viaje_id = '${V}' and anulado_en is null and ${where}`);

(async () => {
  const navegador = await c.abrirNavegador();

  // Una foto "de ticket" de verdad (JPEG): una captura de una página en blanco con texto
  const fotoPag = await c.nuevaPagina(navegador);
  await fotoPag.setContent("<body style='background:#fff;font:40px sans-serif;padding:40px'>YPF · Gasoil · $ 185.000</body>");
  const jpeg = await fotoPag.screenshot({ type: "jpeg", quality: 90 });
  await fotoPag.close();

  // 1. El chofer abre su link en el celular y carga combustible con foto, litros y km
  const chofer = await c.nuevaPagina(navegador);
  chofer.on("dialog", (d) => d.accept());
  await chofer.goto(`${c.APP}/entrega/${TOKEN}`);
  const seccion = chofer.locator("section[aria-labelledby='titulo-gastos']");
  c.ok((await seccion.innerText()).includes("Gastos del viaje"), "El link del chofer muestra la sección Gastos del viaje");
  await seccion.locator("button:has-text('Cargar gasto')").click();
  await seccion.locator("label:has-text('Combustible')").click();
  await seccion.getByLabel("Monto").fill("185000");
  await seccion.getByLabel("Litros", { exact: true }).fill("210,5");
  await seccion.getByLabel("Km del tablero", { exact: true }).fill("154.320");
  await seccion.locator("input[aria-label='Foto del ticket']").setInputFiles({ name: "ticket.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await seccion.locator("img[alt='Foto del ticket']").waitFor();
  await chofer.screenshot({ path: `${c.CAPTURAS}/gastos-1-chofer-form.png`, fullPage: true });
  await seccion.locator("button:has-text('Guardar gasto')").click();
  await seccion.locator("[role=status]:has-text('guardado')").waitFor();
  c.ok(
    gastos("tipo = 'combustible' and monto_centavos = 18500000 and litros = 210.5 and km_tablero = 154320 and link_id is not null") === "1" &&
      c.sql(`select count(*) from public.gastos_fotos f join public.gastos g on g.id = f.gasto_id where g.viaje_id = '${V}' and f.foto like 'data:image/jpeg;base64,%'`) === "1",
    "El chofer carga combustible de $ 185.000 con 210,5 L, km del tablero y foto del ticket",
  );
  c.ok(c.sql(`select length(foto) < 300000 from public.gastos_fotos f join public.gastos g on g.id = f.gasto_id where g.viaje_id = '${V}'`) === "t", "La foto llega achicada (menos de 300 KB)");

  // 2. Un peaje sin foto; el mismo peaje otra vez avisa "posible duplicado"
  await seccion.locator("button:has-text('Cargar gasto')").click();
  await seccion.locator("label:has-text('Peaje')").click();
  await seccion.getByLabel("Monto").fill("4500");
  await seccion.getByLabel("Detalle (opcional)").fill("Peaje Zárate");
  await seccion.locator("button:has-text('Guardar gasto')").click();
  await seccion.locator("[role=status]:has-text('Peaje de $ 4.500 guardado')").waitFor();
  await seccion.locator("button:has-text('Cargar gasto')").click();
  await seccion.locator("label:has-text('Peaje')").click();
  await seccion.getByLabel("Monto").fill("4500");
  await seccion.locator("button:has-text('Guardar gasto')").click();
  await seccion.locator("text=¿Es otro distinto?").waitFor();
  c.ok(gastos("tipo = 'peaje'") === "1", "El mismo peaje dos veces avisa \"¿Es otro distinto?\" y no se guarda solo");
  await seccion.locator("button:has-text('No, era el mismo')").click();

  // 3. Un monto con un cero de más pide confirmación
  await seccion.locator("button:has-text('Cargar gasto')").click();
  await seccion.locator("label:has-text('Peaje')").click();
  await seccion.getByLabel("Monto").fill("4500000");
  await seccion.locator("button:has-text('Guardar gasto')").click();
  await seccion.locator("text=Revisá que no sobre un cero").waitFor();
  c.ok(gastos("tipo = 'peaje'") === "1", "$ 4.500.000 en un peaje pide confirmar (\"Revisá que no sobre un cero\")");
  await seccion.locator("button:has-text('Corregir')").click();
  await seccion.locator("button:has-text('Cancelar')").click();

  // 4. Lo que ve el chofer: sus gastos y el total, sin precios ni cobros; 375 px sin scroll horizontal
  const tChofer = await chofer.locator("main").innerText();
  c.ok(tChofer.includes("$ 189.500") && tChofer.includes("210,5 L") && !/precio|saldo|cobrad/i.test(tChofer), "El chofer ve sus gastos y el total ($ 189.500), sin precios ni cobros");
  c.ok(await c.sinScrollHorizontal(chofer), "Link del chofer con gastos, sin scroll horizontal a 375 px");
  await chofer.screenshot({ path: `${c.CAPTURAS}/gastos-2-chofer-lista.png`, fullPage: true });

  // 5. El chofer anula un gasto que cargó por error (acepta el "¿Anular?")
  await seccion.locator("button[aria-label^='Anular peaje']").click();
  await seccion.locator("[role=status]:has-text('Gasto anulado')").waitFor();
  c.ok(gastos("tipo = 'peaje'") === "0" && c.sql(`select anulado_motivo from public.gastos where viaje_id = '${V}' and tipo = 'peaje'`).startsWith("Anulado por el chofer"), "El chofer anula el peaje cargado por error (queda en la base, anulado)");
  c.ok(chofer.errores.length === 0, `Sin errores de JavaScript en el link del chofer ${chofer.errores.join(" | ")}`);

  // 6. La oficina (compu): pantalla Gastos con resumen, ticket, aprobar y observar
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/gastos`);
  let t = await c.texto(pc);
  c.ok(t.includes("$ 185.000") && t.includes(c.codigo(NUMERO)) && t.includes("Sin revisar") && t.includes("Chofer (link)"), "Gastos: el combustible aparece con su viaje, quién lo cargó y \"Sin revisar\"");
  const fila = pc.locator("tr", { hasText: "$ 185.000" });
  const ticket = await fila.locator("a:has-text('Ticket')").getAttribute("href");
  const foto = await pc.request.get(`${c.APP}${ticket}`);
  c.ok(foto.status() === 200 && foto.headers()["content-type"] === "image/jpeg", "\"Ticket\" abre la foto (JPEG) solo con sesión");
  await pc.screenshot({ path: `${c.CAPTURAS}/gastos-3-oficina.png`, fullPage: true });
  await fila.locator("button:has-text('Aprobar')").click();
  await pc.locator("tr", { hasText: "$ 185.000" }).locator("text=Aprobado").waitFor();
  c.ok(gastos("revision = 'aprobado'") === "1", "Aprobar marca el gasto como aprobado");

  // 7. Excel con los filtros
  const csv = await (await pc.request.get(`${c.APP}/gastos/exportar?desde=${c.dias(-30)}&hasta=${c.hoyAR}&tipo=combustible`)).text();
  c.ok(csv.includes("Combustible;185000;210,5;154320") && csv.includes("Aprobado") && !csv.includes("Peaje"), "Exportar a Excel baja los gastos filtrados, con montos y litros sumables");

  // 8. En el viaje: sección Gastos y la oficina carga un viático; después lo observa
  await pc.goto(`${c.APP}/viajes/${V}`);
  const enViaje = pc.locator("section[aria-label='Gastos del viaje']");
  await enViaje.locator("button:has-text('Cargar gasto')").click();
  await enViaje.locator("label:has-text('Viático')").click();
  await enViaje.getByLabel("Monto").fill("25000");
  await enViaje.locator("button:has-text('Guardar gasto')").click();
  await enViaje.locator("text=Viático de $ 25.000 guardado").waitFor();
  await enViaje.locator("tr", { hasText: "$ 25.000" }).waitFor();
  c.ok(gastos("tipo = 'viatico' and registrado_por is not null") === "1" && (await enViaje.innerText()).includes("$ 210.000"), "Desde el viaje, la oficina carga un viático y el total del viaje pasa a $ 210.000");
  const viatico = enViaje.locator("tr", { hasText: "$ 25.000" });
  await viatico.locator("button:has-text('Observar')").click();
  await viatico.locator("input[aria-label='Qué hay que revisar del gasto']").fill("Falta el ticket");
  await viatico.locator("button:has-text('Guardar nota')").click();
  await enViaje.locator("tr", { hasText: "$ 25.000" }).locator("text=Observado").waitFor();
  c.ok(gastos("revision = 'observado' and revision_nota = 'Falta el ticket'") === "1", "Observar pide una nota y la guarda");

  // 9. En el celular de Rodrigo: Gastos desde "Más", en tarjetas, sin scroll horizontal
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/mas`);
  await Promise.all([cel.waitForURL(/\/gastos$/), cel.locator("main a[href='/gastos']").click()]);
  t = await c.texto(cel);
  c.ok(t.includes("$ 210.000") && (await c.sinScrollHorizontal(cel)), "En el celular, Gastos se abre desde Más, con el total y sin scroll horizontal");
  await cel.screenshot({ path: `${c.CAPTURAS}/gastos-4-celular.png`, fullPage: true });
  c.ok(pc.errores.length === 0 && cel.errores.length === 0, `Sin errores de JavaScript ${[...pc.errores, ...cel.errores].join(" | ")}`);

  await navegador.close();
  c.terminar();
})();
