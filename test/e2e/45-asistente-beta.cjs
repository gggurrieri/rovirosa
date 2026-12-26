// Asistente beta: soporte la prende por empresa desde el backoffice (pestaña Asistente); el dueño de esa empresa ve el 💬,
// pregunta con sus palabras y TrakRoad lo lleva a la pantalla real (o le dice que todavía no sabe).
// Nunca muestra datos de ejemplo. La pregunta se guarda con su texto y soporte la ve en /plataforma.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // soporte en las pruebas (y dueña de Rovirosa demo)
const OTRA = "00000000-0000-4000-8000-000000000002";

async function respuesta(donde) {
  await donde.getByText("Buscando en tus viajes y cobros").waitFor({ state: "detached", timeout: 5000 });
  return (await donde.getByRole("region", { name: "Respuesta" }).last().innerText()).replace(/\s+/g, " ");
}

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Apagada: el dueño de la otra empresa no ve el asistente
  const duenio = await c.nuevaPagina(navegador);
  await c.entrar(duenio, "otra@demo.com");
  await duenio.goto(`${c.APP}/`);
  await c.texto(duenio);
  c.ok((await duenio.getByRole("button", { name: /Preguntale a TrakRoad/ }).count()) === 0, "Apagada: el dueño no ve el asistente");

  // 2. Soporte (con Face ID) la prende para esa empresa
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  const soporte = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(soporte, "dueno@demo.com");
  await c.entrarConFaceID(soporte);
  await soporte.goto(`${c.APP}/plataforma?vista=asistente&empresa=${OTRA}`);
  let bloque = soporte.getByRole("region", { name: "Asistente beta" });
  let t = (await bloque.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("Apagado") && t.includes("Todavía no preguntó nada"), "En /plataforma: apagada y sin preguntas");
  await bloque.getByRole("switch", { name: "Asistente beta de Otra transportista" }).click();
  await bloque.getByText("Prendido").waitFor();
  c.ok(c.sql(`select activa from public.funciones_empresa where empresa_id = '${OTRA}' and funcion = 'asistente_beta'`) === "t", "Soporte la prende y queda en la base");
  c.ok(c.sql(`select count(*) from public.auditoria where tabla = 'funciones_empresa'`) === "1", "Queda en la auditoría");

  // 3. El dueño la ve: avisa que se guarda, sin sugerencias ni votos, y lleva a la pantalla real
  await duenio.goto(`${c.APP}/`);
  await c.texto(duenio);
  await duenio.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  const panel = duenio.getByRole("dialog", { name: "Preguntale a TrakRoad" });
  await panel.waitFor();
  t = await panel.innerText();
  c.ok(t.includes("Beta") && t.includes("Guardamos lo que escribís 90 días") && !t.includes("Si querés que lo borremos antes"), "Lo esencial del aviso está a la vista; el detalle, plegado");
  await panel.getByText("Más detalles").click();
  t = await panel.innerText();
  c.ok(t.includes("Si querés que lo borremos antes"), "Al tocar «Más detalles» se ve el aviso completo");
  c.ok(!t.includes("datos de ejemplo"), "Sin datos de ejemplo");
  c.ok((await panel.locator("[aria-label='Preguntas sugeridas'] button").count()) === 0, "Sin sugerencias: queremos sus palabras");
  await panel.getByLabel("¿Qué querés saber?").fill("¿Quién me debe más plata?");
  await panel.getByRole("button", { name: "Enviar" }).click();
  t = await respuesta(panel);
  c.ok(t.includes("Todavía estoy aprendiendo") && t.includes("Ver cobros"), `Tema conocido: ofrece la pantalla real (${t})`);
  c.ok(/^TrakRoad · \d{2}:\d{2} /.test(t), `La respuesta dice quién habla y a qué hora (${t})`);
  c.ok(!/\$|\d/.test(t.replace(/^TrakRoad · \d{2}:\d{2} /, "")), "No muestra montos ni números inventados");
  await duenio.screenshot({ path: `${c.CAPTURAS}/45-panel-beta-375.png` });
  c.ok((await panel.getByRole("button", { name: "Me sirvió" }).count()) === 0, "Sin votos en la beta");
  await panel.getByLabel("¿Qué querés saber?").fill("¿Cuántos autos rojos llevé este año?");
  await panel.getByRole("button", { name: "Enviar" }).click();
  t = await respuesta(panel);
  c.ok(t.includes("Todavía no sé contestar eso") && t.includes("Anoté tu pregunta"), "Tema desconocido: lo dice");

  // Se guardó con su texto, la empresa y la persona de la sesión
  let filas = "";
  for (let i = 0; i < 20 && !filas.includes("rojos"); i++) {
    await duenio.waitForTimeout(250);
    filas = c.sql(`select string_agg(texto || '|' || clave || '|' || via || '|' || ruta, ';' order by id) from public.preguntas_asistente where empresa_id = '${OTRA}' and quien = 'aaaaaaaa-0000-4000-8000-000000000003'`);
  }
  c.ok(filas === "¿Quién me debe más plata?|deuda|escrito|/;¿Cuántos autos rojos llevé este año?|noSe|escrito|/", `Guarda las preguntas con su texto (${filas})`);

  await panel.getByRole("link", { name: "Ver cobros" }).first().click();
  await duenio.waitForURL(/\/cobros$/);
  c.ok(true, "«Ver cobros» lleva a la pantalla real");

  // 4. Soporte ve las preguntas con sus palabras
  await soporte.goto(`${c.APP}/plataforma?vista=asistente&empresa=${OTRA}`);
  bloque = soporte.getByRole("region", { name: "Asistente beta" });
  t = (await bloque.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("2 preguntas") && t.includes("¿Cuántos autos rojos llevé este año?") && t.includes("No la entendió") && t.includes("Deudas y cobros"), `Soporte ve las preguntas con su tema (${t.slice(0, 200)})`);
  await soporte.screenshot({ path: `${c.CAPTURAS}/45-plataforma-beta.png`, fullPage: true });

  // 5. Apagada otra vez: el dueño deja de verla (lo guardado queda)
  await bloque.getByRole("switch", { name: /Asistente beta de/ }).click();
  await bloque.getByText("Apagado").waitFor();
  await duenio.goto(`${c.APP}/`);
  await c.texto(duenio);
  c.ok((await duenio.getByRole("button", { name: /Preguntale a TrakRoad/ }).count()) === 0, "Apagada: el dueño deja de verlo");
  c.ok(c.sql(`select count(*) from public.preguntas_asistente`) === "2", "Lo guardado queda");

  await c.terminar(navegador);
})();
