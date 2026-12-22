// Supabase simulado SOLO para pruebas: auth mínima, un traductor chico de PostgREST
// y Storage. Cada consulta corre como rol "authenticated" con el usuario del token,
// así RLS y las políticas de Storage de las migraciones reales deciden qué se ve.
// Conexión a Postgres con las variables estándar (PGHOST, PGPORT, PGUSER, PGPASSWORD);
// base PGDATABASE (por defecto "rovirosa_e2e"). Puerto: SIMULADO_PUERTO (54321).
import crypto from "node:crypto";
import http from "node:http";
import pg from "pg";

pg.types.setTypeParser(1082, (v) => v); // date como texto, igual que PostgREST
const pool = new pg.Pool({ database: process.env.PGDATABASE ?? "rovirosa_e2e", max: 20 });
const PUERTO = Number(process.env.SIMULADO_PUERTO ?? 54321);
const PASSWORD = "demo1234";
const RELACIONES = { empresas: "empresa_id", unidades: "unidad_id", choferes: "chofer_id", clientes: "cliente_id", vehiculos: "vehiculo_id" };
const OPS = { eq: "=", neq: "<>", gte: ">=", lte: "<=", gt: ">", lt: "<" };
const archivos = new Map(); // "bucket/ruta" → { tipo, datos }
const claves = new Map(); // email → contraseña de los usuarios que se registran en la prueba
const recuperaciones = new Map(); // token_hash del mail de recuperación → usuario
const codigos = new Map(); // code del link por defecto → { usuario, desafío PKCE }
const ultimoMail = new Map(); // email → el último link de recuperación «mandado»

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const leerB64 = (t) => JSON.parse(Buffer.from(t, "base64url").toString());
function token(user, metodo = "password") {
  // 24 horas: la prueba de Face ID adelanta el reloj del navegador y la sesión no tiene que vencerse.
  const exp = Math.floor(Date.now() / 1000) + 86400;
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", exp, iat: exp - 86400, session_id: "s1",
    // Como Supabase: cuándo y cómo se identificó (para pedir la contraseña o la llave si pasó mucho)
    amr: [{ method: metodo, timestamp: Math.floor(Date.now() / 1000) }] })}.${Buffer.from("firma-simulada").toString("base64url")}`;
}
// El "refresh token" lleva el usuario (como el de verdad, sirve para pedir un pase nuevo).
const refresco = (u, metodo = "password") => `r1.${b64({ id: u.id, email: u.email, metodo })}`;
function leerToken(req) {
  const t = (req.headers.authorization ?? "").replace("Bearer ", "");
  try { return leerB64(t.split(".")[1]); } catch { return null; }
}
const usuario = (u) => ({ id: u.id, email: u.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });

async function bytes(req) { const partes = []; for await (const c of req) partes.push(c); return Buffer.concat(partes); }
async function cuerpo(req) { const b = await bytes(req); return b.length ? JSON.parse(b.toString()) : {}; }

function traducir(tabla, params) {
  const cols = [];
  for (const parte of (params.get("select") ?? "*").match(/[a-z_]+\([^)]*\)|[a-z0-9_*]+/g)) {
    const emb = /^([a-z_]+)\(([^)]*)\)$/.exec(parte);
    if (emb) {
      const [, rel, sub] = emb;
      cols.push(`(select row_to_json(e) from (select ${sub} from public.${rel} x where x.id = t.${RELACIONES[rel]}) e) as ${rel}`);
    } else cols.push(parte === "*" ? "t.*" : `t.${parte}`);
  }
  const where = [], valores = [];
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset"].includes(k)) continue;
    // or=(col.op.valor,col.op.valor): solo comparaciones simples (como Buscar por código de viaje)
    if (k === "or") {
      const partes = v.replace(/^\(|\)$/g, "").split(",").map((p) => {
        const [col, op, ...r] = p.split(".");
        if (!/^[a-z_]+$/.test(col) || !OPS[op]) throw new Error(`or no simulado: ${p}`);
        valores.push(r.join("."));
        return `t.${col} ${OPS[op]} $${valores.length}`;
      });
      where.push(`(${partes.join(" or ")})`);
      continue;
    }
    const [op, ...resto] = v.split(".");
    const valor = resto.join(".");
    if (op === "is") { where.push(`t.${k} is ${valor === "null" ? "null" : "not null"}`); continue; }
    if (op === "in") {
      valores.push(valor.slice(1, -1).split(",").map((x) => x.replaceAll('"', "")));
      where.push(`t.${k}::text = any($${valores.length})`);
      continue;
    }
    valores.push(valor);
    where.push(`t.${k} ${OPS[op]} $${valores.length}`);
  }
  const order = params.get("order")?.split(",").map((o) => { const [c, d] = o.split("."); return `t.${c} ${d === "desc" ? "desc" : "asc"}`; }).join(", ");
  const limit = (params.get("limit") ? ` limit ${Number(params.get("limit"))}` : "") + (params.get("offset") ? ` offset ${Number(params.get("offset"))}` : "");
  const sql = `select ${cols.join(", ")} from public.${tabla} t${where.length ? " where " + where.join(" and ") : ""}${order ? " order by " + order : ""}${limit}`;
  return { sql, valores };
}

/** Nombre de parámetro → tipo, de una función de public (para no confundir una lista vacía). */
async function tiposDeParametros(funcion) {
  const { rows } = await pool.query(
    `select a.nombre, format_type(a.tipo, null) as tipo
       from pg_proc p, unnest(p.proargnames, p.proargtypes::oid[]) as a(nombre, tipo)
      where p.proname = $1 and p.pronamespace = 'public'::regnamespace`,
    [funcion],
  );
  return Object.fromEntries(rows.map((r) => [r.nombre, r.tipo]));
}

async function comoUsuario(sub, fn, claims = null) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [sub ?? ""]);
    // Como Supabase: el pase entero queda disponible en auth.jwt() (por ejemplo, cómo se identificó)
    await c.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : ""]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
// Clave de servicio de prueba (la misma que recibe la app en correr.sh): salta RLS, como en Supabase.
const CLAVE_SERVICIO = "clave-servicio-prueba";
const esServicio = (req) => (req.headers.authorization ?? "") === `Bearer ${CLAVE_SERVICIO}`;

async function storage(req, url, enviar) {
  const sub = leerToken(req)?.sub;
  const servicio = esServicio(req);
  const varias = /^\/storage\/v1\/object\/sign\/([^/]+)$/.exec(url.pathname);
  if (varias && req.method === "POST") {
    // Varios links firmados de una vez (createSignedUrls)
    const bucket = decodeURIComponent(varias[1]);
    const { expiresIn, paths } = await cuerpo(req);
    const visibles = servicio
      ? (await pool.query("select name from storage.objects where bucket_id = $1 and name = any($2)", [bucket, paths])).rows
      : await comoUsuario(sub, async (c) => (await c.query("select name from storage.objects where bucket_id = $1 and name = any($2)", [bucket, paths])).rows);
    const ok = new Set(visibles.map((r) => r.name));
    return enviar(200, paths.map((ruta) => ok.has(ruta)
      ? { path: ruta, signedURL: `/object/sign/${bucket}/${ruta}?token=${b64({ bucket, ruta, exp: Math.floor(Date.now() / 1000) + Number(expiresIn) })}`, error: null }
      : { path: ruta, signedURL: null, error: "Either the object does not exist or you do not have access to it" }));
  }
  const firma = /^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/.exec(url.pathname);
  const objeto = /^\/storage\/v1\/object\/([^/]+)\/(.+)$/.exec(url.pathname);

  if (firma && req.method === "GET") {
    // Descarga con link firmado: sin sesión, solo vale el token y su vencimiento.
    const [, bucket, ruta] = firma.map(decodeURIComponent);
    let t;
    try { t = leerB64(url.searchParams.get("token") ?? ""); } catch { t = null; }
    if (!t || t.bucket !== bucket || t.ruta !== ruta || t.exp < Date.now() / 1000) {
      return enviar(400, { statusCode: "400", error: "InvalidJWT", message: "jwt expired" });
    }
    const archivo = archivos.get(`${bucket}/${ruta}`);
    if (!archivo) return enviar(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return enviar(200, archivo.datos, { "content-type": archivo.tipo }, true);
  }

  if (firma && req.method === "POST") {
    const [, bucket, ruta] = firma.map(decodeURIComponent);
    const { expiresIn } = await cuerpo(req);
    const visibles = await comoUsuario(sub, async (c) =>
      (await c.query("select 1 from storage.objects where bucket_id = $1 and name = $2", [bucket, ruta])).rowCount);
    if (!visibles) return enviar(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    const t = b64({ bucket, ruta, exp: Math.floor(Date.now() / 1000) + Number(expiresIn) });
    return enviar(200, { signedURL: `/object/sign/${bucket}/${ruta}?token=${t}` });
  }

  if (objeto && req.method === "GET" && !firma) {
    // Descarga directa (download) con la sesión o la clave de servicio
    const [, bucket, ruta] = objeto.map(decodeURIComponent);
    const visibles = servicio
      ? (await pool.query("select 1 from storage.objects where bucket_id = $1 and name = $2", [bucket, ruta])).rowCount
      : await comoUsuario(sub, async (c) => (await c.query("select 1 from storage.objects where bucket_id = $1 and name = $2", [bucket, ruta])).rowCount);
    const archivo = archivos.get(`${bucket}/${ruta}`);
    if (!visibles || !archivo) return enviar(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return enviar(200, archivo.datos, { "content-type": archivo.tipo }, true);
  }

  if (objeto && (req.method === "POST" || req.method === "PUT")) {
    const [, bucket, ruta] = objeto.map(decodeURIComponent);
    const tipo = req.headers["content-type"] ?? "application/octet-stream";
    const datos = await bytes(req);
    const { rows: [b] } = await pool.query("select file_size_limit, allowed_mime_types from storage.buckets where id = $1", [bucket]);
    if (!b) return enviar(400, { statusCode: "404", error: "Bucket not found", message: "Bucket not found" });
    if (b.file_size_limit && datos.length > Number(b.file_size_limit)) {
      return enviar(400, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" });
    }
    if (b.allowed_mime_types && !b.allowed_mime_types.includes(tipo)) {
      return enviar(400, { statusCode: "415", error: "invalid_mime_type", message: `mime type ${tipo} is not supported` });
    }
    const upsert = req.headers["x-upsert"] === "true";
    try {
      if (servicio) {
        await pool.query(`insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)${upsert ? " on conflict (bucket_id, name) do update set metadata = excluded.metadata" : ""}`,
          [bucket, ruta, { mimetype: tipo, size: datos.length }]);
      } else {
        await comoUsuario(sub, (c) => c.query("insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)",
          [bucket, ruta, { mimetype: tipo, size: datos.length }]));
      }
    } catch (e) {
      if (e.code === "23505") return enviar(400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
      if (e.code === "42501") return enviar(400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
      throw e;
    }
    archivos.set(`${bucket}/${ruta}`, { tipo, datos });
    console.log(`SUBIDA ${bucket}/${ruta} (${datos.length} bytes) ${servicio ? "servicio" : `sub=${sub?.slice(-4)}`}`);
    return enviar(200, { Key: `${bucket}/${ruta}`, Id: ruta });
  }

  return enviar(404, { message: "Storage: ruta no simulada " + url.pathname });
}

const consultasORS = {};

// Llaves de acceso (passkeys) simuladas. El navegador de la prueba usa un autenticador virtual
// de Chromium (un Face ID de mentira): acá se revisa el desafío y el origen, y se guarda qué
// llave es de qué usuario. No se verifica la firma criptográfica (eso lo hace Supabase de verdad).
const desafios = new Map(); // challenge_id → { challenge, tipo, sub }
const llaves = new Map(); // id de la credencial → { id, sub, friendly_name, created_at, last_used_at }
const b64u = (buf) => Buffer.from(buf).toString("base64url");
function revisarCliente(credencial, desafio, tipo) {
  const cliente = JSON.parse(Buffer.from(credencial.response.clientDataJSON, "base64url").toString());
  return cliente.type === tipo && cliente.challenge === desafio.challenge && /^http:\/\/localhost:\d+$/.test(cliente.origin);
}
async function passkeys(req, url, enviar) {
  const sub = leerToken(req)?.sub;
  const nuevoDesafio = (tipo) => {
    const challenge_id = crypto.randomUUID();
    const challenge = b64u(crypto.getRandomValues(new Uint8Array(32)));
    desafios.set(challenge_id, { challenge, tipo, sub });
    return { challenge_id, challenge, expires_at: Math.floor(Date.now() / 1000) + 300 };
  };
  const desafioUsado = (id, tipo) => {
    const d = desafios.get(id);
    desafios.delete(id);
    return d && d.tipo === tipo ? d : null;
  };
  if (url.pathname === "/auth/v1/passkeys/registration/options") {
    if (!sub) return enviar(401, { code: "no_authorization", msg: "Sin sesión" });
    const { rows: [u] } = await pool.query("select id, email from auth.users where id = $1", [sub]);
    const d = nuevoDesafio("crear");
    return enviar(200, {
      challenge_id: d.challenge_id,
      expires_at: d.expires_at,
      options: {
        challenge: d.challenge,
        rp: { id: "localhost", name: "TrakRoad" },
        user: { id: b64u(Buffer.from(u.id)), name: u.email, displayName: u.email },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        excludeCredentials: [...llaves.values()].filter((l) => l.sub === sub).map((l) => ({ id: l.credencial, type: "public-key" })),
        timeout: 60000,
      },
    });
  }
  if (url.pathname === "/auth/v1/passkeys/registration/verify") {
    const { challenge_id, credential } = await cuerpo(req);
    const d = desafioUsado(challenge_id, "crear");
    if (!sub || !d || d.sub !== sub || !revisarCliente(credential, d, "webauthn.create")) return enviar(400, { code: "webauthn_verification_failed", msg: "No se pudo verificar" });
    const llave = { id: crypto.randomUUID(), credencial: credential.id, sub, friendly_name: null, created_at: new Date().toISOString(), last_used_at: null };
    llaves.set(credential.id, llave);
    console.log(`LLAVE NUEVA sub=${sub.slice(-4)}`);
    return enviar(200, { id: llave.id, created_at: llave.created_at });
  }
  if (url.pathname === "/auth/v1/passkeys/authentication/options") {
    await cuerpo(req);
    const d = nuevoDesafio("usar");
    return enviar(200, { challenge_id: d.challenge_id, expires_at: d.expires_at, options: { challenge: d.challenge, rpId: "localhost", userVerification: "required", timeout: 60000 } });
  }
  if (url.pathname === "/auth/v1/passkeys/authentication/verify") {
    const { challenge_id, credential } = await cuerpo(req);
    const d = desafioUsado(challenge_id, "usar");
    const llave = llaves.get(credential?.id);
    if (!d || !llave || !revisarCliente(credential, d, "webauthn.get")) return enviar(400, { code: "webauthn_verification_failed", msg: "No se pudo verificar la llave" });
    llave.last_used_at = new Date().toISOString();
    const { rows: [u] } = await pool.query("select id, email from auth.users where id = $1", [llave.sub]);
    console.log(`ENTRÓ CON LLAVE sub=${u.id.slice(-4)}`);
    return enviar(200, { access_token: token(u, "passkey"), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: refresco(u, "passkey"), user: usuario(u) });
  }
  const una = /^\/auth\/v1\/passkeys\/([0-9a-f-]+)$/.exec(url.pathname);
  if (!sub) return enviar(401, { code: "no_authorization", msg: "Sin sesión" });
  if (url.pathname === "/auth/v1/passkeys" || url.pathname === "/auth/v1/passkeys/") {
    return enviar(200, [...llaves.values()].filter((l) => l.sub === sub).map(({ id, friendly_name, created_at, last_used_at }) => ({ id, friendly_name, created_at, last_used_at })));
  }
  const llave = una && [...llaves.values()].find((l) => l.id === una[1] && l.sub === sub);
  if (!llave) return enviar(404, { code: "not_found", msg: "No existe" });
  if (req.method === "PATCH") {
    llave.friendly_name = (await cuerpo(req)).friendly_name ?? null;
    return enviar(200, { id: llave.id, friendly_name: llave.friendly_name, created_at: llave.created_at });
  }
  if (req.method === "DELETE") {
    llaves.delete(llave.credencial);
    return enviar(204);
  }
  return enviar(405, {});
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  // El navegador llama directo a Auth para las llaves de acceso (otro origen): CORS como Supabase.
  const cors = req.headers.origin
    ? { "access-control-allow-origin": req.headers.origin, "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS", "access-control-allow-credentials": "true" }
    : {};
  const enviar = (status, data, headers = {}, crudo = false) => {
    res.writeHead(status, { "content-type": "application/json", ...cors, ...headers });
    res.end(data === undefined ? "" : crudo ? data : JSON.stringify(data));
  };
  try {
    // OpenRouteService simulado (Calcular km de una tarifa): dos lugares conocidos y una ruta fija.
    if (url.pathname === "/ors/_contador") return enviar(200, consultasORS); // para las pruebas
    if (url.pathname.startsWith("/ors/")) {
      if (req.headers.authorization !== "clave-ors-prueba") return enviar(403, { error: "Access to this API has been disallowed" });
      consultasORS[url.pathname] = (consultasORS[url.pathname] ?? 0) + 1;
      const lugares = { "buenos aires": ["Buenos Aires, CABA, Argentina", -58.38, -34.6], bariloche: ["San Carlos de Bariloche, RN, Argentina", -71.31, -41.13] };
      const feature = (l) => ({ geometry: { coordinates: [l[1], l[2]] }, properties: { label: l[0] } });
      if (url.pathname === "/ors/pelias/v1/search") {
        const l = lugares[(url.searchParams.get("text") ?? "").trim().toLowerCase()];
        return enviar(200, { features: l ? [feature(l)] : [] });
      }
      if (url.pathname === "/ors/pelias/v1/autocomplete") {
        const t = (url.searchParams.get("text") ?? "").trim().toLowerCase();
        const extra = { barilari: ["Barilari, BA, Argentina", -60.2, -35.1] };
        return enviar(200, { features: Object.entries({ ...lugares, ...extra }).filter(([k]) => k.startsWith(t)).map(([, l]) => feature(l)) });
      }
      if (url.pathname === "/ors/openrouteservice/v2/directions/driving-hgv") {
        await cuerpo(req);
        return enviar(200, { routes: [{ summary: { distance: 1579612.4 } }] });
      }
      return enviar(404, {});
    }
    if (url.pathname === "/auth/v1/signup") {
      // Como Supabase con "Confirm email" activado: crea el usuario sin confirmar y no da sesión.
      const { email, password } = await cuerpo(req);
      if (!password || password.length < 6) return enviar(422, { code: "weak_password", error_code: "weak_password", msg: "Password should be at least 6 characters" });
      const { rows: [existente] } = await pool.query("select id, email from auth.users where email = $1", [email]);
      if (existente) return enviar(200, { ...usuario(existente), identities: [] }); // Supabase no revela si existe
      const { rows: [nuevo] } = await pool.query(
        "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, null) returning id, email", [email]);
      claves.set(email, password);
      console.log(`REGISTRO ${email}`);
      return enviar(200, { ...usuario(nuevo), identities: [{ id: nuevo.id }], confirmation_sent_at: new Date().toISOString() });
    }
    // «Olvidé mi contraseña»: como Supabase, responde igual exista o no el email. Guarda el link que
    // iría en el mail (token_hash) y el código para el link por defecto (code, mismo navegador).
    if (url.pathname === "/auth/v1/recover") {
      const { email, code_challenge } = await cuerpo(req);
      const { rows: [u] } = await pool.query("select id, email from auth.users where email = $1", [email]);
      if (u) {
        const hash = crypto.randomBytes(16).toString("hex");
        const codigo = crypto.randomUUID();
        recuperaciones.set(hash, u);
        codigos.set(codigo, { u, desafio: code_challenge });
        ultimoMail.set(email, { token_hash: hash, code: codigo, redirect_to: url.searchParams.get("redirect_to") });
        console.log(`RECUPERAR ${email}`);
      }
      return enviar(200, {});
    }
    if (url.pathname === "/_mail") return enviar(200, ultimoMail.get(url.searchParams.get("email")) ?? {}); // para las pruebas
    if (url.pathname === "/auth/v1/verify" && req.method === "POST") {
      const { type, token_hash } = await cuerpo(req);
      const u = type === "recovery" ? recuperaciones.get(token_hash) : null;
      if (!u) return enviar(403, { code: "otp_expired", error_code: "otp_expired", msg: "Email link is invalid or has expired" });
      recuperaciones.delete(token_hash); // se usa una sola vez
      return enviar(200, { access_token: token(u, "otp"), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: refresco(u, "otp"), user: usuario(u) });
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
      const { auth_code, code_verifier } = await cuerpo(req);
      const g = codigos.get(auth_code);
      const desafio = crypto.createHash("sha256").update(String(code_verifier ?? "")).digest("base64url");
      if (!g || (g.desafio && g.desafio !== desafio)) return enviar(400, { code: "flow_state_not_found", error_code: "flow_state_not_found", msg: "invalid flow state" });
      codigos.delete(auth_code);
      const u = g.u;
      return enviar(200, { access_token: token(u, "recovery"), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: refresco(u, "recovery"), user: usuario(u) });
    }
    if (url.pathname === "/auth/v1/user" && req.method === "PUT") {
      const c = leerToken(req);
      if (!c) return enviar(401, { code: "bad_jwt", msg: "invalid" });
      const { password } = await cuerpo(req);
      if (password && password === (claves.get(c.email) ?? PASSWORD)) return enviar(422, { code: "same_password", error_code: "same_password", msg: "New password should be different" });
      if (password) claves.set(c.email, password);
      console.log(`CLAVE NUEVA ${c.email}`);
      return enviar(200, usuario({ id: c.sub, email: c.email }));
    }
    if (req.method === "OPTIONS") return enviar(204); // permisos del navegador (CORS) antes de cualquier pedido
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      // Renovar la sesión: la guardia de la app la pide desde el celular cuando el pase venció.
      const { refresh_token } = await cuerpo(req);
      let u = null;
      try { u = leerB64(String(refresh_token).split(".")[1]); } catch {}
      if (!u?.id) return enviar(400, { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
      console.log(`RENOVAR ${u.email}`);
      // Como Supabase: la sesión renovada conserva cómo se identificó la persona (contraseña o llave)
      const metodo = u.metodo ?? "password";
      return enviar(200, { access_token: token(u, metodo), token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: refresco(u, metodo), user: usuario(u) });
    }
    if (url.pathname === "/auth/v1/token") {
      const { email, password } = await cuerpo(req);
      const { rows } = await pool.query("select id, email, email_confirmed_at from auth.users where email = $1", [email]);
      if (!rows[0] || password !== (claves.get(email) ?? PASSWORD)) return enviar(400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
      if (!rows[0].email_confirmed_at) return enviar(400, { code: "email_not_confirmed", error_code: "email_not_confirmed", msg: "Email not confirmed" });
      const access_token = token(rows[0]);
      return enviar(200, { access_token, token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: refresco(rows[0]), user: usuario(rows[0]) });
    }
    if (url.pathname === "/auth/v1/user") {
      const c = leerToken(req);
      if (!c) return enviar(401, { code: "bad_jwt", msg: "invalid" });
      return enviar(200, usuario({ id: c.sub, email: c.email }));
    }
    if (url.pathname === "/auth/v1/logout") return enviar(204);
    if (req.method === "OPTIONS") return enviar(204);
    if (url.pathname.startsWith("/auth/v1/passkeys")) return await passkeys(req, url, enviar);
    if (url.pathname.startsWith("/storage/v1/")) return await storage(req, url, enviar);

    const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname);
    if (rpc) {
      const pase = leerToken(req);
      const sub = pase?.sub;
      const args = await cuerpo(req);
      const claves = Object.keys(args);
      // Listas de textos (por ejemplo, uuid[]) van como arreglo de Postgres; el resto de los objetos, como jsonb.
      // Una lista vacía es ambigua: se mira el tipo del parámetro (jsonb → '[]', si no '{}').
      const tipos = claves.some((k) => Array.isArray(args[k]) && args[k].length === 0) ? await tiposDeParametros(rpc[1]) : {};
      const valores = claves.map((k) => {
        const v = args[k];
        if (Array.isArray(v) && v.length === 0 && tipos[k] === "jsonb") return "[]";
        if (Array.isArray(v) && v.every((x) => typeof x === "string")) return v;
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      });
      const sql = `select public.${rpc[1]}(${claves.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
      const filas = await comoUsuario(sub, async (c) => (await c.query(sql, valores)).rows, pase);
      return enviar(200, filas[0].r);
    }

    const m = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    if (m) {
      const sub = leerToken(req)?.sub;
      // Alta de una fila (como PostgREST): insert con RLS y, si pide `select`, devuelve esas columnas.
      if (req.method === "POST") {
        const fila = await cuerpo(req);
        const cols = Object.keys(fila).filter((k) => /^[a-z_]+$/.test(k));
        const devolver = (url.searchParams.get("select") ?? "id").split(",").filter((k) => /^[a-z_]+$/.test(k));
        const sql = `insert into public.${m[1]} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning ${devolver.join(", ")}`;
        const filas = await comoUsuario(sub, async (c) => (await c.query(sql, cols.map((k) => fila[k]))).rows);
        return (req.headers.accept ?? "").includes("vnd.pgrst.object") ? enviar(201, filas[0]) : enviar(201, filas);
      }
      const { sql, valores } = traducir(m[1], url.searchParams);
      const filas = await comoUsuario(sub, async (c) => (await c.query(sql, valores)).rows);
      const rango = { "content-range": `0-${Math.max(filas.length - 1, 0)}/${filas.length}` };
      if (req.method === "HEAD") return enviar(200, undefined, rango);
      if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) {
        return filas.length === 1 ? enviar(200, filas[0]) : enviar(406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
      }
      return enviar(200, filas, rango);
    }
    enviar(404, { msg: "no simulado: " + url.pathname });
  } catch (e) {
    console.error("ERROR", e.code, e.message);
    enviar(400, { message: e.message, code: e.code ?? "XX000" });
  }
}).listen(PUERTO, () => console.log(`Supabase simulado en :${PUERTO} (base ${pool.options.database})`));
