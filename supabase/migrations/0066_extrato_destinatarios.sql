-- 0066_extrato_destinatarios.sql
-- Entradas e saídas: categoria de cada destinatário dos pagamentos do extrato.
-- Classificado uma vez, vale para todos os pagamentos dele (antigos e futuros).
-- A chave é a mesma que a tela calcula: CNPJ (só dígitos) ou, para pessoa
-- física (CPF mascarado no extrato), CPF mascarado + nome.

create table public.extrato_destinatarios (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique,
  nome text not null,
  documento text,
  categoria text not null,
  atualizado_por uuid references public.profiles(id) default auth.uid(),
  atualizado_em timestamptz not null default now()
);

alter table public.extrato_destinatarios enable row level security;
create policy "extrato_destinatarios_admin_select" on public.extrato_destinatarios for select using (public.is_admin());
create policy "extrato_destinatarios_admin_insert" on public.extrato_destinatarios for insert with check (public.is_admin());
create policy "extrato_destinatarios_admin_update" on public.extrato_destinatarios for update using (public.is_admin()) with check (public.is_admin());
create policy "extrato_destinatarios_admin_delete" on public.extrato_destinatarios for delete using (public.is_super_admin());

create trigger audit_extrato_destinatarios after insert or update or delete on public.extrato_destinatarios
  for each row execute function public.audit_trigger_fn();

alter publication supabase_realtime add table public.extrato_destinatarios;

-- CNPJ da própria conta do extrato: Pix para ele é transferência entre contas
-- da empresa, não pagamento. Reimportar um extrato preenche os já gravados.
alter table public.extrato_lancamentos add column conta_documento text;
create policy "extrato_lancamentos_admin_update" on public.extrato_lancamentos for update using (public.is_admin()) with check (public.is_admin());
