# Origen y uso en TrakRoad

- **Fuente:** https://github.com/supabase/agent-skills, carpeta `skills/supabase-postgres-best-practices`.
- **Versión:** etiqueta `supabase-postgres-best-practices-v1.6.0` (commit `1207767388a0ffb55f21fb4e6988fee96942431d`, publicada el 30/07/2026). Copiada sin cambios. Licencia MIT (`LICENSE`).
- **Revisada a mano** antes de sumarla: solo reglas y ejemplos de SQL, sin comandos que bajen cosas ni pedidos de claves. Los links apuntan a supabase.com, postgresql.org y github.com.
- **No se sumó** la skill general `supabase` del mismo repo: propone cambiar el esquema con `execute_sql` (en TrakRoad eso es la base de producción), usa la CLI de Supabase y abre issues en GitHub.
- **Para actualizarla:** copiar otra etiqueta `supabase-postgres-best-practices-v*` con al menos dos semanas de publicada, leer el diff y actualizar este archivo.

## Las reglas de la casa mandan

Es una guía, no una orden. Si algo choca con `CLAUDE.md`, gana `CLAUDE.md`. Choques conocidos:

- **Claves primarias `uuid` al azar (`gen_random_uuid()`)**: la guía prefiere enteros o UUIDv7. En TrakRoad se quedan como están: los ids viajan en las URL y que sean imposibles de adivinar suma seguridad. Con el volumen de una transportista el costo de inserción no se nota.
- **Funciones `security definer` en `public`**: la guía sugiere un esquema no expuesto. En TrakRoad viven en `public` con `search_path` fijo, `revoke` de `public` y `anon`, y chequeo de empresa y rol adentro (lo revisa el agente de seguridad).
- **Cambios de esquema**: siempre en una migración nueva en `supabase/migrations/`, probada local antes de producción. Nunca directo con `execute_sql`.
- **Nada se borra**: las reglas sobre `DELETE`, particiones o limpieza de datos no aplican a datos de la app.
