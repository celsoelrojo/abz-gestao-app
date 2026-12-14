-- 0072_precos_das_fichas_no_cadastro.sql
-- O preço passa a ser informado no cadastro do produto, não mais nas fichas.
-- Leva para estoque_custos o que já estava digitado nas fichas, só para produto
-- comprado e ainda sem preço. Com valores diferentes, vale o da ficha revisada
-- mais recentemente. Os gatilhos da 0071 recalculam as fichas.

insert into public.estoque_custos (item_id, custo_unitario, origem)
select distinct on (e.id) e.id, round(p.custo, 4), 'manual'
  from (
    select i->>'estoqueItemId' as produto, (i->>'custoUnitario')::numeric as custo, f.ultima_revisao_em::timestamptz as revisao
      from public.fichas_producao f cross join lateral jsonb_array_elements(f.ingredientes) i
    union all
    select i->>'estoqueItemId', (i->>'precoBase')::numeric / nullif((i->>'qtdBase')::numeric, 0), f.ultima_revisao_em::timestamptz
      from public.fichas_tecnicas f cross join lateral jsonb_array_elements(f.ingredientes) i
  ) p
  join public.estoque_itens e on e.id::text = p.produto
 where p.custo is not null and p.custo >= 0 and e.ficha_producao_id is null
 order by e.id, p.revisao desc nulls last, p.custo desc
on conflict (item_id) do nothing;
