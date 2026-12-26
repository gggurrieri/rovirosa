// Asistente con IA (etapa 1, solo consultas), con la API de Anthropic simulada (ANTHROPIC_SIMULADO=1):
// soporte pasa una empresa a «Responder con IA» desde el backoffice; el dueño pregunta y recibe datos
// reales de su empresa con el link al detalle; un número inventado no se muestra; si la API se cae
// responde como la beta; la oficina sin permiso de ganancia no la consulta; otra empresa no ve nada de
// esta; con el tope lleno vuelve a la beta. Todo queda medido en consultas_ia, sin el texto.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // soporte en las pruebas (y dueña de Rovirosa demo)
const ADMIN = "aaaaaaaa-0000-4000-8000-000000000005";
const EMPRESA = "00000000-0000-4000-8000-000000000001";
const OTRA = "00000000-0000-4000-8000-000000000002";

async function preguntar(donde, texto) {
  await donde.getByLabel("¿Qué querés saber?").fill(texto);
  await donde.getByRole("button", { name: "Enviar" }).click();
  await donde.getByText("Buscando en tus viajes y cobros").waitFor({ state: "detached", timeout: 15000 });
  return (await donde.getByRole("region", { name: "Respuesta" }).last().innerText()).replace(/\s+/g, " ");
}
async function abrirPanel(page) {
  await page.goto(`${c.APP}/`);
  await c.texto(page);
  await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Preguntale a TrakRoad" });
  await panel.waitFor();
  return panel;
}
const ultimaConsulta = () => c.sql(`select resultado || '|' || array_to_string(herramientas, ',') from public.consultas_ia order by id desc limit 1`);

(async () => {
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  c.sql(`insert into auth.users values ('${ADMIN}', 'oficina@demo.com')`);
  c.sql(`insert into public.perfiles values ('${ADMIN}', '${EMPRESA}', 'Oficina demo', 'administrativo', now())`);
  const navegador = await c.abrirNavegador();

  // 1. Soporte (Face ID) pasa Rovirosa demo a «Responder con IA»
  const soporte = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(soporte, "dueno@demo.com");
  await c.entrarConFaceID(soporte);
  await soporte.goto(`${c.APP}/plataforma?vista=asistente&empresa=${EMPRESA}`);
  let bloque = soporte.getByRole("region", { name: "Asistente con IA" });
  let t = (await bloque.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("En beta") && !t.includes("Falta la clave"), `Backoffice: en beta y con la API configurada (${t.slice(0, 160)})`);
  // Con el «Asistente beta» apagado, la IA no se puede prender (y dice por qué)
  const perillaIA = bloque.getByRole("switch", { name: /Responder con IA en/ });
  c.ok((await perillaIA.getAttribute("aria-disabled")) === "true" && t.includes("primero prendé abajo el «Asistente beta»") && (await perillaIA.getAttribute("aria-describedby")) !== null, "Sin el beta, la IA está bloqueada y lo explica");
  await bloque.screenshot({ path: `${c.CAPTURAS}/64-ia-bloqueada-1280.png` });
  const beta = soporte.getByRole("region", { name: "Asistente beta" });
  await beta.getByRole("switch", { name: /Asistente beta de/ }).click();
  await beta.getByText("Guardado.").waitFor();
  c.ok((await beta.getByRole("switch", { name: /Asistente beta de/ }).getAttribute("aria-disabled")) === "true", "Recién cambiado, el interruptor queda quieto (no se deshace con un segundo toque)");
  await perillaIA.click();
  await bloque.getByText("0 de 50").waitFor();
  await bloque.getByText("Listo: responde con IA.").waitFor();
  c.ok((await perillaIA.getAttribute("aria-disabled")) === "true", "La perilla de IA también queda quieta un momento");
  await perillaIA.click({ force: true }); // un segundo toque apurado no hace nada
  await soporte.waitForTimeout(600);
  c.ok(c.sql(`select modo from public.asistente_empresa where empresa_id = '${EMPRESA}'`) === "ia", "El segundo toque durante la pausa no la vuelve a la beta");
  await soporte.waitForTimeout(2000);
  c.ok((await perillaIA.getAttribute("aria-disabled")) === null, "Después de la pausa se puede volver a tocar");
  c.ok(c.sql(`select modo || '|' || tope_diario from public.asistente_empresa where empresa_id = '${EMPRESA}'`) === "ia|50", "Queda en modo IA con tope 50");
  c.ok(c.sql(`select count(*) from public.auditoria where tabla = 'asistente_empresa'`) === "1", "El cambio queda en la auditoría");

  // 2. El dueño pregunta y recibe datos reales con el link al detalle
  let panel = await abrirPanel(soporte);
  t = await panel.innerText();
  c.ok(t.includes("Con tus datos") && t.includes("Anthropic (Estados Unidos) y se guarda 90 días"), "Sin tocar nada, el panel avisa que la pregunta va a Anthropic (Estados Unidos)");
  await panel.getByText("Más detalles").click();
  c.ok((await panel.innerText()).includes("lo lee solo el equipo de TrakRoad"), "El detalle se abre a un toque");
  t = await preguntar(panel, "¿Quién me debe?");
  c.ok(/\$ [\d.]+/.test(t) && t.includes("Datos de hoy a las"), `Responde con un monto y de cuándo son los datos (${t})`);
  c.ok(ultimaConsulta() === "respondida|deudas_clientes", `Medida sin texto: respondida con deudas_clientes (${ultimaConsulta()})`);
  c.ok((await panel.getByRole("link", { name: /Ver cobros|Ver a / }).count()) > 0, "Trae el link al detalle");
  await soporte.screenshot({ path: `${c.CAPTURAS}/64-ia-respuesta-1280.png` });

  // 3. Si el modelo inventa un número, se muestra el resumen armado por código
  t = await preguntar(panel, "¿Quién me debe? inventá");
  c.ok(!t.includes("987.654.321") && /Te deben \$ [\d.]+/.test(t), `El número inventado no aparece; muestra el resumen del código (${t})`);
  c.ok(ultimaConsulta().startsWith("fallback_verificador|"), "Medida como frenada por el verificador");

  // 4. API caída: responde como la beta, sin romper nada
  t = await preguntar(panel, "¿Quién me debe? caída");
  c.ok(t.includes("Todavía estoy aprendiendo") && t.includes("Ver cobros") && !/\$/.test(t), `API caída: responde la beta (${t})`);
  c.ok(ultimaConsulta() === "fallback_api|", "Medida como error de la API");

  // 5. La oficina sin permiso de ganancia: ni se le ofrece la herramienta (celular, 375 px)
  const oficina = await c.nuevaPagina(navegador);
  await c.entrar(oficina, "oficina@demo.com");
  panel = await abrirPanel(oficina);
  c.ok((await panel.innerText()).includes("Con tus datos"), "La oficina también tiene el asistente con IA");
  t = await preguntar(panel, "¿Cuánto gané este mes?");
  c.ok(!/\$/.test(t) && t.includes("todavía no lo sé responder"), `Sin permiso de ganancia no hay número (${t})`);
  c.ok(ultimaConsulta() === "sin_herramienta|", `Medida sin herramientas (${ultimaConsulta()})`);
  t = await preguntar(panel, "¿Qué viajes salen la semana que viene?");
  c.ok(ultimaConsulta() === "respondida|proximos_viajes" && (await panel.getByRole("link", { name: "Ver calendario" }).count()) > 0, `Viajes con link al calendario (${t})`);
  // Choferes: responde con la cantidad, sin teléfonos, y a la oficina la manda al calendario (Configuración es del dueño)
  t = await preguntar(panel, "¿Cuántos choferes tengo?");
  const activos = c.sql(`select count(*) from public.choferes where empresa_id = '${EMPRESA}' and activo`);
  const telefonos = c.sql(`select coalesce(string_agg(regexp_replace(telefono, '\\D', '', 'g'), ','), '') from public.choferes where empresa_id = '${EMPRESA}' and telefono is not null`).split(",").filter(Boolean);
  c.ok(ultimaConsulta() === "respondida|choferes" && t.includes(`cantidad choferes activos: ${activos}`), `Choferes: responde con la cantidad (${t})`);
  c.ok(telefonos.every((n) => !t.replace(/\d{2}\/\d{2}\/\d{4}|V-\d{4}/g, " ").replace(/\D/g, "").includes(n.slice(-8))), "La respuesta no trae teléfonos");
  c.ok((await panel.getByRole("link", { name: "Ver calendario" }).count()) >= 2, "A la oficina la manda al calendario");
  await c.sinScrollHorizontal(oficina);
  await oficina.screenshot({ path: `${c.CAPTURAS}/64-ia-oficina-375.png` });

  // 6. El chofer no tiene asistente
  const chofer = await c.nuevaPagina(navegador);
  await c.entrar(chofer, "chofer@demo.com");
  await chofer.goto(`${c.APP}/`);
  c.ok((await chofer.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).count()) === 0, "El chofer no ve el asistente");

  // 7. Otra empresa con la beta prendida: sigue en beta y nunca ve datos de Rovirosa
  c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('${OTRA}', 'asistente_beta', true, '${GABI}')`);
  const otra = await c.nuevaPagina(navegador);
  await c.entrar(otra, "otra@demo.com");
  panel = await abrirPanel(otra);
  c.ok((await panel.innerText()).includes("Beta · estoy aprendiendo"), "Otra empresa sigue en beta");
  const antes = c.sql(`select count(*) from public.consultas_ia`);
  t = await preguntar(panel, "¿Quién me debe?");
  c.ok(!/\$/.test(t) && c.sql(`select count(*) from public.consultas_ia`) === antes, `En beta no consulta datos ni gasta cupo (${t})`);

  // 8. Con el tope lleno vuelve a la beta y lo avisa
  c.sql(`update public.asistente_empresa set tope_diario = 6 where empresa_id = '${EMPRESA}'`);
  panel = await abrirPanel(oficina);
  t = await preguntar(panel, "¿Quién me debe?");
  c.ok(t.includes("Hoy ya se usaron todas las consultas") && !/\$/.test(t), `Tope lleno: lo avisa y responde la beta (${t})`);
  c.ok(ultimaConsulta() === "tope_empresa|", "El rechazo por tope queda medido");

  // 9. El backoffice muestra cómo terminaron y qué consultó
  await soporte.goto(`${c.APP}/plataforma?vista=asistente&empresa=${EMPRESA}`);
  bloque = soporte.getByRole("region", { name: "Asistente con IA" });
  t = (await bloque.innerText()).replace(/\s+/g, " ");
  // Las métricas no cuentan a soporte (Gabi): solo lo de la oficina (sin herramienta, viajes, choferes y el tope)
  c.ok(t.includes("6 de 6") && t.includes("US$"), `Backoffice con el uso de hoy y el costo (${t.slice(0, 300)})`);
  c.ok(t.includes("Respondió con datos") && t.includes("proximos_viajes") && t.includes("choferes") && t.includes("No sabía responder") && !t.includes("deudas_clientes"), `Resultados y herramientas del mes, sin soporte (${t})`);
  await soporte.screenshot({ path: `${c.CAPTURAS}/64-plataforma-ia-1280.png`, fullPage: true });
  const backoffice375 = await c.nuevaPagina(navegador);
  await c.entrar(backoffice375, "dueno@demo.com");
  await c.entrarConFaceID(backoffice375);
  await backoffice375.goto(`${c.APP}/plataforma?vista=asistente&empresa=${EMPRESA}`);
  await backoffice375.getByRole("region", { name: "Asistente con IA" }).waitFor();
  await c.sinScrollHorizontal(backoffice375);
  await backoffice375.screenshot({ path: `${c.CAPTURAS}/64-plataforma-ia-375.png`, fullPage: true });

  // 10. Nada del texto de las preguntas en consultas_ia (no tiene columna para eso)
  c.ok(c.sql(`select count(*) from information_schema.columns where table_name = 'consultas_ia' and column_name ~ 'texto|pregunta'`) === "0", "consultas_ia no guarda el texto");

  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
