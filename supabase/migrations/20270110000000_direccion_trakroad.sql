-- La app pasó a su dominio propio: trakroad.com.ar (trakroad.netlify.app sigue respondiendo).
-- El chequeo de salud ahora vigila la dirección nueva. Solo cambia si todavía tenía la vieja,
-- así no pisa una dirección que alguien haya configurado a mano.
update public.plataforma_config
   set url_app = 'https://trakroad.com.ar'
 where url_app = 'https://trakroad.netlify.app';
