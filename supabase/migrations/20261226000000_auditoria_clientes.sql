-- Altas y cambios de clientes también quedan en la auditoría (como viajes, pagos, unidades y choferes).
-- Hasta ahora no se registraban: ni la edición de la ficha ni el alta desde «Nuevo cliente» o «Nuevo viaje».
drop trigger if exists trg_aud_clientes on public.clientes;
create trigger trg_aud_clientes after insert or update on public.clientes for each row execute function public.registrar_auditoria();
