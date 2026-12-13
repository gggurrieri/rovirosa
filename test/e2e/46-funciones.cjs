// Backoffice → Funciones: soporte (con Face ID) prende y apaga funcionalidades por empresa y,
// para emergencias, para todas. Apagada, desaparece del menú y de las pantallas, su link da
// «no encontrado» y la base no deja cargar datos nuevos. Lo cargado no se borra.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // soporte en las pruebas (y dueña de Rovirosa demo)
const OTRA = "00000000-0000-4000-8000-000000000002";

(async () => {
  const navegador = await c.abrirNavegador();
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);

  // 1. Al principio, el dueño de la otra empresa ve Gastos
  const duenio = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(duenio, "otra@demo.com");
  await duenio.goto(`${c.APP}/`);
  await c.texto(duenio);
  c.ok((await duenio.getByRole("link", { name: "Gastos", exact: true }).count()) > 0, "Prendida (por defecto): el dueño ve Gastos en el menú");

  // 2. Soporte apaga Gastos para esa empresa (a 375 px, desde el celular)
  const soporte = await c.nuevaPagina(navegador);
  await c.entrar(soporte, "dueno@demo.com");
  await c.entrarConFaceID(soporte);
  await soporte.goto(`${c.APP}/plataforma`);
  await soporte.getByRole("navigation", { name: "Secciones del backoffice" }).getByRole("link", { name: "Funciones" }).click();
  await soporte.waitForURL(/vista=funciones/);
  await soporte.getByRole("navigation", { name: "Elegí la empresa" }).getByRole("link", { name: /Otra transportista/ }).click();
  await soporte.waitForURL(new RegExp(`empresa=${OTRA}`));
  const lista = soporte.getByRole("list", { name: "Funcionalidades de Otra transportista" });
  let t = (await lista.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("Gastos del viaje") && t.includes("Como viene por defecto") && !t.includes("Elegido para esta empresa"), "Todo como viene por defecto");
  const gastos = lista.getByRole("switch", { name: "Gastos del viaje en Otra transportista" });
  c.ok((await gastos.getAttribute("aria-checked")) === "true", "Gastos es un interruptor prendido");
  await gastos.click();
  await lista.locator('[role=switch][aria-checked=false][aria-label="Gastos del viaje en Otra transportista"]:not([aria-busy])').waitFor();
  t = (await lista.innerText()).replace(/\s+/g, " ");
  c.ok(c.sql(`select activa from public.funciones_empresa where empresa_id = '${OTRA}' and funcion = 'gastos'`) === "f", "Queda apagada en la base");
  c.ok(t.includes("porque «Gastos del viaje» está apagada"), "Combustible y ganancia se apagan con Gastos (dependen)");
  c.ok(c.sql(`select count(*) from public.auditoria where tabla = 'funciones_empresa'`) === "1", "Queda en la auditoría");
  c.ok((await soporte.getByRole("region", { name: "Últimos cambios" }).innerText()).includes("Apagó Gastos del viaje en Otra transportista"), "Se ve en «Últimos cambios»");
  c.ok(await c.sinScrollHorizontal(soporte), "Sin scroll horizontal a 375 px");
  await soporte.screenshot({ path: `${c.CAPTURAS}/46-funciones-375.png`, fullPage: true });

  // 3. El dueño ya no ve Gastos: ni en el menú, ni en Configuración, ni por link
  await duenio.goto(`${c.APP}/`);
  await c.texto(duenio);
  c.ok((await duenio.getByRole("link", { name: "Gastos", exact: true }).count()) === 0, "Apagada: Gastos desaparece del menú");
  await duenio.goto(`${c.APP}/configuracion`);
  t = await c.texto(duenio);
  c.ok(!t.includes("Combustible esperado") && !t.includes("Costos fijos"), "Configuración no muestra combustible ni costos fijos (dependen de gastos)");
  await duenio.goto(`${c.APP}/gastos`);
  c.ok((await c.texto(duenio)).includes("No encontramos"), "/gastos da «no encontrado»");
  const exportar = await duenio.request.get(`${c.APP}/gastos/exportar`);
  c.ok(exportar.status() === 404, `La exportación también (${exportar.status()})`);

  // 4. Interruptor general: apaga Mantenimiento para todas las empresas
  await soporte.getByText("Interruptor general (para emergencias)").click();
  const general = soporte.getByRole("list", { name: "Interruptor general" });
  // Sin motivo no deja (el campo es obligatorio)
  await general.getByRole("button", { name: "Apagar Mantenimiento para todas las empresas" }).click();
  c.ok(c.sql("select apagada_global from public.funciones where clave = 'mantenimiento'") === "f", "Sin motivo no apaga para todas");
  await general.getByRole("textbox", { name: "Motivo para apagar Mantenimiento para todas las empresas" }).fill("Se rompió el plan de service");
  await general.getByRole("button", { name: "Apagar Mantenimiento para todas las empresas" }).click();
  await general.getByRole("button", { name: "Prender Mantenimiento para todas las empresas" }).waitFor();
  c.ok(c.sql("select apagada_global from public.funciones where clave = 'mantenimiento'") === "t", "Apagada para todas en la base");
  c.ok((await soporte.getByRole("region", { name: "Últimos cambios" }).innerText()).includes("Motivo: Se rompió el plan de service"), "El motivo queda anotado");
  await duenio.goto(`${c.APP}/mantenimiento`);
  c.ok((await c.texto(duenio)).includes("No encontramos"), "Con el interruptor general, /mantenimiento da «no encontrado»");
  await soporte.goto(`${c.APP}/mantenimiento`);
  c.ok((await c.texto(soporte)).includes("No encontramos"), "También en la otra empresa");

  // 5. Prender todo de nuevo: cada empresa vuelve a lo que tenía
  await soporte.goto(`${c.APP}/plataforma?vista=funciones&empresa=${OTRA}`);
  await soporte.getByText("Interruptor general (para emergencias)").click();
  await soporte.getByRole("textbox", { name: "Motivo para prender Mantenimiento para todas las empresas" }).fill("Ya está arreglado");
  await soporte.getByRole("button", { name: "Prender Mantenimiento para todas las empresas" }).click();
  await soporte.getByRole("button", { name: "Apagar Mantenimiento para todas las empresas" }).waitFor();
  await soporte.getByRole("switch", { name: "Gastos del viaje en Otra transportista" }).click();
  await soporte.locator('[role=switch][aria-checked=true][aria-label="Gastos del viaje en Otra transportista"]:not([aria-busy])').waitFor();
  await duenio.goto(`${c.APP}/gastos`);
  c.ok(!(await c.texto(duenio)).includes("No encontramos"), "Prendida otra vez: /gastos vuelve");
  t = (await soporte.getByRole("region", { name: "Últimos cambios" }).innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("Prendió Mantenimiento para todas las empresas") && t.includes("Prendió Gastos del viaje en Otra transportista"), "Los cambios quedan anotados");

  // 6. Computadora
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await c.entrarConFaceID(pc);
  await pc.goto(`${c.APP}/plataforma?vista=funciones`);
  await c.texto(pc);
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/46-funciones-1280.png`, fullPage: true });

  for (const p of [duenio, soporte, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await c.terminar(navegador);
})();
