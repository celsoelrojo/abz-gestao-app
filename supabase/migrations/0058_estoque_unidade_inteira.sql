-- 0058_estoque_unidade_inteira.sql
-- Produto contado em "Unidade" (garrafa, frasco…) nunca tem saldo quebrado.
--
-- O problema: a produção baixa os ingredientes pela quantidade da receita, e uma
-- receita usa fração de garrafa (ex.: 0,02 de Angostura). Isso deixava o saldo em
-- 1,98 — número que não existe na prateleira.
--
-- A regra nova: a fração usada fica guardada à parte (fracao_usada = quanto da
-- garrafa aberta já foi consumido) e o saldo só cai quando uma garrafa acaba.
-- Garrafa aberta ainda conta no saldo. Retirada, entrada e ajuste manual de
-- produto em Unidade passam a aceitar só número inteiro.

alter table public.estoque_itens
  add column fracao_usada numeric(6, 3) not null default 0
  check (fracao_usada >= 0 and fracao_usada < 1);

comment on column public.estoque_itens.fracao_usada is 'Só produto em Unidade: parte da garrafa aberta já consumida pela produção (0 a 0,999). O saldo (quantidade) continua inteiro e só cai quando a garrafa acaba.';

-- Corrige o que já está quebrado: sobe pro inteiro (a garrafa aberta conta) e
-- guarda a fração consumida. Cada correção deixa um movimento de ajuste, pra o
-- histórico continuar batendo com o saldo.
insert into public.estoque_movimentos (
  item_id, tipo, categoria, produto, produto_categoria, quantidade, unidade, data_hora, responsavel_nome, observacao
)
select i.id, 'Ajuste de Estoque', i.categoria, i.title, i.produto_categoria, ceil(i.quantidade) - i.quantidade, i.unidade, now(), 'Sistema',
       'Correção automática: o saldo era ' || i.quantidade::text || ' e passou a ' || ceil(i.quantidade)::text
         || ' (garrafa aberta conta como inteira; consumido dela: ' || (ceil(i.quantidade) - i.quantidade)::text || ')'
from public.estoque_itens i
where i.unidade = 'Unidade' and i.quantidade <> round(i.quantidade);

update public.estoque_itens
  set fracao_usada = ceil(quantidade) - quantidade, quantidade = ceil(quantidade)
  where unidade = 'Unidade' and quantidade <> round(quantidade);

-- ------------------------------------------------------------
-- Entrada, retirada e ajuste: Unidade só aceita inteiro.
-- ------------------------------------------------------------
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
  if not (public.is_admin() or v_item.categoria::text = public.user_setor()::text) then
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
    p_item_id, p_tipo, v_item.categoria, v_item.title, v_item.produto_categoria, p_quantidade, v_item.unidade,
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
  if not (public.is_admin() or (public.is_setor_manager() and v_item.categoria::text = public.user_setor()::text)) then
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
    p_item_id, 'Saída de Estoque', v_item.categoria, v_item.title, v_item.produto_categoria, p_quantidade, v_item.unidade,
    p_data_hora, p_motivo, auth.uid(), (select nome from public.profiles where id = auth.uid()), p_observacao
  ) returning * into v_mov;

  return v_mov;
end;
$$;

create or replace function public.registrar_ajuste_estoque(
  p_item_id uuid, p_nova_quantidade numeric, p_observacao text default null
) returns public.estoque_movimentos
language plpgsql security definer set search_path = public as $$
declare
  v_item public.estoque_itens;
  v_mov public.estoque_movimentos;
  v_diferenca numeric;
begin
  if not public.is_admin() then raise exception 'Só o Administrador pode ajustar a quantidade em estoque'; end if;
  if p_nova_quantidade < 0 then raise exception 'A quantidade não pode ser negativa'; end if;

  select * into v_item from public.estoque_itens where id = p_item_id for update;
  if not found then raise exception 'Item de estoque não encontrado'; end if;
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

-- ------------------------------------------------------------
-- Produção: ingrediente em Unidade acumula a fração; o saldo cai só por garrafa inteira.
-- ------------------------------------------------------------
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
    where ficha_producao_id = p_producao_id and categoria = v_producao.setor::public.estoque_categoria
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

grant execute on function public.registrar_producao_checklist(uuid, numeric, jsonb) to authenticated;

-- Desmarcar a tarefa devolve cada baixa; em Unidade, desfaz primeiro a fração da
-- garrafa aberta e só devolve garrafa inteira se ela já tinha sido descontada.
create or replace function public.reverter_producao_checklist(p_lote_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_mov record;
  v_setor text;
  v_item public.estoque_itens;
  v_total numeric;
  v_devolver numeric;
begin
  if p_lote_id is null then return; end if;

  select categoria::text into v_setor from public.estoque_movimentos
    where lote_id = p_lote_id and tipo = 'Entrada por Produção' limit 1;
  if v_setor is not null and not (public.is_admin() or v_setor = public.user_setor()::text) then
    raise exception 'Sem permissão para reverter esta produção';
  end if;

  for v_mov in select * from public.estoque_movimentos where lote_id = p_lote_id for update
  loop
    if v_mov.item_id is not null then
      if v_mov.tipo = 'Entrada por Produção' then
        update public.estoque_itens set quantidade = greatest(0, quantidade - v_mov.quantidade) where id = v_mov.item_id;
      elsif v_mov.tipo = 'Saída de Estoque' then
        select * into v_item from public.estoque_itens where id = v_mov.item_id for update;
        if v_item.unidade = 'Unidade' then
          v_total := v_item.fracao_usada - v_mov.quantidade;
          v_devolver := case when v_total < 0 then ceil(-v_total) else 0 end;
          update public.estoque_itens
            set quantidade = quantidade + v_devolver, fracao_usada = v_total + v_devolver
            where id = v_item.id;
        else
          update public.estoque_itens set quantidade = quantidade + v_mov.quantidade where id = v_mov.item_id;
        end if;
      end if;
    end if;
  end loop;

  delete from public.estoque_movimentos where lote_id = p_lote_id;
  delete from public.fichas_producao_lotes where id = p_lote_id;
end;
$$;

grant execute on function public.reverter_producao_checklist(uuid) to authenticated;
