-- Item de nota sem produto do estoque vira produto na categoria "Outros".
-- Depois ele pode ser vinculado a um produto de verdade: saldo, custo, notas e
-- vínculos aprendidos passam para o produto escolhido.

create or replace function public.produto_outros(p_titulo text, p_unidade public.estoque_unidade)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  select id into v_id from public.estoque_itens
    where categoria = 'Outros' and lower(title) = lower(trim(p_titulo)) limit 1;
  if v_id is null then
    insert into public.estoque_itens (categoria, title, unidade)
    values ('Outros', trim(p_titulo), p_unidade) returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.produto_outros(text, public.estoque_unidade) from public, anon, authenticated;

create or replace function public.registrar_nota_compra(
  p_conta jsonb, p_itens jsonb, p_fornecedor_chave text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_item jsonb;
  v_obs text;
  v_qtd numeric;
  v_total numeric;
  v_produto uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas o Administrador pode lançar notas';
  end if;

  insert into public.contas_pagar (
    descricao, fornecedor, categoria, valor, vencimento, observacoes,
    numero_nota, chave_acesso, fornecedor_cnpj, nota_foto_path, itens_nota,
    pago_em, valor_pago, forma_pagamento, data_compra
  ) values (
    p_conta->>'descricao', nullif(p_conta->>'fornecedor', ''), coalesce(nullif(p_conta->>'categoria', ''), 'Outros'),
    (p_conta->>'valor')::numeric, (p_conta->>'vencimento')::date, nullif(p_conta->>'observacoes', ''),
    nullif(p_conta->>'numero_nota', ''), nullif(p_conta->>'chave_acesso', ''), nullif(p_conta->>'fornecedor_cnpj', ''),
    nullif(p_conta->>'nota_foto_path', ''), p_conta->'itens_nota',
    nullif(p_conta->>'pago_em', '')::date, nullif(p_conta->>'valor_pago', '')::numeric, nullif(p_conta->>'forma_pagamento', ''),
    nullif(p_conta->>'data_compra', '')::date
  ) returning id into v_id;

  v_obs := 'Nota fiscal' || coalesce(' nº ' || nullif(p_conta->>'numero_nota', ''), '')
           || coalesce(' – ' || nullif(p_conta->>'fornecedor', ''), '');

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    v_qtd := (v_item->>'quantidade')::numeric;
    v_total := coalesce(nullif(v_item->>'valor_total', '')::numeric, 0);

    -- Sem vínculo: vira (ou reaproveita) um produto "Outros" do estoque.
    if nullif(v_item->>'estoque_item_id', '') is null then
      if nullif(trim(v_item->>'novo_titulo'), '') is null then continue; end if;
      v_produto := public.produto_outros(v_item->>'novo_titulo', (v_item->>'nova_unidade')::public.estoque_unidade);
      v_item := jsonb_set(v_item, '{estoque_item_id}', to_jsonb(v_produto::text));
      update public.contas_pagar
        set itens_nota = jsonb_set(itens_nota, array[v_item->>'indice', 'estoque_item_id'], to_jsonb(v_produto::text))
        where id = v_id;
    end if;

    if coalesce((v_item->>'dar_entrada')::boolean, false) and v_qtd > 0 then
      perform public.registrar_entrada_estoque(
        (v_item->>'estoque_item_id')::uuid, v_qtd,
        'Entrada por Recebimento', now(), null, null, v_obs, null, null
      );
      if v_total > 0 then
        insert into public.estoque_custos (item_id, custo_unitario, origem)
        values ((v_item->>'estoque_item_id')::uuid, round(v_total / v_qtd, 4), 'nota')
        on conflict (item_id)
          do update set custo_unitario = excluded.custo_unitario, origem = 'nota', updated_at = now();
      end if;
    end if;
    if nullif(p_fornecedor_chave, '') is not null and nullif(v_item->>'descricao_norm', '') is not null then
      insert into public.nota_mapeamentos (fornecedor_chave, descricao_norm, estoque_item_id, fator)
      values (
        p_fornecedor_chave, v_item->>'descricao_norm', (v_item->>'estoque_item_id')::uuid,
        coalesce(nullif(v_item->>'fator', '')::numeric, 1)
      )
      on conflict (fornecedor_chave, descricao_norm)
        do update set estoque_item_id = excluded.estoque_item_id, fator = excluded.fator, updated_at = now();
    end if;
  end loop;

  return v_id;
end;
$$;

-- Itens de notas antigas, lançadas sem produto.
--   p_itens : [{ titulo, unidade, fornecedor_chave, descricao_norm, linhas: [{ conta_id, indice }] }]
create or replace function public.criar_produtos_outros(p_itens jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_item jsonb;
  v_linha jsonb;
  v_produto uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas o Administrador pode criar produtos a partir de notas';
  end if;
  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_produto := public.produto_outros(v_item->>'titulo', (v_item->>'unidade')::public.estoque_unidade);
    for v_linha in select * from jsonb_array_elements(v_item->'linhas') loop
      update public.contas_pagar
        set itens_nota = jsonb_set(itens_nota, array[v_linha->>'indice', 'estoque_item_id'], to_jsonb(v_produto::text))
        where id = (v_linha->>'conta_id')::uuid and itens_nota->((v_linha->>'indice')::int) is not null;
    end loop;
    if nullif(v_item->>'fornecedor_chave', '') is not null and nullif(v_item->>'descricao_norm', '') is not null then
      insert into public.nota_mapeamentos (fornecedor_chave, descricao_norm, estoque_item_id)
      values (v_item->>'fornecedor_chave', v_item->>'descricao_norm', v_produto)
      on conflict (fornecedor_chave, descricao_norm)
        do update set estoque_item_id = excluded.estoque_item_id, updated_at = now();
    end if;
  end loop;
end;
$$;
revoke all on function public.criar_produtos_outros(jsonb) from public, anon;
grant execute on function public.criar_produtos_outros(jsonb) to authenticated;

--   p_quantidade : saldo do "Outros" já convertido para a unidade do destino
--   p_fator      : unidades do destino por 1 do "Outros" (corrige os vínculos)
create or replace function public.vincular_produto_outros(
  p_outros_id uuid, p_destino_id uuid, p_quantidade numeric, p_fator numeric
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_origem public.estoque_itens;
  v_custo numeric;
begin
  if not public.is_admin() then
    raise exception 'Apenas o Administrador pode vincular produtos';
  end if;
  select * into v_origem from public.estoque_itens where id = p_outros_id for update;
  if not found or v_origem.categoria <> 'Outros' then
    raise exception 'Este produto já não está em "Outros". Feche e abra a lista de novo.';
  end if;
  if p_outros_id = p_destino_id or not exists (select 1 from public.estoque_itens where id = p_destino_id) then
    raise exception 'Item de estoque não encontrado';
  end if;

  if v_origem.quantidade > 0 and p_quantidade > 0 then
    select custo_unitario into v_custo from public.estoque_custos where item_id = p_outros_id;
    perform public.registrar_entrada_estoque(
      p_destino_id, p_quantidade, 'Entrada por Recebimento', now(), null, null,
      'Transferido de Outros: ' || v_origem.title, null, null
    );
    if v_custo > 0 then
      insert into public.estoque_custos (item_id, custo_unitario, origem)
      values (p_destino_id, round(v_custo * v_origem.quantidade / p_quantidade, 4), 'nota')
      on conflict (item_id)
        do update set custo_unitario = excluded.custo_unitario, origem = 'nota', updated_at = now();
    end if;
  end if;

  update public.contas_pagar c
    set itens_nota = (
      select jsonb_agg(
        case when x.item->>'estoque_item_id' = p_outros_id::text
          then jsonb_set(x.item, '{estoque_item_id}', to_jsonb(p_destino_id::text))
          else x.item end
        order by x.pos)
      from jsonb_array_elements(c.itens_nota) with ordinality as x(item, pos)
    )
    where c.itens_nota @> jsonb_build_array(jsonb_build_object('estoque_item_id', p_outros_id::text));

  update public.nota_mapeamentos
    set estoque_item_id = p_destino_id,
        fator = greatest(round(fator * coalesce(nullif(p_fator, 0), 1), 4), 0.0001),
        updated_at = now()
    where estoque_item_id = p_outros_id;

  -- Zera antes: se quem vincula é o Gestor Geral, a exclusão vira pedido ao
  -- Administrador e o saldo não pode ficar contado duas vezes.
  update public.estoque_itens set quantidade = 0 where id = p_outros_id;
  delete from public.estoque_itens where id = p_outros_id;
end;
$$;
revoke all on function public.vincular_produto_outros(uuid, uuid, numeric, numeric) from public, anon;
grant execute on function public.vincular_produto_outros(uuid, uuid, numeric, numeric) to authenticated;
