// Que ninguna pantalla, acción ni descarga privada quede sin guardia. Ya no hay un proxy que
// revise todo antes: si alguien agrega una pantalla y se olvida de la guardia, esta prueba falla
// y el cambio no se puede unir.
// Se analiza el código con el compilador de TypeScript (no con expresiones regulares): la guardia
// tiene que ser la PRIMERA instrucción de cada función, no aparecer "por ahí cerca".
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : [p];
  });
}

const PRIVADAS = ["app/(app)"];
/** Con acciones o rutas que no piden sesión a propósito (tienen su propio control). */
// recuperar: pide el mail (misma respuesta exista o no el email). nueva-clave: exige la sesión del
// link del mail de recuperación (puedeElegirClave), no la de la app. ayuda: temas fijos sin datos;
// el voto solo llega con la clave que dio la base al abrir el tema. seguimiento: «Pedir lugar» con
// la anon key; pedir_lugar valida el token del link, la salida (clave opaca), los lugares y los
// límites (1 por minuto por link, 5 por día por cliente, 100 por día por empresa).
const PUBLICAS = ["app/entrega", "app/login", "app/registro", "app/recuperar", "app/nueva-clave", "app/ayuda"];
// Archivos públicos sueltos (no la carpeta entera): una acción nueva en /seguimiento tiene que pasar por acá.
const PUBLICOS_SUELTOS = ["app/seguimiento/[token]/actions.ts"];
const codigo = ["app", "components", "lib"]
  .flatMap((d) => archivos(d))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
const privado = (f: string) => PRIVADAS.some((d) => f.startsWith(`${d}/`));

const fuente = (f: string) =>
  ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

const esDirectiva = (s: ts.Statement | undefined, texto: string) =>
  !!s && ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression) && s.expression.text === texto;

/** ¿El archivo entero es de acciones ("use server" arriba de todo, aunque haya comentarios antes)? */
const archivoDeAcciones = (sf: ts.SourceFile) => {
  for (const s of sf.statements) {
    if (esDirectiva(s, "use server")) return true;
    if (!(ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression))) return false;
  }
  return false;
};

/** `await nombre(...)` (suelto o asignado a una constante). */
function esAwaitDe(s: ts.Statement | undefined, nombre: string, arg?: string) {
  if (!s) return false;
  let e: ts.Expression | undefined;
  if (ts.isExpressionStatement(s)) e = s.expression;
  else if (ts.isVariableStatement(s) && s.declarationList.declarations.length === 1) e = s.declarationList.declarations[0].initializer;
  if (!e || !ts.isAwaitExpression(e) || !ts.isCallExpression(e.expression)) return false;
  const llamada = e.expression;
  if (!ts.isIdentifier(llamada.expression) || llamada.expression.text !== nombre) return false;
  return arg === undefined ? llamada.arguments.length === 0 : llamada.arguments.length === 1 && llamada.arguments[0].getText() === arg;
}

const modificador = (n: ts.Node, k: ts.SyntaxKind) => ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some((m) => m.kind === k);

/** Las exportaciones de un archivo: funciones con su cuerpo, o "otras" (que la prueba no sabe revisar). */
function exportaciones(sf: ts.SourceFile) {
  const funciones: { nombre: string; cuerpo: ts.NodeArray<ts.Statement>; esDefault: boolean }[] = [];
  const otras: string[] = [];
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && modificador(s, ts.SyntaxKind.ExportKeyword) && s.body) {
      funciones.push({ nombre: s.name?.text ?? "default", cuerpo: s.body.statements, esDefault: modificador(s, ts.SyntaxKind.DefaultKeyword) });
    } else if (ts.isVariableStatement(s) && modificador(s, ts.SyntaxKind.ExportKeyword)) {
      s.declarationList.declarations.forEach((d) => otras.push(d.name.getText()));
    } else if (ts.isExportAssignment(s) || (ts.isExportDeclaration(s) && !s.isTypeOnly)) {
      otras.push(s.getText().slice(0, 60));
    }
  }
  return { funciones, otras };
}

/** Constantes de configuración de Next que se pueden exportar de una pantalla o ruta. */
const CONFIG_NEXT = /^(dynamic|revalidate|runtime|metadata|maxDuration|fetchCache|preferredRegion|viewport)$/;

describe("guardia en todo lo privado", () => {
  it("cada pantalla y layout de la app empieza con await exigirApp()", () => {
    const paginas = codigo.filter((f) => privado(f) && /\/(page|layout)\.tsx$/.test(f));
    expect(paginas.length).toBeGreaterThan(40);
    const sin = paginas.filter((f) => {
      const def = exportaciones(fuente(f)).funciones.find((fn) => fn.esDefault);
      return !def || !esAwaitDe(def.cuerpo[0], "exigirApp");
    });
    expect(sin).toEqual([]);
  });

  it("cada acción del servidor de la app empieza con await exigirAppAccion()", () => {
    const acciones = codigo.filter((f) => privado(f) && archivoDeAcciones(fuente(f)));
    expect(acciones.length).toBeGreaterThan(10);
    const sin = acciones.flatMap((f) => {
      const { funciones, otras } = exportaciones(fuente(f));
      return [
        ...funciones.filter((fn) => !esAwaitDe(fn.cuerpo[0], "exigirAppAccion")).map((fn) => `${f}: ${fn.nombre}`),
        // export const x = async () => …, export { x }, export default: que no se cuelen sin revisar
        ...otras.map((o) => `${f}: exportación que la prueba no puede revisar (${o})`),
      ];
    });
    expect(sin).toEqual([]);
  });

  it("cada ruta privada (descargas) empieza con exigirAppRuta() y corta si no corresponde", () => {
    const rutas = codigo.filter((f) => privado(f) && /\/route\.ts$/.test(f));
    expect(rutas.length).toBeGreaterThan(5);
    const sin = rutas.flatMap((f) => {
      const { funciones, otras } = exportaciones(fuente(f));
      return [
        ...funciones
          .filter((fn) => {
            const [primera, segunda] = fn.cuerpo;
            const ini = primera && ts.isVariableStatement(primera) ? primera.declarationList.declarations[0]?.initializer : undefined;
            const param = ini && ts.isAwaitExpression(ini) && ts.isCallExpression(ini.expression) ? ini.expression.arguments[0]?.getText() : undefined;
            return !param || !esAwaitDe(primera, "exigirAppRuta", param) || segunda?.getText() !== 'if ("respuesta" in guardia) return guardia.respuesta;';
          })
          .map((fn) => `${f}: ${fn.nombre}`),
        ...otras.filter((o) => !CONFIG_NEXT.test(o)).map((o) => `${f}: exportación que la prueba no puede revisar (${o})`),
      ];
    });
    expect(sin).toEqual([]);
  });

  it("no hay acciones del servidor fuera de las carpetas conocidas", () => {
    // Una acción se puede llamar por POST desde cualquier dirección: si aparece una carpeta nueva
    // con "use server", hay que sumarla a PRIVADAS (con guardia) o a PUBLICAS (con su control).
    const conDirectiva = (f: string) => {
      const sf = fuente(f);
      let hay = archivoDeAcciones(sf);
      const visitar = (n: ts.Node) => {
        if (ts.isBlock(n) && esDirectiva(n.statements[0], "use server")) hay = true;
        if (!hay) ts.forEachChild(n, visitar);
      };
      visitar(sf);
      return hay;
    };
    const fuera = codigo
      .filter((f) => /["']use server["']/.test(readFileSync(f, "utf8")) && conDirectiva(f))
      .filter((f) => ![...PRIVADAS, ...PUBLICAS].some((d) => f.startsWith(`${d}/`)) && !PUBLICOS_SUELTOS.includes(f));
    expect(fuera).toEqual([]);
  });

  it("las acciones escritas adentro de una pantalla también pasan por la guardia", () => {
    // "use server" dentro de una función: o llama a la guardia primero, o solo devuelve la llamada
    // a una acción importada de un archivo de acciones de la app (que ya tiene la guardia).
    const sin: string[] = [];
    let encontradas = 0;
    for (const f of codigo.filter(privado)) {
      const sf = fuente(f);
      const deAcciones = new Set<string>();
      for (const s of sf.statements) {
        if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && /(^|\/)actions$/.test(s.moduleSpecifier.text)) {
          const nb = s.importClause?.namedBindings;
          if (nb && ts.isNamedImports(nb)) nb.elements.forEach((e) => deAcciones.add(e.name.text));
        }
      }
      const visitar = (n: ts.Node) => {
        const esFuncion = ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isMethodDeclaration(n);
        if (esFuncion && n.body && ts.isBlock(n.body) && esDirectiva(n.body.statements[0], "use server")) {
          encontradas++;
          const [, segunda] = n.body.statements;
          const ok =
            esAwaitDe(segunda, "exigirAppAccion") ||
            (n.body.statements.length === 2 &&
              !!segunda &&
              ts.isReturnStatement(segunda) &&
              !!segunda.expression &&
              ts.isCallExpression(segunda.expression) &&
              ts.isIdentifier(segunda.expression.expression) &&
              deAcciones.has(segunda.expression.expression.text));
          if (!ok) sin.push(`${f}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
        }
        ts.forEachChild(n, visitar);
      };
      visitar(sf);
    }
    expect(encontradas).toBeGreaterThan(0);
    expect(sin).toEqual([]);
  });
});
