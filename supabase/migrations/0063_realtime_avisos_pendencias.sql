-- 0063_realtime_avisos_pendencias.sql
-- As telas escutam estas tabelas em tempo real (avisos ao Administrador e
-- pendências do Checklist apagadas); faltava incluí-las na publicação.
alter publication supabase_realtime add table public.avisos_administrador;
alter publication supabase_realtime add table public.checklist_pendencias_descartadas;
