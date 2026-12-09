// Prototipo del asistente (/diseno/asistente): respuestas fijas de ejemplo, sin IA ni base.
// Se prueba que avise que son datos de ejemplo, que responda sugerencias, texto libre y la
// pregunta ambigua, y que no tenga scroll horizontal a 375 ni a 1280 px.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001";

async function respuesta(page) {
  const r = page.getByRole("region", { name: "Respuesta" });
  await r.getByText("¿Te sirvió?").waitFor({ timeout: 5000 });
  return r.innerText();
}

(async () => {
  const navegador = await c.abrirNavegador();
  const page = await c.nuevaPagina(navegador);
  await c.entrar(page, "dueno@demo.com");

  // 1. Solo soporte lo ve en Más
  await page.goto(`${c.APP}/mas`);
  c.ok(!(await c.texto(page)).includes("Prototipo del asistente"), "Sin ser soporte, no aparece en Más");
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  await page.goto(`${c.APP}/mas`);
  c.ok((await c.texto(page)).includes("Prototipo del asistente"), "Soporte lo ve en Más");

  // 2. Aviso y sugerencia
  await page.goto(`${c.APP}/diseno/asistente`);
  let t = await c.texto(page);
  c.ok(t.includes("Prototipo con datos de ejemplo"), "Avisa que son datos de ejemplo");
  await page.getByRole("button", { name: "¿Quién me debe más?" }).click();
  c.ok((await page.getByText("Buscando en tus viajes y cobros").count()) === 1, "Muestra que está buscando");
  t = await respuesta(page);
  c.ok(t.includes("Te deben $ 4.310.000") && t.includes("Pérez Autos"), "Responde quién debe más, con formato argentino");
  await c.sinScrollHorizontal(page);
  await page.screenshot({ path: `${c.CAPTURAS}/asistente-375.png`, fullPage: true });

  // 3. Texto libre ambiguo: pregunta cuál, y responde con la opción elegida
  await page.getByLabel("¿Qué querés saber?").fill("¿cuánto me debe Pérez?");
  await page.getByRole("button", { name: "Preguntar", exact: true }).click();
  t = await respuesta(page);
  c.ok(t.includes("¿Cuál?"), "Si hay dos clientes parecidos, pregunta cuál");
  await page.getByRole("button", { name: "¿Cuánto me debe Pérez Autos?" }).click();
  t = await respuesta(page);
  c.ok(t.includes("Pérez Autos te debe $ 1.850.000"), "Responde la opción elegida");

  // 4. Botones del prototipo, voto y últimas preguntas
  await page.getByRole("button", { name: "Recordar por WhatsApp" }).click();
  c.ok((await c.texto(page)).includes("En la versión real"), "Los botones aclaran que es un prototipo");
  await page.getByRole("button", { name: "Me sirvió", exact: true }).click();
  c.ok((await c.texto(page)).includes("¡Gracias!"), "Agradece el voto");
  c.ok((await page.getByRole("region", { name: "Últimas preguntas" }).innerText()).includes("¿Quién me debe más?"), "Guarda las últimas preguntas en la pantalla");

  // 5. Pregunta que no sabe
  await page.getByLabel("¿Qué querés saber?").fill("hola");
  await page.getByRole("button", { name: "Preguntar", exact: true }).click();
  t = await respuesta(page);
  c.ok(t.includes("todavía no la sé responder"), "Lo que no sabe, lo dice y ofrece sugerencias");
  c.ok(await c.sinScrollHorizontal(page), "Sin scroll horizontal a 375 px");

  // 6. Computadora
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/diseno/asistente`);
  await pc.getByRole("button", { name: "¿Qué viajes salen mañana?" }).click();
  t = await respuesta(pc);
  c.ok(t.includes("Mañana sale 1 viaje"), "Responde a 1280 px");
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/asistente-1280.png`, fullPage: true });

  for (const p of [page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
