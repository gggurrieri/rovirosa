// Que ninguna pantalla, acción ni descarga privada quede sin guardia. Ya no hay un proxy que
// revise todo antes: si alguien agrega una pantalla y se olvida de la guardia, esta prueba falla
// y el cambio no se puede unir.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : [p];
  });
}

const PRIVADAS = ["app/(app)", "app/muestra"];
const todos = PRIVADAS.flatMap((d) => archivos(d));

/** Cuerpo de cada función exportada (hasta la próxima exportación): alcanza para revisar la primera línea. */
function funcionesExportadas(texto: string, patron: RegExp) {
  return [...texto.matchAll(patron)].map((m) => ({ nombre: m[1], cuerpo: texto.slice(m.index!, m.index! + 400) }));
}

describe("guardia en todo lo privado", () => {
  it("cada pantalla y layout de la app empieza con exigirApp()", () => {
    const paginas = todos.filter((f) => /\/(page|layout)\.tsx$/.test(f));
    expect(paginas.length).toBeGreaterThan(40);
    const sin = paginas.filter((f) => {
      const [, cuerpo = ""] = readFileSync(f, "utf8").split(/export default async function/);
      // La guardia va antes de leer datos: dentro de las primeras líneas de la función.
      return !/^[^{]*\{[^]*?await exigirApp\(\)/.test(cuerpo.slice(0, 600));
    });
    // El layout de configuración y el de mantenimiento cuelgan del de la app: igual se revisan.
    expect(sin).toEqual([]);
  });

  it("cada acción del servidor de la app llama a exigirAppAccion() al empezar", () => {
    const acciones = todos.filter((f) => /\.tsx?$/.test(f) && /^\s*["']use server["']/.test(readFileSync(f, "utf8")));
    expect(acciones.length).toBeGreaterThan(10);
    const sin = acciones.flatMap((f) =>
      funcionesExportadas(readFileSync(f, "utf8"), /export async function (\w+)\(/g)
        .filter((fn) => !/\)[^{]*\{\s*await exigirAppAccion\(\);/.test(fn.cuerpo.replace(/\([^]*?\)\s*(:\s*Promise<[^>]*>)?\s*\{/, ") {")))
        .map((fn) => `${f}: ${fn.nombre}`),
    );
    expect(sin).toEqual([]);
  });

  it("cada ruta privada (descargas) empieza con exigirAppRuta()", () => {
    const rutas = todos.filter((f) => /\/route\.ts$/.test(f));
    expect(rutas.length).toBeGreaterThan(5);
    const sin = rutas.flatMap((f) =>
      funcionesExportadas(readFileSync(f, "utf8"), /export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\(/g)
        .filter((fn) => !/\{\s*const guardia = await exigirAppRuta\(\w+\);\s*if \("respuesta" in guardia\) return guardia\.respuesta;/.test(fn.cuerpo))
        .map((fn) => `${f}: ${fn.nombre}`),
    );
    expect(sin).toEqual([]);
  });

  it("no hay acciones exportadas de otra forma (export const, export default) que la prueba no vea", () => {
    const raras = todos.filter((f) => {
      const t = readFileSync(f, "utf8");
      return /^\s*["']use server["']/.test(t) && /export\s+(const|let|default|\{)/.test(t);
    });
    expect(raras).toEqual([]);
  });

  it("no hay acciones del servidor fuera de las carpetas conocidas", () => {
    // Una acción se puede llamar por POST desde cualquier dirección: si aparece una nueva carpeta
    // con "use server", hay que sumarla a PRIVADAS (con guardia) o a esta lista de públicas.
    const PUBLICAS = ["app/entrega", "app/login", "app/registro"];
    const conAcciones = ["app", "components", "lib"]
      .flatMap((d) => archivos(d))
      .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts") && !f.startsWith("lib/guardia"))
      .filter((f) => /["']use server["']/.test(readFileSync(f, "utf8")));
    const fuera = conAcciones.filter((f) => ![...PRIVADAS, ...PUBLICAS].some((d) => f.startsWith(`${d}/`)));
    expect(fuera).toEqual([]);
  });

  it("las acciones escritas adentro de una pantalla también pasan por la guardia", () => {
    // "use server" dentro de una función: tiene que llamar a algo que ya tenga la guardia
    // (una acción de un archivo de acciones) o llamarla directamente.
    const sueltas = todos
      .filter((f) => /\.tsx$/.test(f))
      .flatMap((f) => {
        const texto = readFileSync(f, "utf8");
        return [...texto.matchAll(/async function (\w+)\([^)]*\)[^{]*\{\s*["']use server["'];\s*([^]*?)\n {2}\}/g)].map((m) => ({ f, nombre: m[1], cuerpo: m[2], texto }));
      });
    const sin = sueltas.filter(({ cuerpo, texto }) => {
      if (cuerpo.includes("exigirAppAccion()")) return false;
      const llamada = /return (\w+)\(/.exec(cuerpo)?.[1];
      // La función que llama tiene que venir de un archivo de acciones de la app (con guardia).
      return !llamada || !new RegExp(`import \\{[^}]*\\b${llamada}\\b[^}]*\\} from "\\./actions"`).test(texto);
    });
    expect(sin.map((s) => `${s.f}: ${s.nombre}`)).toEqual([]);
  });
});
