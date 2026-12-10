// Tablero de adopción de la plataforma (/plataforma): solo para admins de TrakRoad.
// El dueño de una empresa no lo ve (ni en el menú ni con el link); la admin ve todas las
// empresas, con alertas, y sus propios ingresos de soporte no cuentan como uso.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // dueña de Rovirosa (demo) en las pruebas

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Sin ser admin: no hay link en Más y el link directo da "no encontrado"
  const otra = await c.nuevaPagina(navegador);
  await c.entrar(otra, "otra@demo.com");
  await otra.goto(`${c.APP}/mas`);
  c.ok(!(await c.texto(otra)).includes("Adopción"), "El dueño de una empresa no ve 'Adopción' en Más");
  await otra.goto(`${c.APP}/plataforma`);
  const t1 = await c.texto(otra);
  c.ok(!t1.includes("Rovirosa") && !t1.includes("Recuperado"), "Con el link directo, el dueño de una empresa no ve el tablero ni otras empresas");
  c.ok(t1.includes("No encontramos lo que buscabas"), "Ve la pantalla de 'no encontrado'");

  // 2. La admin: Rovirosa (demo) con soporte que no cuenta, y la otra empresa con uso propio
  c.sql("update public.empresas set creado_en = now() - interval '30 days'");
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  // Un administrativo de Rovirosa (demo) que entró hace 4 días
  c.sql("insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000005', 'ana@demo.com')");
  c.sql("insert into public.perfiles (user_id, empresa_id, nombre, rol) values ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Ana', 'administrativo')");
  c.sql("insert into public.accesos (empresa_id, user_id, dia) values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000005', public.hoy_ar() - 4)");
  const page = await c.nuevaPagina(navegador);
  await c.entrar(page, "dueno@demo.com");
  await page.goto(`${c.APP}/mas`);
  c.ok((await c.texto(page)).includes("Backoffice"), "La admin ve 'Backoffice' en Más");
  await page.getByRole("link", { name: /Backoffice/ }).click();
  await page.waitForURL(/\/plataforma/);
  // Con contraseña no alcanza: es la cuenta que ve todas las empresas
  let t = await c.texto(page);
  c.ok(t.includes("entrá con Face ID") && !t.includes("Otra transportista"), "Entrando con contraseña, la admin no ve el tablero: le pide Face ID");
  await c.entrarConFaceID(page);
  await page.goto(`${c.APP}/plataforma`);
  await c.texto(page);
  await page.getByRole("link", { name: /Rovirosa \(demo\)/ }).click();
  await page.waitForURL(/empresa=00000000-0000-4000-8000-000000000001/);
  t = await c.texto(page);
  c.ok(t.includes("Rovirosa (demo)") && t.includes("Otra transportista"), "Ve todas las empresas");
  c.ok(t.includes("No hay usuario dueño"), "Rovirosa (demo): solo entra soporte, así que avisa que no hay dueño propio");
  c.ok(t.includes("No cuenta 1 usuario de soporte"), "Aclara que soporte no cuenta");
  c.ok(t.includes("Administrativo no entra hace 4 días"), "Avisa quién dejó de entrar y hace cuántos días");
  c.ok(!t.includes("Ana") && !t.includes("Gabi"), "No muestra nombres de personas: solo el rol");
  c.ok(t.includes("Recuperado este mes") && t.includes("Activación") && t.includes("Carga por semana"), "Muestra recuperado, activación y carga por semana");
  c.ok((await page.getByRole("table").count()) === 1, "Con carga propia, muestra el gráfico y la tabla por semana");
  c.ok(c.sql(`select count(*) from public.accesos where user_id = '${GABI}'`) === "1", "El uso de la admin igual se anota (pero no se cuenta para la empresa)");
  // Medición del asistente (pestaña Asistente): tipos de pregunta, nunca el texto ni de quién
  c.ok(!t.includes("Asistente (prototipo)"), "La pestaña Empresas no mezcla el asistente");
  await page.getByRole("navigation", { name: "Secciones del backoffice" }).getByRole("link", { name: "Asistente" }).click();
  await page.waitForURL(/vista=asistente/);
  t = await c.texto(page);
  c.ok(t.includes("Asistente (prototipo)") && t.includes("Todavía nadie le preguntó nada"), "Asistente: sin consultas, lo dice");
  c.sql(`insert into public.consultas_asistente (empresa_id, quien, clave, via, ruta, voto) values
    ('00000000-0000-4000-8000-000000000001', '${GABI}', 'deuda', 'escrito', '/', 'si'),
    ('00000000-0000-4000-8000-000000000001', '${GABI}', 'deuda', 'dictado', '/', null),
    ('00000000-0000-4000-8000-000000000001', '${GABI}', 'noSe', 'escrito', '/clientes', 'no')`);
  await page.reload();
  t = await c.texto(page);
  const bloque = (await page.getByRole("region", { name: "Asistente", exact: true }).innerText()).replace(/\s+/g, " ");
  c.ok(bloque.includes("Preguntas 3") && bloque.includes("No la entendió 33 %") && bloque.includes("Le sirvió 50 %"), `Asistente: totales, «no sé» y votos (${bloque.slice(0, 160)})`);
  c.ok(/Deudas y cobros\s*👍 1 · 👎 0\s*2/.test(bloque) && /Dictado \(voz\)\s*1/.test(bloque) && /\/clientes\s*1/.test(bloque), "Asistente: qué, cómo y desde dónde preguntan");
  c.ok(await c.sinScrollHorizontal(page), "Sin scroll horizontal a 375 px");
  await page.screenshot({ path: `${c.CAPTURAS}/plataforma-asistente-375.png`, fullPage: true });

  // 3. Elegir la otra empresa: sin viajes y sin administrativo
  await page.getByRole("navigation", { name: "Secciones del backoffice" }).getByRole("link", { name: "Empresas" }).click();
  await page.waitForURL((u) => !u.search.includes("vista="));
  await c.texto(page);
  await page.screenshot({ path: `${c.CAPTURAS}/plataforma-375.png`, fullPage: true });
  await page.getByRole("link", { name: /Otra transportista/ }).click();
  await page.waitForURL(/empresa=00000000-0000-4000-8000-000000000002/);
  t = await c.texto(page);
  // "Actualizar" se queda en la empresa elegida
  await page.getByRole("link", { name: "Actualizar" }).click();
  await page.waitForLoadState("networkidle");
  c.ok(page.url().includes("empresa=00000000-0000-4000-8000-000000000002"), "Actualizar se queda en la empresa elegida");
  c.ok(t.includes("No hay usuario administrativo") && !t.includes("No hay usuario dueño"), "La otra empresa tiene dueño propio pero no administrativo");
  c.ok(t.includes("Todavía no cargaron ningún viaje"), "Avisa que la empresa no cargó viajes");
  c.ok(t.includes("Todavía no cargó viajes, cobros ni recordatorios") && (await page.getByRole("table").count()) === 0, "Sin carga en 8 semanas: un texto en lugar del gráfico y la tabla vacíos");
  const recuperadoDestacado = async () =>
    (await page.getByText("Recuperado este mes", { exact: true }).locator("..").getAttribute("class")).includes("bg-primario");
  c.ok(await recuperadoDestacado(), "En una empresa real, 'Recuperado este mes' va destacado");

  // 3b. Marcada como empresa de prueba (demo): sin alertas y al final
  c.sql("update public.empresas set es_prueba = true where id = '00000000-0000-4000-8000-000000000002'");
  await page.goto(`${c.APP}/plataforma?empresa=00000000-0000-4000-8000-000000000002`);
  t = await c.texto(page);
  c.ok(t.includes("De prueba") && t.includes("No cuenta como uso"), "La empresa de prueba se marca como tal en su tarjeta");
  c.ok(t.includes("Empresa de prueba: no genera alertas") && !t.includes("No hay usuario administrativo"), "La empresa de prueba no muestra alertas");
  c.ok(!(await recuperadoDestacado()), "En una empresa de prueba, 'Recuperado este mes' no va destacado");
  const orden = await page.getByRole("navigation", { name: "Empresas" }).getByRole("link").allInnerTexts();
  c.ok(orden.length === 2 && orden[1].includes("Otra transportista"), "La empresa de prueba va al final");
  c.sql("update public.empresas set es_prueba = false where id = '00000000-0000-4000-8000-000000000002'");

  // 4. Computadora
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await c.entrarConFaceID(pc);
  await pc.goto(`${c.APP}/plataforma`);
  await c.texto(pc);
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/plataforma-1280.png`, fullPage: true });

  for (const p of [otra, page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
