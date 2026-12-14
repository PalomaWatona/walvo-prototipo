-- Dos tipos nuevos de movimiento del saldo para el programa de referidos (migración 20261214020100):
--   bono_referido:   lo que recibe quien invitó a alguien a Walvo.
--   bono_bienvenida: lo que recibe la persona invitada.
-- Van en un archivo aparte porque un valor nuevo de un enum no se puede usar en la misma transacción
-- en que se agrega.
alter type tipo_movimiento_saldo add value if not exists 'bono_referido';
alter type tipo_movimiento_saldo add value if not exists 'bono_bienvenida';
