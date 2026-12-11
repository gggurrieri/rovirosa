-- =============================================================================
-- Tour guiado: interruptor por empresa (backoffice)
-- =============================================================================
-- El tour explica cada pantalla la primera vez que alguien entra (y se repite con «?»).
-- Qué tours ya vio cada persona se guarda en su dispositivo (localStorage): el del celular y el
-- de la computadora son distintos. Acá solo se suma al catálogo para prenderlo o apagarlo por
-- empresa desde el backoffice. Sin tablas nuevas ni permisos nuevos.

insert into public.funciones (clave, nombre, descripcion, por_defecto, depende_de, orden) values
  ('tour', 'Tour guiado', 'Explica cada pantalla la primera vez que alguien entra; se repite con «?».', true, null, 11)
on conflict (clave) do nothing;
