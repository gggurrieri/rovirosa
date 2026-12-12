// Mantenimiento con avisos y gastos en otra moneda: el dueño arma el plan de la unidad con las
// plantillas (service por km o meses, RTO por fecha), Inicio le avisa lo vencido y lo que se acerca,
// la oficina registra el service con la factura (y lo anula), corrige los km y carga cotizaciones;
// el chofer carga un peaje en pesos chilenos y la oficina corrige la cotización de ese gasto.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
c.sql(`insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-0000000000a5', 'administra@demo.com') on conflict do nothing`);
c.sql(`insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-0000000000a5', '${EMPRESA}', 'Administrativo demo', 'administrativo') on conflict do nothing`);
const MOSQUITO = c.sql(`select id from public.unidades where nombre = 'Mosquito 1'`);
const KM = Number(c.sql(`select km_actuales from public.unidades where id = '${MOSQUITO}'`));
const V = c.sql(`insert into public.viajes (empresa_id, fecha_salida, origen, destino, estado, unidad_id, chofer_id)
  values ('${EMPRESA}', '${c.dias(-1)}', 'Mendoza', 'Santiago de Chile', 'en_viaje', '${MOSQUITO}',
          (select id from public.choferes where empresa_id = '${EMPRESA}' order by nombre limit 1)) returning id`).split("\n")[0];
const TOKEN = "cd".repeat(32);
c.sql(`insert into public.links_entrega (empresa_id, viaje_id, token, vence) values ('${EMPRESA}', '${V}', '${TOKEN}', '${c.dias(3)}')`);
const n = (x) => new Intl.NumberFormat("es-AR").format(x);

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. El dueño arma el plan de Mosquito 1 desde las plantillas (en la compu)
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/mantenimiento`);
  await Promise.all([pc.waitForURL(new RegExp(`/mantenimiento/${MOSQUITO}$`)), pc.locator(`a[href='/mantenimiento/${MOSQUITO}']`).click()]);
  c.ok((await pc.locator("section[aria-label='Km actuales']").innerText()).includes(`${n(KM)} km`), `La unidad muestra los km actuales (${n(KM)} km)`);
  await Promise.all([pc.waitForURL(/\/plan$/), pc.locator("a:has-text('Editar plan')").click()]);
  const service = pc.locator("button:has-text('Service')");
  c.ok((await service.innerText()).includes("15.000 km o 12 meses"), "La plantilla Service toma el intervalo de la unidad (15.000 km o 12 meses)");
  await pc.screenshot({ path: `${c.CAPTURAS}/mantenimiento-1-plan.png`, fullPage: true });
  await service.click();
  await pc.getByLabel("Fecha").fill(c.dias(-90));
  await pc.getByLabel("Km", { exact: true }).fill(n(KM - 14000));
  await pc.locator("button:has-text('Guardar')").click();
  await pc.locator("[role=status]:has-text('Service: guardado')").waitFor();
  await pc.locator("button:has-text('RTO / VTV')").click();
  await pc.getByLabel("Fecha").fill(c.dias(-400));
  await pc.locator("button:has-text('Guardar')").click();
  await pc.locator("[role=status]:has-text('RTO / VTV: guardado')").waitFor();
  c.ok(
    c.sql(`select string_agg(nombre || ':' || coalesce(cada_km, 0) || ':' || coalesce(cada_meses, 0), ',' order by nombre) from public.controles_mantenimiento where unidad_id = '${MOSQUITO}'`) ===
      "RTO / VTV:0:12,Service:15000:12",
    "Plan guardado: Service cada 15.000 km o 12 meses y RTO cada 12 meses",
  );

  // 2. La unidad muestra el estado: RTO vencida, service cerca (faltan 1.000 km)
  await pc.goto(`${c.APP}/mantenimiento/${MOSQUITO}`);
  const plan = await pc.locator("section[aria-label='Plan de mantenimiento']").innerText();
  c.ok(plan.includes("Vencido") && plan.includes("Venció hace"), "RTO / VTV: vencida");
  c.ok(plan.includes("Se acerca") && plan.includes("Faltan 1.000 km"), "Service: se acerca, faltan 1.000 km");
  await pc.screenshot({ path: `${c.CAPTURAS}/mantenimiento-2-unidad-pc.png`, fullPage: true });

  // 3. Rodrigo en el celular: el aviso en Inicio, con un toque a la unidad
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/`);
  const aviso = cel.locator("section[aria-label='Avisos de mantenimiento']");
  await aviso.waitFor();
  const tAviso = await aviso.innerText();
  c.ok(tAviso.includes("RTO / VTV · Mosquito 1") && tAviso.includes("Service · Mosquito 1"), "Inicio: avisos de RTO (vencida) y service (se acerca)");
  c.ok(tAviso.indexOf("RTO") < tAviso.indexOf("Service"), "Lo vencido aparece primero");
  c.ok(await c.sinScrollHorizontal(cel), "Inicio con avisos de mantenimiento, sin scroll horizontal a 375 px");
  await cel.waitForTimeout(300);
  await cel.screenshot({ path: `${c.CAPTURAS}/mantenimiento-3-inicio.png`, fullPage: true });
  await Promise.all([cel.waitForURL(new RegExp(`/mantenimiento/${MOSQUITO}$`)), aviso.locator("a").first().click()]);
  c.ok(await c.sinScrollHorizontal(cel), "La unidad en el celular, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/mantenimiento-4-unidad-cel.png`, fullPage: true });

  // 4. La oficina registra la RTO con la factura (en el celular, 375 px)
  const fotoPag = await c.nuevaPagina(navegador);
  await fotoPag.setContent("<body style='background:#fff;font:40px sans-serif;padding:40px'>RTO · Factura B · $ 85.000</body>");
  const jpeg = await fotoPag.screenshot({ type: "jpeg", quality: 90 });
  await fotoPag.close();
  const admin = await c.nuevaPagina(navegador);
  await c.entrar(admin, "administra@demo.com");
  await admin.goto(`${c.APP}/mantenimiento/${MOSQUITO}`);
  c.ok((await admin.locator("a:has-text('Editar plan')").count()) === 0, "Administración no ve \"Editar plan\" (el plan es del dueño)");
  await admin.locator("button[aria-label='Registrar RTO / VTV']").click();
  const form = admin.locator("section[aria-label='Registrar mantenimiento']");
  await form.getByLabel("Costo (opcional)").fill("85000");
  await form.getByLabel("Taller (opcional)").fill("Planta RTO Pilar");
  await form.locator("input[aria-label='Foto de la factura']").setInputFiles({ name: "factura.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await form.locator("img[alt='Foto de la factura']").waitFor();
  c.ok(await c.sinScrollHorizontal(admin), "Registrar mantenimiento sin scroll horizontal a 375 px");
  await admin.screenshot({ path: `${c.CAPTURAS}/mantenimiento-5-registrar.png`, fullPage: true });
  await form.locator("button:has-text('Guardar')").click();
  await admin.locator("[role=status]:has-text('RTO / VTV: guardado')").waitFor();
  c.ok(
    c.sql(`select count(*) from public.mantenimientos m join public.mantenimientos_fotos f on f.mantenimiento_id = m.id where m.unidad_id = '${MOSQUITO}' and m.monto_centavos = 8500000 and m.km = ${KM} and m.proveedor = 'Planta RTO Pilar'`) === "1",
    "Se guardó la RTO: $ 85.000, km del día (sugeridos), taller y foto de la factura",
  );
  // El historial se actualiza después del aviso de guardado: esperar a que aparezca la RTO
  await admin.locator("section[aria-label='Historial']").getByText("$ 85.000").first().waitFor({ timeout: 10000 }).catch(() => {});
  const historial = await admin.locator("section[aria-label='Historial']").innerText();
  c.ok(historial.includes("RTO / VTV") && historial.includes("$ 85.000") && historial.includes("Factura"), "El historial muestra la RTO con su costo y la factura");
  c.ok((await admin.locator("section[aria-label='Plan de mantenimiento']").innerText()).includes("Vence en"), "La RTO queda al día (vence dentro de un año)");

  // 5. En Inicio ya no aparece la RTO, sigue el service
  await cel.goto(`${c.APP}/`);
  await aviso.waitFor();
  const tAviso2 = await aviso.innerText();
  c.ok(!tAviso2.includes("RTO") && tAviso2.includes("Service"), "Registrada la RTO, el aviso desaparece de Inicio (queda el del service)");

  // 6. Corregir los km a mano: el service pasa a vencido
  await admin.locator("button:has-text('Corregir km')").click();
  await admin.getByLabel("Km que marca el tablero hoy").fill(n(KM + 2000));
  await admin.locator("section[aria-label='Km actuales'] button:has-text('Guardar')").click();
  await admin.locator(`section[aria-label='Km actuales']:has-text('${n(KM + 2000)} km')`).waitFor();
  c.ok((await admin.locator("section[aria-label='Plan de mantenimiento']").innerText()).includes("Pasado por 1.000 km"), "Con los km corregidos, el service figura pasado por 1.000 km");

  // 7. Anular el registro (con motivo): la RTO vuelve a vencida, no se borra nada
  await admin.locator("button[aria-label^='Anular RTO / VTV']").click();
  await admin.getByLabel("Motivo de la anulación").fill("Era de la otra unidad");
  await admin.locator("section[aria-label='Historial'] button[type=submit]:has-text('Anular')").click();
  await admin.locator("text=Anulado: Era de la otra unidad").waitFor();
  c.ok(
    c.sql(`select count(*) from public.mantenimientos where unidad_id = '${MOSQUITO}' and anulado_en is not null`) === "1" &&
      (await admin.locator("section[aria-label='Plan de mantenimiento']").innerText()).includes("Venció hace"),
    "Anulado con motivo: queda en el historial y la RTO vuelve a vencida",
  );

  // 8. Administración no arma el plan, ni por la dirección
  await admin.goto(`${c.APP}/mantenimiento/${MOSQUITO}/plan`);
  c.ok((await c.texto(admin)).includes("El plan lo arma el dueño"), "Administración que entra a /plan ve \"El plan lo arma el dueño\"");

  // 9. Cotizaciones: la oficina carga el peso chileno
  await pc.goto(`${c.APP}/gastos`);
  await Promise.all([pc.waitForURL(/cotizaciones$/), pc.locator("a:has-text('Cotizaciones')").click()]);
  await pc.getByLabel("Pesos por 1 CLP").fill("1,3");
  await pc.locator("button[aria-label='Guardar cotización de CLP']").click();
  await pc.locator("[role=status]:has-text('Guardada')").waitFor();
  c.ok(c.sql(`select valor from public.cotizaciones where moneda = 'CLP'`) === "1.300000", "Cotización guardada: 1 CLP = $ 1,30");
  await pc.screenshot({ path: `${c.CAPTURAS}/mantenimiento-6-cotizaciones.png`, fullPage: true });

  // 10. El chofer, desde su link, carga un peaje de 5.000 CLP
  const chofer = await c.nuevaPagina(navegador);
  await chofer.goto(`${c.APP}/entrega/${TOKEN}`);
  const seccion = chofer.locator("section[aria-labelledby='titulo-gastos']");
  await seccion.locator("button:has-text('Cargar gasto')").click();
  await seccion.locator("label:has-text('Peaje')").click();
  const opcionesMoneda = await seccion.locator("fieldset:has-text('¿En qué moneda es el ticket?')").innerText();
  c.ok(opcionesMoneda.includes("CLP") && !opcionesMoneda.includes("BRL") && !opcionesMoneda.includes("1,3"), "El chofer ve solo las monedas con cotización, sin el valor");
  await seccion.locator("label:has-text('CLP · Peso chileno')").click();
  await seccion.getByLabel("Monto en CLP (lo que dice el ticket)").fill("5000");
  await seccion.getByLabel("Detalle (opcional)").fill("Peaje Los Andes");
  await chofer.screenshot({ path: `${c.CAPTURAS}/mantenimiento-7-chofer-clp.png`, fullPage: true });
  await seccion.locator("button:has-text('Guardar gasto')").click();
  await seccion.locator("[role=status]:has-text('Peaje de 5.000 CLP guardado')").waitFor();
  c.ok(
    c.sql(`select moneda || ':' || monto_moneda_centavos || ':' || monto_centavos from public.gastos where viaje_id = '${V}' and tipo = 'peaje'`) === "CLP:500000:650000",
    "El peaje queda en 5.000 CLP y $ 6.500 (con la cotización 1,3)",
  );
  c.ok((await seccion.innerText()).includes("Peaje · 5.000 CLP"), "En el link, el chofer lo ve en pesos chilenos");
  c.ok(await c.sinScrollHorizontal(chofer), "Link del chofer con moneda, sin scroll horizontal a 375 px");

  // 11. La oficina ve el gasto con su conversión y corrige la cotización
  await pc.goto(`${c.APP}/viajes/${V}`);
  const gastosViaje = pc.locator("section[aria-label='Gastos del viaje']");
  c.ok((await gastosViaje.innerText()).includes("5.000 CLP × 1,3"), "La oficina ve \"5.000 CLP × 1,3\" junto a $ 6.500");
  await gastosViaje.locator("button[aria-label^='Corregir cotización']").first().click();
  await gastosViaje.getByLabel("Pesos por 1 CLP").first().fill("1,1");
  await gastosViaje.locator("button:has-text('Guardar cotización')").first().click();
  await gastosViaje.locator("text=5.000 CLP × 1,1").first().waitFor();
  c.ok(c.sql(`select monto_centavos from public.gastos where viaje_id = '${V}' and tipo = 'peaje'`) === "550000", "Corregida la cotización a 1,1: el gasto pasa a $ 5.500");
  await pc.screenshot({ path: `${c.CAPTURAS}/mantenimiento-8-gasto-clp.png`, fullPage: true });

  // 12. El CSV de gastos lleva la moneda y la cotización
  const csv = await pc.evaluate(async (u) => (await fetch(u)).text(), `/gastos/exportar?desde=${c.dias(-5)}&hasta=${c.hoyAR}`);
  c.ok(csv.includes("Moneda;Monto en la moneda;Cotización") && csv.includes(";CLP;5000;1,1"), "El Excel de gastos trae moneda, monto en la moneda y cotización");

  c.ok(
    pc.errores.length === 0 && cel.errores.length === 0 && admin.errores.length === 0 && chofer.errores.length === 0,
    `Sin errores de JavaScript ${[...pc.errores, ...cel.errores, ...admin.errores, ...chofer.errores].join(" | ")}`,
  );
  await navegador.close();
  c.terminar();
})();
