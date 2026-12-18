-- Vendas (Financeiro): relatório de produtos vendidos, importado do software
-- de vendas. Um período (ex.: 1 a 30/11) e uma linha por produto vendido.
-- Só Administrador e Gestor Geral, como o resto do Financeiro.

create table public.vendas_periodos (
  id uuid primary key default gen_random_uuid(),
  inicio date not null,
  fim date not null,
  total_produtos numeric(14,2) not null,
  importado_por uuid references public.profiles(id) default auth.uid(),
  importado_em timestamptz not null default now(),
  unique (inicio, fim),
  check (fim >= inicio)
);

create table public.vendas_itens (
  id uuid primary key default gen_random_uuid(),
  periodo_id uuid not null references public.vendas_periodos(id) on delete cascade,
  codigo text,
  produto text not null,
  preco_unitario numeric(12,2) not null,
  quantidade numeric(12,3) not null,
  total numeric(14,2) not null
);
create index vendas_itens_periodo_idx on public.vendas_itens (periodo_id);

alter table public.vendas_periodos enable row level security;
alter table public.vendas_itens enable row level security;

create policy "vendas_periodos_admin_all" on public.vendas_periodos for all using (public.is_admin()) with check (public.is_admin());
create policy "vendas_itens_admin_all" on public.vendas_itens for all using (public.is_admin()) with check (public.is_admin());

create trigger audit_vendas_periodos after insert or update or delete on public.vendas_periodos
  for each row execute function public.audit_trigger_fn();
