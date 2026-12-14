-- 0068_telegram_pagamentos.sql
-- Aviso no Telegram, às 8h (Brasília = 11:00 UTC), das contas que vencem no dia:
-- compras a prazo e boletos de despesas. Vai só aos destinos de "todos os
-- setores" com a opção ligada.

alter table public.notificacao_destinos
  add column avisar_pagamentos boolean not null default true;

select cron.schedule(
  'telegram-pagamentos-do-dia',
  '0 11 * * *',
  $$select public.disparar_telegram('{"tipo":"pagamentos"}'::jsonb)$$
);
