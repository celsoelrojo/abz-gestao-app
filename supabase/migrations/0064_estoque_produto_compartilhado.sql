-- 0064_estoque_produto_compartilhado.sql
-- Produto usado por mais de um setor (ex.: limão no Bar e na Cozinha): um só
-- cadastro e um só saldo, que aparece no estoque de cada setor marcado.
-- estoque_itens.categoria continua sendo o setor "dono" do cadastro;
-- setores_extras são os outros setores que também usam o produto.

alter table public.estoque_itens
  add column setores_extras public.estoque_categoria[] not null default '{}';

-- O usuário logado (não administrador) usa este produto?
create or replace function public.estoque_item_do_meu_setor(p_categoria public.estoque_categoria, p_extras public.estoque_categoria[])
returns boolean
language sql stable security definer set search_path = public as $$
  select public.user_setor() is not null
    and (p_categoria::text = public.user_setor()::text or public.user_setor()::text = any (p_extras::text[]));
$$;

-- Setor gravado no movimento: o de quem lançou, se for um dos setores do
-- produto (assim a Cozinha vê no histórico dela a retirada que fez); senão o dono.
create or replace function public.setor_do_movimento(p_item public.estoque_itens)
returns public.estoque_categoria
language sql stable security definer set search_path = public as $$
  select case
    when public.user_setor() is not null and public.user_setor()::text = any (p_item.setores_extras::text[])
      then public.user_setor()::text::public.estoque_categoria
    else p_item.categoria
  end;
$$;

drop policy "estoque_itens_select" on public.estoque_itens;
create policy "estoque_itens_select"
  on public.estoque_itens for select
  using (public.is_admin() or public.estoque_item_do_meu_setor(categoria, setores_extras));

drop policy "estoque_itens_update" on public.estoque_itens;
create policy "estoque_itens_update"
  on public.estoque_itens for update
  using (public.is_admin() or (public.is_setor_manager() and public.estoque_item_do_meu_setor(categoria, setores_extras)))
  with check (public.is_admin() or (public.is_setor_manager() and public.estoque_item_do_meu_setor(categoria, setores_extras)));

-- Entrada e retirada: vale para qualquer setor do produto.
create or replace function public.registrar_entrada_estoque(
  p_item_id uuid, p_quantidade numeric, p_tipo text, p_data_hora timestamptz,
  p_numero_lote text default null, p_validade date default null,
  p_observacao text default null, p_tarefa_origem_id bigint default null, p_lote_id uuid default null
) returns public.estoque_movimentos
language plpgsql security definer set search_path = public as $$
declare
  v_item public.estoque_itens;
  v_mov public.estoque_movimentos;
begin
  select * into v_item from public.estoque_itens where id = p_item_id for update;
  if not found then raise exception 'Item de estoque não encontrado'; end if;
  if not (public.is_admin() or public.estoque_item_do_meu_setor(v_item.categoria, v_item.setores_extras)) then
    raise exception 'Sem permissão para lançar entrada nesta categoria';
  end if;
  if v_item.unidade = 'Unidade' and p_quantidade <> round(p_quantidade) then
    raise exception 'Produto em Unidade só aceita quantidade inteira';
  end if;

  update public.estoque_itens
    set quantidade = quantidade + p_quantidade, validade = coalesce(p_validade, validade)
    where id = p_item_id;

  insert into public.estoque_movimentos (
    item_id, tipo, categoria, produto, produto_categoria, quantidade, unidade,
    data_hora, numero_lote, validade, responsavel_id, responsavel_nome, observacao, tarefa_origem_id, lote_id
  ) values (
    p_item_id, p_tipo, public.setor_do_movimento(v_item), v_item.title, v_item.produto_categoria, p_quantidade, v_item.unidade,
    p_data_hora, p_numero_lote, p_validade, auth.uid(), (select nome from public.profiles where id = auth.uid()),
    p_observacao, p_tarefa_origem_id, p_lote_id
  ) returning * into v_mov;

  return v_mov;
end;
$$;

create or replace function public.registrar_saida_estoque(
  p_item_id uuid, p_quantidade numeric, p_motivo public.motivo_retirada,
  p_data_hora timestamptz, p_observacao text default null
) returns public.estoque_movimentos
language plpgsql security definer set search_path = public as $$
declare
  v_item public.estoque_itens;
  v_mov public.estoque_movimentos;
begin
  select * into v_item from public.estoque_itens where id = p_item_id for update;
  if not found then raise exception 'Item de estoque não encontrado'; end if;
  if not (public.is_admin() or (public.is_setor_manager() and public.estoque_item_do_meu_setor(v_item.categoria, v_item.setores_extras))) then
    raise exception 'Sem permissão para retirar deste setor';
  end if;
  if v_item.unidade = 'Unidade' and p_quantidade <> round(p_quantidade) then
    raise exception 'Produto em Unidade só aceita quantidade inteira';
  end if;
  if p_quantidade > v_item.quantidade then
    raise exception 'Quantidade retirada maior que o saldo disponível';
  end if;

  update public.estoque_itens set quantidade = quantidade - p_quantidade where id = p_item_id;

  insert into public.estoque_movimentos (
    item_id, tipo, categoria, produto, produto_categoria, quantidade, unidade,
    data_hora, motivo, responsavel_id, responsavel_nome, observacao
  ) values (
    p_item_id, 'Saída de Estoque', public.setor_do_movimento(v_item), v_item.title, v_item.produto_categoria, p_quantidade, v_item.unidade,
    p_data_hora, p_motivo, auth.uid(), (select nome from public.profiles where id = auth.uid()), p_observacao
  ) returning * into v_mov;

  return v_mov;
end;
$$;

-- Produção: o produto da ficha pode ser de outro setor e compartilhado com este.
create or replace function public.registrar_producao_checklist(
  p_producao_id uuid, p_quantidade numeric, p_ingredientes jsonb default '[]'::jsonb
)
returns table(lote_id uuid, movimento_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  v_producao public.fichas_producao;
  v_prefixo text;
  v_seq int;
  v_numero_lote text;
  v_agora timestamptz := now();
  v_validade timestamptz;
  v_item_id uuid;
  v_item_unidade public.estoque_unidade;
  v_lote_id uuid;
  v_mov_id uuid;
  v_nome text;
  v_ing jsonb;
  v_ing_item public.estoque_itens;
  v_ing_qtd numeric;
  v_total numeric;
begin
  select * into v_producao from public.fichas_producao where id = p_producao_id;
  if not found then raise exception 'Ficha de produção não encontrada'; end if;
  if not (public.is_admin() or v_producao.setor = public.user_setor()::text) then
    raise exception 'Sem permissão para registrar produção neste setor';
  end if;

  select coalesce(nome, '') into v_nome from public.profiles where id = auth.uid();

  select count(*) + 1 into v_seq from public.fichas_producao_lotes where ficha_id = p_producao_id;
  v_prefixo := upper(regexp_replace(coalesce(nullif(v_producao.codigo, ''), substring(v_producao.nome, 1, 3)), '[^A-Za-z0-9]', '', 'g'));
  if v_prefixo = '' then v_prefixo := 'LOTE'; end if;
  v_numero_lote := v_prefixo || '-' || to_char(v_agora, 'DDMM') || '-' || lpad(v_seq::text, 3, '0');

  if v_producao.prazo_validade is not null and v_producao.unidade_validade is not null then
    v_validade := case v_producao.unidade_validade
      when 'Horas' then v_agora + (v_producao.prazo_validade || ' hours')::interval
      when 'Dias' then v_agora + (v_producao.prazo_validade || ' days')::interval
      when 'Semanas' then v_agora + (v_producao.prazo_validade * 7 || ' days')::interval
      when 'Meses' then v_agora + (v_producao.prazo_validade || ' months')::interval
      else null
    end;
  end if;

  insert into public.fichas_producao_lotes (
    ficha_id, numero_lote, data_hora_producao, responsavel, quantidade_produzida, data_hora_validade, observacao
  ) values (
    p_producao_id, v_numero_lote, v_agora, v_nome,
    p_quantidade::text || ' ' || coalesce(v_producao.unidade_rendimento, ''), v_validade,
    'Registrado automaticamente ao concluir a tarefa do Checklist.'
  ) returning id into v_lote_id;

  select id, unidade into v_item_id, v_item_unidade from public.estoque_itens
    where ficha_producao_id = p_producao_id
      and (categoria = v_producao.setor::public.estoque_categoria or v_producao.setor::public.estoque_categoria = any (setores_extras))
    order by (categoria = v_producao.setor::public.estoque_categoria) desc
    limit 1;
  if v_item_id is null then
    raise exception 'Nenhum produto de Estoque está vinculado a esta ficha de produção. Cadastre o produto remanufaturado (Estoque > Cadastrar Produto) antes de concluir esta tarefa.';
  end if;

  update public.estoque_itens
    set quantidade = quantidade + p_quantidade, validade = coalesce(v_validade::date, validade)
    where id = v_item_id;

  insert into public.estoque_movimentos (
    item_id, tipo, categoria, produto, quantidade, unidade, data_hora, numero_lote, validade,
    responsavel_id, responsavel_nome, lote_id
  ) values (
    v_item_id, 'Entrada por Produção', v_producao.setor::public.estoque_categoria, v_producao.nome, p_quantidade, v_item_unidade,
    v_agora, v_numero_lote, v_validade::date, auth.uid(), v_nome, v_lote_id
  ) returning id into v_mov_id;

  for v_ing in select * from jsonb_array_elements(coalesce(p_ingredientes, '[]'::jsonb))
  loop
    v_ing_qtd := round((v_ing->>'quantidade')::numeric, 3);
    if v_ing_qtd is null or v_ing_qtd <= 0 then continue; end if;

    select * into v_ing_item from public.estoque_itens where id = (v_ing->>'estoqueItemId')::uuid for update;
    if not found then
      raise exception 'Ingrediente não encontrado no estoque (id %)', v_ing->>'estoqueItemId';
    end if;

    if v_ing_item.unidade = 'Unidade' then
      -- Fração da garrafa aberta + o que esta produção usa. O saldo só cai pelas
      -- garrafas que acabaram; a aberta ainda conta (por isso o ceil).
      v_total := v_ing_item.fracao_usada + v_ing_qtd;
      if ceil(v_total) > v_ing_item.quantidade then
        raise exception 'Saldo insuficiente de "%" para baixar % % (saldo atual: %)',
          v_ing_item.title, v_ing_qtd, v_ing_item.unidade, v_ing_item.quantidade;
      end if;
      update public.estoque_itens
        set quantidade = quantidade - floor(v_total), fracao_usada = v_total - floor(v_total)
        where id = v_ing_item.id;
    else
      if v_ing_qtd > v_ing_item.quantidade then
        raise exception 'Saldo insuficiente de "%" para baixar % % (saldo atual: %)',
          v_ing_item.title, v_ing_qtd, v_ing_item.unidade, v_ing_item.quantidade;
      end if;
      update public.estoque_itens set quantidade = quantidade - v_ing_qtd where id = v_ing_item.id;
    end if;

    insert into public.estoque_movimentos (
      item_id, tipo, categoria, produto, produto_categoria, quantidade, unidade, data_hora,
      motivo, responsavel_id, responsavel_nome, lote_id, observacao
    ) values (
      v_ing_item.id, 'Saída de Estoque', v_ing_item.categoria, v_ing_item.title, v_ing_item.produto_categoria,
      v_ing_qtd, v_ing_item.unidade, v_agora, 'Produção', auth.uid(), v_nome, v_lote_id,
      'Baixa automática — produção de "' || v_producao.nome || '" (lote ' || v_numero_lote || ')'
    );
  end loop;

  return query select v_lote_id, v_mov_id;
end;
$$;
