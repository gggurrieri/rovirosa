import { describe, expect, it } from "vitest";
import { hayVersionNueva } from "./version";

describe("versión nueva", () => {
  it("avisa solo si el servidor tiene otra versión", () => {
    expect(hayVersionNueva("abc123", "def456")).toBe(true);
    expect(hayVersionNueva("abc123", "abc123")).toBe(false);
  });

  it("no avisa con respuestas raras o sin versión propia", () => {
    expect(hayVersionNueva("abc123", "")).toBe(false);
    expect(hayVersionNueva("abc123", undefined)).toBe(false);
    expect(hayVersionNueva("abc123", 42)).toBe(false);
    expect(hayVersionNueva("abc123", null)).toBe(false);
    expect(hayVersionNueva(undefined, "def456")).toBe(false);
    expect(hayVersionNueva("", "def456")).toBe(false);
  });
});
