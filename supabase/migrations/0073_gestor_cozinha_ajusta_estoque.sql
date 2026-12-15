-- 0073_gestor_cozinha_ajusta_estoque.sql
-- Gestor de Cozinha também usa o ajuste de estoque, nos produtos da Cozinha e
-- do Material de Limpeza. O restante continua só com o Administrador/Gestor Geral.

create policy "estoque_itens_select_limpeza_gestor_cozinha"
  on public.estoque_itens for select
  using (public.current_role_name() = 'gestor_cozinha' and categoria = 'Material de Limpeza');

create or replace function public.registrar_ajuste_estoque(
  p_item_id uuid, p_nova_quantidade numeric, p_observacao text default null
) returns public.estoque_movimentos
language plpgsql security definer set search_path = public as $$
declare
  v_item public.estoque_itens;
  v_mov public.estoque_movimentos;
  v_diferenca numeric;
begin
  if not (public.is_admin() or public.current_role_name() = 'gestor_cozinha') then
    raise exception 'Sem permissão para ajustar a quantidade em estoque';
  end if;
  if p_nova_quantidade < 0 then raise exception 'A quantidade não pode ser negativa'; end if;

  select * into v_item from public.estoque_itens where id = p_item_id for update;
  if not found then raise exception 'Item de estoque não encontrado'; end if;
  -- Gestor de Cozinha: só produtos da Cozinha e do Material de Limpeza.
  if not public.is_admin()
     and not (public.estoque_item_do_meu_setor(v_item.categoria, v_item.setores_extras) or v_item.categoria = 'Material de Limpeza') then
    raise exception 'O Gestor de Cozinha só ajusta produtos da Cozinha e do Material de Limpeza';
  end if;
  if v_item.unidade = 'Unidade' and p_nova_quantidade <> round(p_nova_quantidade) then
    raise exception 'Produto em Unidade só aceita quantidade inteira';
  end if;

  v_diferenca := p_nova_quantidade - v_item.quantidade;
  if v_diferenca = 0 then raise exception 'A nova quantidade é igual à quantidade atual'; end if;

  -- Contagem física: a garrafa aberta recomeça do zero.
  update public.estoque_itens set quantidade = p_nova_quantidade, fracao_usada = 0 where id = p_item_id;

  insert into public.estoque_movimentos (
    item_id, tipo, categoria, produto, produto_categoria, quantidade, unidade,
    data_hora, responsavel_id, responsavel_nome, observacao
  ) values (
    p_item_id, 'Ajuste de Estoque', v_item.categoria, v_item.title, v_item.produto_categoria, v_diferenca, v_item.unidade,
    now(), auth.uid(), (select nome from public.profiles where id = auth.uid()),
    'Ajuste manual: de ' || v_item.quantidade::text || ' para ' || p_nova_quantidade::text || coalesce(' — ' || nullif(trim(p_observacao), ''), '')
  ) returning * into v_mov;

  return v_mov;
end;
$$;

