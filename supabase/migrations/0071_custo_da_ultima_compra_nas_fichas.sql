-- 0071_custo_da_ultima_compra_nas_fichas.sql
-- O custo dos ingredientes das fichas segue o custo do produto no estoque
-- (estoque_custos: preço da última nota lançada, ou o ajuste feito na mão em
-- "Custos do estoque"). Feito no banco para valer a quem quer que grave a ficha,
-- inclusive gestores, que não leem a tabela de custos.
-- Produto sem custo registrado mantém o valor digitado na ficha.

create or replace function public.trg_custo_nos_ingredientes()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(jsonb_agg(
           case
             when c.custo_unitario is null then e.i
             -- Ficha de produção: custo por unidade do produto.
             when tg_table_name = 'fichas_producao' then e.i || jsonb_build_object('custoUnitario', c.custo_unitario)
             -- Ficha técnica: preço da embalagem base (sem base informada, 1 unidade).
             else e.i || jsonb_build_object(
               'qtdBase', coalesce(nullif((e.i->>'qtdBase')::numeric, 0), 1),
               'precoBase', round(c.custo_unitario * coalesce(nullif((e.i->>'qtdBase')::numeric, 0), 1), 4))
           end order by e.ordem), '[]'::jsonb)
    into new.ingredientes
    from jsonb_array_elements(new.ingredientes) with ordinality as e(i, ordem)
    left join public.estoque_custos c on c.item_id::text = e.i->>'estoqueItemId';
  return new;
end;
$$;

create trigger custo_da_ultima_compra
  before insert or update of ingredientes on public.fichas_producao
  for each row execute function public.trg_custo_nos_ingredientes();

create trigger custo_da_ultima_compra
  before insert or update of ingredientes on public.fichas_tecnicas
  for each row execute function public.trg_custo_nos_ingredientes();

-- Custo novo de um produto: regrava as fichas que o usam (o gatilho acima aplica).
create or replace function public.trg_atualizar_fichas_com_custo()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_filtro jsonb := jsonb_build_array(jsonb_build_object('estoqueItemId', new.item_id));
begin
  if tg_op = 'UPDATE' and new.custo_unitario = old.custo_unitario then
    return new;
  end if;
  update public.fichas_producao set ingredientes = ingredientes where ingredientes @> v_filtro;
  update public.fichas_tecnicas set ingredientes = ingredientes where ingredientes @> v_filtro;
  return new;
end;
$$;

create trigger atualizar_fichas_com_custo
  after insert or update on public.estoque_custos
  for each row execute function public.trg_atualizar_fichas_com_custo();

-- ------------------------------------------------------------
-- Produto feito na casa: o custo dele é o da própria ficha de produção
-- (soma dos ingredientes ÷ rendimento) e segue para as fichas que o usam.
-- Só calcula quando TODOS os ingredientes têm quantidade e custo (zero vale).
-- ------------------------------------------------------------
alter table public.estoque_custos drop constraint estoque_custos_origem_check;
alter table public.estoque_custos add constraint estoque_custos_origem_check check (origem in ('manual', 'nota', 'ficha'));

create or replace function public.custo_da_ficha_no_produto(p_ficha_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ficha public.fichas_producao%rowtype;
  v_total numeric;
  v_completa boolean;
begin
  -- Trava contra fichas que usam uma à outra (A leva B, que leva A).
  if pg_trigger_depth() > 20 then
    return;
  end if;
  select * into v_ficha from public.fichas_producao where id = p_ficha_id;
  if not found or coalesce(v_ficha.qtd_lote_padrao, 0) <= 0 then
    return;
  end if;
  select sum((i->>'quantidade')::numeric * (i->>'custoUnitario')::numeric),
         bool_and(i->>'quantidade' is not null and i->>'custoUnitario' is not null)
    into v_total, v_completa
    from jsonb_array_elements(v_ficha.ingredientes) i;
  if v_completa is not true then
    return;
  end if;
  insert into public.estoque_custos (item_id, custo_unitario, origem)
  select e.id, round(v_total / v_ficha.qtd_lote_padrao, 4), 'ficha'
    from public.estoque_itens e
   where e.ficha_producao_id = p_ficha_id
     -- Mesma unidade do rendimento, senão o "por unidade" não vale.
     and e.unidade::text = case v_ficha.unidade_rendimento::text
           when 'Litros' then 'Litro' when 'Quilos' then 'Quilo' else 'Unidade' end
  on conflict (item_id) do update
     set custo_unitario = excluded.custo_unitario, origem = 'ficha', updated_at = now()
   where estoque_custos.custo_unitario is distinct from excluded.custo_unitario;
end;
$$;
revoke all on function public.custo_da_ficha_no_produto(uuid) from public, anon, authenticated;

create or replace function public.trg_custo_do_produto_da_casa()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'fichas_producao' then
    perform public.custo_da_ficha_no_produto(new.id);
  elsif new.ficha_producao_id is not null then
    perform public.custo_da_ficha_no_produto(new.ficha_producao_id);
  end if;
  return new;
end;
$$;

create trigger custo_do_produto_da_casa
  after insert or update of ingredientes, qtd_lote_padrao, unidade_rendimento on public.fichas_producao
  for each row execute function public.trg_custo_do_produto_da_casa();

-- Ficha nova só é ligada ao produto depois de salva.
create trigger custo_do_produto_da_casa
  after insert or update of ficha_producao_id, unidade on public.estoque_itens
  for each row execute function public.trg_custo_do_produto_da_casa();

-- Fichas que já existem (os gatilhos aplicam os custos e propagam).
update public.fichas_producao set ingredientes = ingredientes;
update public.fichas_tecnicas f set ingredientes = ingredientes
  where exists (select 1 from jsonb_array_elements(f.ingredientes) i
                join public.estoque_custos c on c.item_id::text = i->>'estoqueItemId');
