// Ganancia real por viaje: el dueño elige cómo se le paga al chofer, el viaje muestra precio − gastos −
// chofer (provisoria mientras hay gastos sin revisar), Métricas suma el mes con el mantenimiento y
// muestra los viajes que menos dejaron. Administración no la ve hasta que el dueño prende el interruptor
// «El administrativo ve la ganancia» en Configuración → Empresa; nunca cambia el pago del chofer.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
c.sql(`insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-0000000000a5', 'administra@demo.com') on conflict do nothing`);
c.sql(`insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-0000000000a5', '${EMPRESA}', 'Administrativo demo', 'administrativo') on conflict do nothing`);
const DUENO = c.sql(`select user_id from public.perfiles where empresa_id = '${EMPRESA}' and rol = 'dueno' limit 1`);
const MOSQUITO = c.sql(`select id from public.unidades where nombre = 'Mosquito 1'`);
const CHOFER = c.sql(`select id from public.choferes where empresa_id = '${EMPRESA}' order by nombre limit 1`);
const CLIENTE = c.sql(`select id from public.clientes where empresa_id = '${EMPRESA}' order by nombre limit 1`);

// Un viaje entregado hoy: un auto de $ 1.000.000, combustible $ 200.000 (aprobado) y peaje $ 15.000 (sin revisar)
const V = c.sql(`insert into public.viajes (empresa_id, fecha_salida, origen, destino, estado, unidad_id, chofer_id)
  values ('${EMPRESA}', '${c.dias(0)}', 'Pilar', 'Rosario', 'entregado', '${MOSQUITO}', '${CHOFER}') returning id`).split("\n")[0];
const NUMERO = c.sql(`select numero from public.viajes where id = '${V}'`);
c.sql(`insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos, fecha_entrega) values ('${EMPRESA}', '${V}', '${CLIENTE}', 100000000, '${c.dias(0)}')`);
c.sql(`insert into public.gastos (id, empresa_id, viaje_id, unidad_id, chofer_id, tipo, fecha, monto_centavos, registrado_por, revision)
  values (gen_random_uuid(), '${EMPRESA}', '${V}', '${MOSQUITO}', '${CHOFER}', 'combustible', '${c.dias(0)}', 20000000, '${DUENO}', 'aprobado'),
         ('eeeeeeee-0000-4000-8000-0000000000f1', '${EMPRESA}', '${V}', '${MOSQUITO}', '${CHOFER}', 'peaje', '${c.dias(0)}', 1500000, '${DUENO}', 'pendiente')`);
// Un service de $ 50.000 este mes
c.sql(`insert into public.mantenimientos (id, empresa_id, unidad_id, fecha, monto_centavos, detalle, registrado_por)
  values (gen_random_uuid(), '${EMPRESA}', '${MOSQUITO}', '${c.dias(0)}', 5000000, 'Service de prueba', '${DUENO}')`);

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. El dueño, desde el celular, elige "monto fijo por viaje": $ 150.000
  const cel = await c.nuevaPagina(navegador, { ancho: 375 });
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/configuracion/empresa`);
  const chofer = cel.locator("section[aria-label='Pago del chofer']");
  c.ok((await chofer.innerText()).includes("No se descuenta el chofer"), "Por defecto no se descuenta el chofer");
  await chofer.getByLabel("Porcentaje del precio").check();
  await chofer.locator("input[name=valor]").fill("0");
  await chofer.locator("button:has-text('Guardar pago del chofer')").click();
  await chofer.locator("text=mayor a 0").waitFor();
  c.ok(c.sql(`select costo_chofer_modo from public.empresas where id = '${EMPRESA}'`) === "ninguno", "Un porcentaje en cero no se guarda y dice por qué");
  await chofer.getByLabel("Monto fijo por viaje").check();
  await chofer.locator("input[name=valor]").fill("150.000");
  await chofer.locator("button:has-text('Guardar pago del chofer')").click();
  await chofer.locator("[role=status]:has-text('Guardado')").waitFor();
  c.ok(c.sql(`select costo_chofer_modo || '/' || costo_chofer_valor from public.empresas where id = '${EMPRESA}'`) === "por_viaje/15000000", "Guarda $ 150.000 por viaje");
  await cel.screenshot({ path: `${c.CAPTURAS}/ganancia-1-chofer.png`, fullPage: true });
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px en Configuración → Empresa");

  // 2. El viaje: $ 1.000.000 − $ 215.000 de gastos − $ 150.000 de chofer = $ 635.000, provisoria por el peaje sin revisar
  await cel.goto(`${c.APP}/viajes/${V}`);
  const tarjeta = cel.locator("section[aria-label='Ganancia del viaje']");
  await tarjeta.waitFor();
  let t = await tarjeta.innerText();
  c.ok(t.includes("Ganancia provisoria") && t.includes("hay 1 gasto sin revisar"), "Con un gasto sin revisar, la ganancia es provisoria y dice por qué");
  c.ok(t.includes("$ 635.000") && t.includes("63,5 %") && t.includes("$ 150.000 por viaje"), "Precio − gastos − chofer = $ 635.000 (63,5 %)");
  c.ok(t.includes("No incluye mantenimiento"), "Aclara que el mantenimiento va por mes");
  await cel.screenshot({ path: `${c.CAPTURAS}/ganancia-2-viaje.png`, fullPage: true });
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px en el viaje");

  // 2b. Un viaje en viaje (sin entregar) no muestra ganancia ni margen: casi todo sería precio y engaña
  const EN_VIAJE = c.sql(`select id from public.viajes where empresa_id = '${EMPRESA}' and estado = 'en_viaje' limit 1`);
  await cel.goto(`${c.APP}/viajes/${EN_VIAJE}`);
  await tarjeta.waitFor();
  t = await tarjeta.innerText();
  c.ok(t.includes("Se calcula cuando se entregue") && !t.includes("Margen") && !t.includes("Provisoria"), "Sin entregar: no muestra un número de ganancia ni margen");

  // 2c. Deshacer queda dentro de "Otras opciones", no suelto bajo el botón grande
  const accion = cel.locator("section[aria-label='Acción principal']");
  c.ok(!(await accion.locator("button:has-text('Deshacer')").isVisible()), "Deshacer no se ve suelto en el viaje en curso");
  await accion.locator("summary:has-text('Otras opciones')").click();
  c.ok(await accion.locator("button:has-text('Deshacer: volver a')").isVisible(), "Deshacer está en Otras opciones");

  // 3. Al aprobar el peaje, deja de ser provisoria
  c.sql(`update public.gastos set revision = 'aprobado', revisado_por = '${DUENO}', revisado_en = now() where id = 'eeeeeeee-0000-4000-8000-0000000000f1'`);
  await cel.reload();
  t = await tarjeta.innerText();
  c.ok(t.includes("Ganancia del viaje") && !t.includes("Provisoria"), "Con todo revisado, la ganancia ya no es provisoria");

  // 4. Porcentaje: 12,5 % del precio → chofer $ 125.000 → ganancia $ 660.000
  await cel.goto(`${c.APP}/configuracion/empresa#chofer`);
  await chofer.getByLabel("Porcentaje del precio").check();
  await chofer.locator("input[name=valor]").fill("12,5");
  await chofer.locator("button:has-text('Guardar pago del chofer')").click();
  await chofer.locator("[role=status]:has-text('Guardado')").waitFor();
  await cel.goto(`${c.APP}/viajes/${V}`);
  t = await tarjeta.innerText();
  c.ok(t.includes("$ 660.000") && t.includes("12,5 % del precio"), "Con 12,5 % del precio, el chofer cuesta $ 125.000 y quedan $ 660.000");

  // 5. Métricas: la ganancia del mes descuenta el mantenimiento y lista los viajes que menos dejaron
  for (const ancho of [1280, 375]) {
    const p = ancho === 375 ? cel : await c.nuevaPagina(navegador, { ancho });
    if (ancho !== 375) await c.entrar(p, "dueno@demo.com");
    await p.goto(`${c.APP}/metricas`);
    const sec = p.locator("section[aria-label='Ganancia']");
    await sec.waitFor();
    const s = await sec.innerText();
    c.ok(s.includes("Mantenimiento") && s.includes("$ 50.000") && s.includes("Ganancia por mes"), `Métricas muestra la ganancia del mes y el mantenimiento (${ancho} px)`);
    c.ok((await sec.locator(`a[href='/viajes/${V}']`).count()) === 1 && s.includes(`${c.codigo(NUMERO)} · Pilar → Rosario`), `El viaje aparece entre los que menos dejaron (${ancho} px)`);
    await p.screenshot({ path: `${c.CAPTURAS}/ganancia-3-metricas-${ancho}.png`, fullPage: true });
    c.ok(await c.sinScrollHorizontal(p), `Sin scroll horizontal en Métricas a ${ancho} px`);
    c.ok(p.errores.length === 0, `Sin errores de JavaScript (${ancho} px) (${p.errores.join(" | ")})`);
  }

  // 6. Por defecto administración no ve la ganancia: ni en el viaje ni en Métricas (375 y 1280)
  c.sql(`update public.empresas set admin_ve_ganancia = false where id = '${EMPRESA}'`);
  const admin = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(admin, "administra@demo.com");
  const adminCel = await c.nuevaPagina(navegador, { ancho: 375 });
  await c.entrar(adminCel, "administra@demo.com");
  for (const p of [admin, adminCel]) {
    const ancho = p === admin ? 1280 : 375;
    await p.goto(`${c.APP}/viajes/${V}`);
    await p.locator("h1").first().waitFor();
    c.ok((await p.locator("section[aria-label='Ganancia del viaje']").count()) === 0, `Administración no ve la ganancia del viaje por defecto (${ancho} px)`);
    c.ok((await p.locator("section[aria-label='Gastos del viaje']").count()) > 0, `Administración sigue viendo los gastos del viaje (${ancho} px)`);
    await p.goto(`${c.APP}/metricas`);
    await p.locator("h1").first().waitFor();
    const txt = await c.texto(p);
    c.ok((await p.locator("section[aria-label='Ganancia']").count()) === 0 && !txt.includes("Cobranza y ganancia"), `Administración no ve la ganancia en Métricas por defecto (${ancho} px)`);
    c.ok(txt.includes("Cobranza"), `Administración sigue viendo la cobranza en Métricas (${ancho} px)`);
    await p.screenshot({ path: `${c.CAPTURAS}/ganancia-4-admin-sin-ganancia-${ancho}.png`, fullPage: true });
  }

  // 7. El dueño prende el interruptor en Configuración → Empresa (computadora y celular)
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  for (const p of [cel, pc]) {
    const ancho = p === pc ? 1280 : 375;
    await p.goto(`${c.APP}/configuracion/empresa#ganancia`);
    const sw = p.locator("section[aria-label='Quién ve la ganancia'] [role=switch]");
    await sw.waitFor();
    c.ok((await sw.getAttribute("aria-checked")) === "false", `El interruptor arranca apagado (${ancho} px)`);
    await p.locator("section[aria-label='Quién ve la ganancia']").screenshot({ path: `${c.CAPTURAS}/ganancia-5-interruptor-apagado-${ancho}.png` });
    c.ok(await c.sinScrollHorizontal(p), `Sin scroll horizontal en Empresa a ${ancho} px`);
  }
  const sw = pc.locator("section[aria-label='Quién ve la ganancia'] [role=switch]");
  await sw.click();
  await pc.locator("section[aria-label='Quién ve la ganancia'] [role=status]:has-text('Guardado')").waitFor();
  c.ok((await sw.getAttribute("aria-checked")) === "true", "El dueño prende «El administrativo ve la ganancia»");
  await pc.reload();
  await sw.waitFor();
  c.ok((await sw.getAttribute("aria-checked")) === "true", "Queda prendido al volver a entrar");
  await pc.locator("section[aria-label='Quién ve la ganancia']").screenshot({ path: `${c.CAPTURAS}/ganancia-6-interruptor-prendido-1280.png` });
  c.ok(c.sql(`select count(*) from public.auditoria where tabla = 'empresas' and (despues ->> 'admin_ve_ganancia')::boolean`) !== "0", "El cambio quedó en la auditoría");

  // 8. Con el interruptor prendido, administración ve la ganancia; nunca el link para cambiar el pago del chofer
  await admin.goto(`${c.APP}/viajes/${V}`);
  const ta = admin.locator("section[aria-label='Ganancia del viaje']");
  await ta.waitFor();
  c.ok((await ta.innerText()).includes("$ 660.000") && (await ta.locator("a:has-text('Cambiar')").count()) === 0, "Habilitada, administración ve la ganancia y no puede cambiar el pago del chofer");
  await adminCel.goto(`${c.APP}/metricas`);
  await adminCel.locator("section[aria-label='Ganancia']").waitFor();
  c.ok(true, "Habilitada, administración ve la ganancia en Métricas (375 px)");
  // Administración no entra a Configuración → Empresa: el interruptor no se muestra y no hay rol switch
  await admin.goto(`${c.APP}/configuracion/empresa`);
  await admin.locator("main").first().waitFor();
  c.ok((await admin.locator("[role=switch]").count()) === 0 && !(await c.texto(admin)).includes("El administrativo ve la ganancia"), "Administración no ve el interruptor");

  // 9. El dueño lo apaga y administración deja de verla
  await pc.goto(`${c.APP}/configuracion/empresa#ganancia`);
  await sw.waitFor();
  await sw.click();
  await pc.locator("section[aria-label='Quién ve la ganancia'] [role=status]:has-text('Guardado')").waitFor();
  await admin.goto(`${c.APP}/viajes/${V}`);
  await admin.locator("h1").first().waitFor();
  c.ok((await admin.locator("section[aria-label='Ganancia del viaje']").count()) === 0, "Apagado de nuevo, administración deja de ver la ganancia del viaje");
  await adminCel.goto(`${c.APP}/metricas`);
  await adminCel.locator("h1").first().waitFor();
  c.ok((await adminCel.locator("section[aria-label='Ganancia']").count()) === 0, "Apagado de nuevo, administración deja de ver la ganancia en Métricas (375 px)");
  // Costos fijos: sin promesas de una ganancia que no ve
  await adminCel.goto(`${c.APP}/gastos/costos-fijos`);
  await adminCel.locator("h1").first().waitFor();
  c.ok(!(await c.texto(adminCel)).toLowerCase().includes("ganancia"), "Costos fijos no le habla de la ganancia a administración sin permiso");
  for (const p of [admin, adminCel, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript (${p.errores.join(" | ")})`);

  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
