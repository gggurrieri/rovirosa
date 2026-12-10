// Nuevo cliente: Clientes → «+ Nuevo cliente», alta con WhatsApp normalizado, aviso de nombre
// repetido, número sin característica, y el pedido «creá un cliente…» del asistente (que solo
// arma el formulario: guarda la persona). Otra empresa no ve al cliente nuevo.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001";

async function respuesta(donde) {
  await donde.getByText("Buscando en tus viajes y cobros").waitFor({ state: "detached", timeout: 5000 });
  const r = donde.getByRole("region", { name: "Respuesta" }).last();
  await r.getByText("¿Te sirvió?").waitFor({ timeout: 5000 });
  return r;
}

(async () => {
  const navegador = await c.abrirNavegador();
  const page = await c.nuevaPagina(navegador);
  await c.entrar(page, "dueno@demo.com");

  // 1. Desde la lista
  await page.goto(`${c.APP}/clientes`);
  await c.texto(page);
  const boton = page.getByRole("link", { name: "+ Nuevo cliente" });
  c.ok((await boton.boundingBox()).height >= 44, "«+ Nuevo cliente» se toca cómodo");
  await boton.click();
  await page.getByRole("heading", { name: "Nuevo cliente" }).waitFor();
  c.ok(await c.sinScrollHorizontal(page), "Nuevo cliente sin scroll horizontal a 375 px");
  await page.screenshot({ path: `${c.CAPTURAS}/nuevo-cliente-375.png` });

  // 2. Número sin característica: no se guarda y explica
  await page.getByLabel("Nombre").fill("Tiberio Rossi");
  await page.getByLabel("WhatsApp").fill("15 6455-2139");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByText("Falta la característica").waitFor({ timeout: 5000 });
  c.ok(Number(c.sql("select count(*) from public.clientes where nombre = 'Tiberio Rossi'")) === 0, "Con el 15 y sin característica no se guarda");
  c.ok((await page.getByLabel("Nombre").inputValue()) === "Tiberio Rossi", "Lo cargado no se pierde");

  // 3. Alta: queda en formato internacional y lleva a la ficha
  await page.getByLabel("WhatsApp").fill("011 15 6455-2139");
  await page.getByLabel("Ciudad (opcional)").fill("Pilar");
  await Promise.all([page.waitForURL(/\/clientes\/[0-9a-f-]+\?creado=1/), page.getByRole("button", { name: "Guardar" }).click()]);
  c.ok((await c.texto(page)).includes("Cliente creado"), "Al guardar, abre la ficha con «Cliente creado»");
  const fila = c.sql("select whatsapp || '|' || tipo || '|' || ciudad || '|' || empresa_id from public.clientes where nombre = 'Tiberio Rossi'");
  c.ok(fila === "5491164552139|particular|Pilar|00000000-0000-4000-8000-000000000001", `Guarda WhatsApp internacional, tipo y empresa (${fila})`);
  c.ok((await c.texto(page)).includes("WhatsApp 11 6455-2139"), "La ficha muestra el WhatsApp legible (11 6455-2139)");

  // 3b. «+ Cliente nuevo» dentro de Nuevo viaje: mismo WhatsApp → ofrece usar el que ya existe
  await page.goto(`${c.APP}/viajes/nuevo`);
  await page.getByLabel("Cliente del auto 1").fill("Zoe Martínez");
  await page.getByRole("button", { name: "+ Cliente nuevo" }).click();
  await page.getByLabel("WhatsApp del cliente nuevo (auto 1)").fill("11 6455-2139");
  const usar = page.getByRole("button", { name: /Ese WhatsApp ya es de Tiberio Rossi/ });
  c.ok(await usar.isVisible(), "Nuevo viaje: con el WhatsApp de otro cliente, ofrece usar ese cliente");
  await usar.click();
  c.ok((await c.texto(page)).includes("Tiberio Rossi") && (await page.getByLabel("WhatsApp del cliente nuevo (auto 1)").count()) === 0, "Al tocarlo, el auto queda con Tiberio Rossi");

  // 4. Nombre repetido (sin tildes ni aclaración): pregunta antes de crear otro
  await page.goto(`${c.APP}/clientes/nuevo`);
  await page.getByLabel("Nombre").fill("concesionaria norte");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByText("¿Es el mismo?").waitFor({ timeout: 5000 });
  c.ok((await c.texto(page)).includes("Concesionaria Norte (ficticia)"), "Avisa que ya existe «Concesionaria Norte (ficticia)»");
  c.ok((await page.getByRole("link", { name: "Sí, ver su ficha" }).count()) === 1, "Ofrece ver la ficha del que ya existe");
  c.ok(Number(c.sql("select count(*) from public.clientes where nombre = 'concesionaria norte'")) === 0, "Sin confirmar, no crea el repetido");
  await Promise.all([page.waitForURL(/creado=1/), page.getByRole("button", { name: "No, es otro: crear igual" }).click()]);
  c.ok(Number(c.sql("select count(*) from public.clientes where nombre = 'concesionaria norte'")) === 1, "Si es otro, lo crea igual");

  // 5. Otra empresa no lo ve
  const otra = await c.nuevaPagina(navegador);
  await c.entrar(otra, "otra@demo.com");
  await otra.goto(`${c.APP}/clientes?q=Tiberio`);
  c.ok(!(await c.texto(otra)).includes("Tiberio"), "Otra empresa no ve al cliente nuevo");
  await otra.close();

  // 6. El asistente arma el cliente; la persona revisa y guarda
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  await page.goto(`${c.APP}/diseno/asistente`);
  await c.texto(page);
  const main = page.locator("main");
  await main.getByLabel("¿Qué querés saber?").fill("Crea un nuevo cliente que se llame Tiberio con numero de celular 1164552139");
  await main.getByRole("button", { name: "Enviar", exact: true }).click();
  const r = await respuesta(main);
  const t = (await r.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("Tiberio") && t.includes("11 6455-2139"), "El asistente entiende el pedido de la captura");
  c.ok(Number(c.sql("select count(*) from public.clientes where nombre = 'Tiberio'")) === 0, "El asistente no guarda nada solo");
  await r.getByRole("button", { name: "Me sirvió", exact: true }).click();
  await page.waitForTimeout(500);
  const medida = c.sql("select clave || '|' || via || '|' || ruta || '|' || coalesce(voto, '-') from public.consultas_asistente order by id desc limit 1");
  c.ok(medida === "clienteNuevo|escrito|/diseno/asistente|si", `Se mide el tipo de pregunta, cómo, dónde y el voto (${medida})`);
  const columnas = c.sql("select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_name = 'consultas_asistente'");
  c.ok(!/texto|pregunta/.test(columnas) && !c.sql("select count(*) from public.consultas_asistente where clave ilike '%tiberio%' or ruta ilike '%tiberio%'").startsWith("1"), "No se guarda el texto de la pregunta");
  await page.screenshot({ path: `${c.CAPTURAS}/asistente-cliente-375.png` });
  await Promise.all([page.waitForURL(/\/clientes\/nuevo\?/), r.getByRole("link", { name: "Revisar y guardar" }).click()]);
  c.ok((await c.texto(page)).includes("Lo armó el asistente"), "«Nuevo cliente» avisa que lo armó el asistente");
  c.ok((await page.getByLabel("Nombre").inputValue()) === "Tiberio" && (await page.getByLabel("WhatsApp").inputValue()) === "11 6455-2139", "Nombre y WhatsApp vienen cargados");
  // Mismo WhatsApp que «Tiberio Rossi» (cargado en el paso 3): pregunta si es el mismo
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByText("¿Es el mismo?").waitFor({ timeout: 5000 });
  c.ok((await c.texto(page)).includes("Ese WhatsApp ya es de Tiberio Rossi"), "Con el mismo WhatsApp de otro cliente, avisa de quién es");
  c.ok(Number(c.sql("select count(*) from public.clientes where nombre = 'Tiberio'")) === 0, "Sin confirmar, no crea el del WhatsApp repetido");
  await Promise.all([page.waitForURL(/creado=1/), page.getByRole("button", { name: "No, es otro: crear igual" }).click()]);
  c.ok(c.sql("select whatsapp from public.clientes where nombre = 'Tiberio'") === "5491164552139", "Tiberio queda guardado al confirmar");
  c.ok(Number(c.sql("select count(*) from public.auditoria where tabla = 'clientes' and accion = 'INSERT'")) === 3, "Las tres altas quedan en la auditoría");

  // 7. Computadora
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/clientes/nuevo`);
  await pc.getByRole("heading", { name: "Nuevo cliente" }).waitFor();
  c.ok(await c.sinScrollHorizontal(pc), "Nuevo cliente sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/nuevo-cliente-1280.png` });

  for (const p of [page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
