// Ayudas compartidas por las pruebas de punta a punta.
const { chromium } = require("playwright");
const { spawnSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://localhost:3100";
const CAPTURAS = process.env.CAPTURAS ?? require("node:os").tmpdir();

/** Consulta a la base de pruebas como superusuario (para calcular lo esperado). */
function sql(consulta) {
  const r = spawnSync("psql", ["-Atc", consulta], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`);
  return r.stdout.trim();
}

const hoyAR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
function dias(n) {
  const d = new Date(`${hoyAR}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Código del viaje como lo muestra la app: 12 → "V-0012" (igual que codigoViaje en lib/formato.ts). */
const codigo = (n) => `V-${String(n).padStart(4, "0")}`;
const plata = (c) => `$ ${new Intl.NumberFormat("es-AR", { useGrouping: "always" }).format(c / 100)}`;
const porCobrar = () => Number(sql("select coalesce(sum(saldo_centavos) filter (where estado_cobro <> 'cancelado'),0) from v_items_saldo"));
const vencido = () => Number(sql("select coalesce(sum(saldo_centavos) filter (where vencido),0) from v_items_saldo"));

let fallas = 0;
function ok(condicion, mensaje) {
  console.log(`${condicion ? "✅" : "❌"} ${mensaje}`);
  if (!condicion) fallas++;
}

async function abrirNavegador() {
  // CHROMIUM: otro navegador ya instalado, si el de esta versión de Playwright no está (la CI
  // instala el que corresponde con `npx playwright install`).
  return chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
}

async function nuevaPagina(navegador, { ancho = 375, tour = false } = {}) {
  const movil = ancho < 768;
  const ctx = await navegador.newContext({
    viewport: { width: ancho, height: movil ? 812 : 900 },
    deviceScaleFactor: 2,
    isMobile: movil,
    hasTouch: movil,
    locale: "es-AR",
    // Sin animaciones decorativas (motion-safe): Playwright espera que un elemento esté quieto
    // antes de tocarlo, y la manija de Deslizar se mueve sola para invitar a deslizar.
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  // El tour guiado arranca solo la primera vez y taparía la pantalla: en las pruebas se da por
  // visto (salvo las que lo prueban, con { tour: true }). El «?» sigue funcionando.
  if (!tour) {
    await page.addInitScript(() => {
      const leer = Storage.prototype.getItem;
      Storage.prototype.getItem = function (clave) {
        return typeof clave === "string" && clave.startsWith("trakroad.tour.") ? "visto (pruebas)" : leer.call(this, clave);
      };
    });
  }
  if (movil) {
    // Una captura de página completa (fullPage) reinicia la emulación y el celular deja de ser
    // "pointer: coarse" (dedo): sin esto, el deslizable desaparece después de cada captura.
    const cdp = await ctx.newCDPSession(page);
    const tactil = () => cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await tactil();
    const capturar = page.screenshot.bind(page);
    page.screenshot = async (...args) => {
      try {
        return await capturar(...args);
      } finally {
        await tactil();
      }
    };
  }
  // Cada pantalla muestra primero un esqueleto de carga (loading.tsx): después de cambiar de
  // dirección, las pruebas esperan el contenido de verdad antes de leerlo.
  const esperarUrl = page.waitForURL.bind(page);
  page.waitForURL = async (...args) => {
    await esperarUrl(...args);
    await pantallaLista(page);
  };
  page.errores = [];
  page.on("pageerror", (e) => page.errores.push(e.message));
  return page;
}

async function entrar(page, email, password = "demo1234") {
  await page.goto(`${APP}/login`);
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", password);
  await page.click("button[type=submit]");
  // Espera a que el login termine: o sale de /login, o aparece el mensaje de error.
  await Promise.race([
    page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15000 }),
    // Solo el error del formulario: Next.js tiene su propio role=alert para anunciar páginas.
    page.waitForSelector("form [role=alert]", { timeout: 15000 }),
  ]);
}

/** Texto visible de la pantalla, esperando a que no quede ningún "Cargando". */
/**
 * Espera a que la pantalla termine de llegar: sin pedidos en curso y sin esqueleto de carga.
 * (En la CI, más lenta, la dirección cambia un instante antes de que se monte el esqueleto.)
 */
async function pantallaLista(page) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForSelector("[data-cargando-pantalla]", { state: "detached", timeout: 15000 });
}

async function texto(page) {
  await pantallaLista(page);
  await page.waitForFunction(() => !document.querySelector("[aria-busy=true]"), null, { timeout: 15000 });
  return (await page.locator("main").innerText()).replace(/\s+/g, " ");
}

const sinScrollHorizontal = async (page) =>
  (await page.evaluate(() => document.documentElement.scrollWidth)) <= page.viewportSize().width;

function terminar() {
  console.log(fallas === 0 ? "TODO OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}

/** En el celular las confirmaciones se deslizan: arrastra la manija de la acción hasta el final. */
async function deslizar(page, texto, dentro = page) {
  const manija = dentro.locator(`button[aria-label*="${texto}"][aria-label$="para confirmar"]`).locator("visible=true").first();
  await manija.scrollIntoViewIfNeeded();
  const m = await manija.boundingBox();
  const pista = await manija.locator("xpath=..").boundingBox();
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.down();
  await page.mouse.move(pista.x + pista.width - 4, m.y + m.height / 2, { steps: 10 });
  await page.mouse.up();
}

/** Entra con contraseña, activa Face ID (autenticador virtual de Chromium) y vuelve a entrar con Face ID. */
async function entrarConFaceID(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto(`${APP}/`);
  const oferta = page.locator("section[aria-label='Activar Face ID']");
  await oferta.waitFor();
  await oferta.locator("button:has-text('Activar')").click();
  await page.waitForSelector("[role=status]:has-text('Listo')");
  await page.goto(`${APP}/mas`);
  await Promise.all([page.waitForURL(/login/), page.click("button:has-text('Cerrar sesión')")]);
  const boton = page.locator("button:has-text('Entrar con')");
  await boton.waitFor();
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), boton.click()]);
  await texto(page);
}

module.exports = { entrarConFaceID, deslizar, APP, CAPTURAS, sql, hoyAR, dias, codigo, plata, porCobrar, vencido, ok, abrirNavegador, nuevaPagina, entrar, texto, sinScrollHorizontal, terminar };
