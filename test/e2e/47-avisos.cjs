// Backoffice → Avisos: soporte publica un aviso (para una empresa o para todas) con fecha de inicio
// y fin. Se ve arriba de cada pantalla; los comunes se pueden cerrar y los urgentes no. Terminarlo
// lo saca de inmediato sin borrarlo. Eliminarlo lo saca de la lista y queda en el registro.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // soporte en las pruebas (y dueña de Rovirosa demo)

(async () => {
  const navegador = await c.abrirNavegador();
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);

  // 1. Soporte publica un aviso informativo solo para Otra transportista (desde el celular)
  const soporte = await c.nuevaPagina(navegador);
  await c.entrar(soporte, "dueno@demo.com");
  await c.entrarConFaceID(soporte);
  await soporte.goto(`${c.APP}/plataforma`);
  await soporte.getByRole("navigation", { name: "Secciones del backoffice" }).getByRole("link", { name: "Avisos" }).click();
  await soporte.waitForURL(/vista=avisos/);
  const form = soporte.getByRole("form", { name: "Nuevo aviso" });
  await form.getByLabel("Para").selectOption({ label: "Otra transportista" });
  await form.getByLabel("Mensaje").fill("Mañana de 22 a 23 h hacemos mantenimiento");
  await form.getByRole("button", { name: "Publicar aviso" }).click();
  await form.getByText("Aviso publicado.").waitFor();
  const lista = soporte.getByRole("region", { name: "Avisos publicados" });
  let t = (await lista.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("Mañana de 22 a 23 h") && t.includes("Se está mostrando") && t.includes("Otra transportista"), "Aparece en la lista, mostrándose");
  c.ok(c.sql("select count(*) from public.auditoria where tabla = 'avisos'") === "1", "Queda en la auditoría");
  c.ok((await form.getByLabel("Mensaje").inputValue()) === "", "El formulario queda limpio para no publicarlo dos veces");
  c.ok(await c.sinScrollHorizontal(soporte), "Sin scroll horizontal a 375 px");
  await soporte.screenshot({ path: `${c.CAPTURAS}/47-avisos-375.png`, fullPage: true });

  // 2. Soporte no lo ve (es para otra empresa); el dueño de Otra transportista sí
  await soporte.goto(`${c.APP}/`);
  await c.texto(soporte);
  c.ok((await soporte.getByRole("region", { name: "Avisos de TrakRoad" }).count()) === 0, "Rovirosa demo no lo ve");
  const duenio = await c.nuevaPagina(navegador);
  await c.entrar(duenio, "otra@demo.com");
  await duenio.goto(`${c.APP}/`);
  await c.texto(duenio);
  const banner = duenio.getByRole("region", { name: "Avisos de TrakRoad" });
  c.ok((await banner.innerText()).includes("Mañana de 22 a 23 h"), "El dueño lo ve arriba de la pantalla");
  c.ok(await c.sinScrollHorizontal(duenio), "Banner sin scroll horizontal a 375 px");
  await duenio.screenshot({ path: `${c.CAPTURAS}/47-banner-375.png` });

  // 3. Lo cierra y no vuelve a aparecer al recargar
  await banner.getByRole("button", { name: "Cerrar aviso" }).click();
  c.ok((await banner.count()) === 0, "Cerrado desaparece");
  await duenio.reload();
  await c.texto(duenio);
  c.ok((await duenio.getByRole("region", { name: "Avisos de TrakRoad" }).count()) === 0, "Al recargar sigue cerrado");

  // 4. Un urgente para todas no se puede cerrar
  await soporte.goto(`${c.APP}/plataforma?vista=avisos`);
  await form.getByLabel("Mensaje").fill("Se cayó la carga de gastos, ya lo estamos arreglando");
  await form.getByText("Urgente", { exact: true }).click();
  await form.getByRole("button", { name: "Publicar aviso" }).click();
  await form.getByText("Aviso publicado.").waitFor();
  await duenio.goto(`${c.APP}/viajes`);
  await c.texto(duenio);
  const urgente = duenio.getByRole("region", { name: "Avisos de TrakRoad" });
  c.ok((await urgente.getByRole("alert").innerText()).includes("Se cayó la carga de gastos"), "El urgente se ve en otras pantallas");
  c.ok((await urgente.getByRole("button", { name: "Cerrar aviso" }).count()) === 0, "El urgente no se puede cerrar");

  // 5. Soporte lo termina: desaparece al instante, pero queda guardado
  await soporte.getByRole("button", { name: /Terminar ahora el aviso «Se cayó la carga/ }).click();
  await lista.getByText("Terminado").first().waitFor();
  await duenio.reload();
  await c.texto(duenio);
  c.ok((await duenio.getByRole("region", { name: "Avisos de TrakRoad" }).count()) === 0, "Terminado ya no se muestra");
  c.ok(c.sql("select count(*) from public.avisos") === "2", "Nada se borra: siguen los 2 avisos");
  c.ok(c.sql("select count(*) from public.auditoria where tabla = 'avisos'") === "3", "Publicar y terminar quedan en la auditoría");

  // 6. Eliminar: el que se estaba mostrando se apaga y sale de la lista; queda en el registro
  await soporte.goto(`${c.APP}/plataforma?vista=avisos`);
  await c.texto(soporte);
  await soporte.getByLabel(/^Eliminar el aviso «Mañana de 22 a 23 h/).click();
  await soporte.getByRole("button", { name: /^Sí, eliminar el aviso «Mañana de 22 a 23 h/ }).click();
  await lista.getByText("Mañana de 22 a 23 h").waitFor({ state: "detached" });
  t = (await lista.innerText()).replace(/\s+/g, " ");
  c.ok(!t.includes("Mañana de 22 a 23 h") && t.includes("Se cayó la carga de gastos"), "El eliminado sale de la lista y el otro queda");
  const registro = soporte.getByRole("region", { name: "Registro de prendidos y apagados" });
  t = (await registro.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("Eliminado") && t.includes("Mañana de 22 a 23 h") && t.includes("Apagado antes"), "El registro muestra publicado, apagado y eliminado");
  c.ok(c.sql("select count(*) from public.avisos_eventos") === "5", "5 movimientos: 2 publicados, 2 apagados (uno al eliminarlo) y 1 eliminado");
  c.ok(c.sql("select count(*) from public.avisos") === "2", "Nada se borra: el eliminado sigue guardado");
  await duenio.reload();
  await c.texto(duenio);
  c.ok((await duenio.getByRole("region", { name: "Avisos de TrakRoad" }).count()) === 0, "El eliminado ya no se muestra");
  c.ok(await c.sinScrollHorizontal(soporte), "Registro sin scroll horizontal a 375 px");
  await soporte.screenshot({ path: `${c.CAPTURAS}/47-registro-375.png`, fullPage: true });

  // 7. Computadora
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await c.entrarConFaceID(pc);
  await pc.goto(`${c.APP}/plataforma?vista=avisos`);
  await c.texto(pc);
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/47-avisos-1280.png`, fullPage: true });

  for (const p of [duenio, soporte, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await c.terminar(navegador);
})();
