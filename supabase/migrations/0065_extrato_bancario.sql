-- 0065_extrato_bancario.sql
-- Financeiro > Entradas e saídas: lançamentos importados do extrato do banco
-- (planilha da Stone). Cada linha do extrato vira um lançamento; reimportar o
-- mesmo extrato (ou um período que se sobrepõe) não duplica nada, pela chave.

create table public.extrato_lancamentos (
  id uuid primary key default gen_random_uuid(),
  -- Conta do extrato (ex.: "Stone 51051920-0").
  conta text not null,
  data_hora timestamptz not null,
  movimentacao text not null check (movimentacao in ('Crédito', 'Débito')),
  tipo text not null,
  -- Com sinal: crédito positivo, débito negativo. A tarifa é cobrada à parte.
  valor numeric(14,2) not null,
  tarifa numeric(14,2) not null default 0,
  saldo_antes numeric(14,2),
  saldo_depois numeric(14,2),
  situacao text,
  contraparte_nome text,
  contraparte_documento text,
  contraparte_instituicao text,
  nosso_numero text,
  -- Identifica a linha do extrato: conta + data/hora + valor + saldo depois + tipo.
  chave text not null unique,
  importado_por uuid references public.profiles(id) default auth.uid(),
  importado_em timestamptz not null default now()
);
create index extrato_lancamentos_data_idx on public.extrato_lancamentos (data_hora desc);

alter table public.extrato_lancamentos enable row level security;

-- Mesmo acesso das Contas a pagar: Administrador e Gestor Geral.
create policy "extrato_lancamentos_admin_select" on public.extrato_lancamentos for select using (public.is_admin());
create policy "extrato_lancamentos_admin_insert" on public.extrato_lancamentos for insert with check (public.is_admin());
-- Apagar (ex.: importação errada): só o Administrador.
create policy "extrato_lancamentos_admin_delete" on public.extrato_lancamentos for delete using (public.is_super_admin());

create trigger audit_extrato_lancamentos after insert or update or delete on public.extrato_lancamentos
  for each row execute function public.audit_trigger_fn();

alter publication supabase_realtime add table public.extrato_lancamentos;
