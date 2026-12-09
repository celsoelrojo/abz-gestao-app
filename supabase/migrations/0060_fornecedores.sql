-- 0060_fornecedores.sql
-- Módulo Compras: cadastro de fornecedores (nome, telefone, responsável) e os
-- produtos do estoque que cada um vende; mais a avaliação de qualidade de cada
-- item na conferência do Receber Mercadoria.

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  telefone text,
  responsavel text,
  criado_por uuid references public.profiles(id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index fornecedores_nome_uniq on public.fornecedores (lower(trim(nome)));

-- Produtos vendidos: vêm do cadastro do estoque. Excluir o produto ou o
-- fornecedor solta o vínculo.
create table public.fornecedor_produtos (
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  estoque_item_id uuid not null references public.estoque_itens(id) on delete cascade,
  primary key (fornecedor_id, estoque_item_id)
);
create index fornecedor_produtos_item_idx on public.fornecedor_produtos (estoque_item_id);

alter table public.fornecedores enable row level security;
alter table public.fornecedor_produtos enable row level security;

-- Quem enxerga a Lista de Compras (Administração e Gestor de setor) filtra por
-- fornecedor; só a Administração (Administrador + Gestor Geral) cadastra.
create policy "fornecedores_select" on public.fornecedores for select
  using (public.is_admin() or public.is_setor_manager());
create policy "fornecedores_admin_write" on public.fornecedores for all
  using (public.is_admin()) with check (public.is_admin());
create policy "fornecedor_produtos_select" on public.fornecedor_produtos for select
  using (public.is_admin() or public.is_setor_manager());
create policy "fornecedor_produtos_admin_write" on public.fornecedor_produtos for all
  using (public.is_admin()) with check (public.is_admin());

create trigger audit_fornecedores after insert or update or delete on public.fornecedores
  for each row execute function public.audit_trigger_fn();
-- O Gestor Geral não apaga direto: vira pedido de autorização (0052).
create trigger a_interceptar_exclusao_gestor_geral before delete on public.fornecedores
  for each row execute function public.interceptar_exclusao_gestor_geral();

-- Conferência de qualidade no recebimento: null = ainda não avaliado.
alter table public.pedidos_compra_itens
  add column qualidade text check (qualidade in ('ok', 'problema'));
