-- 0074_valor_variavel_e_limites_em_unidades.sql
-- 1) Despesa de todo mês com valor que muda (energia, água, plano de saúde): o
--    mês seguinte nasce com o último valor pago como estimativa, marcado como
--    "a confirmar", e o valor certo é informado na hora do pagamento.
-- 2) Estoque mínimo/médio/máximo de pacote, caixa e fardo podem ser digitados
--    em unidades. O saldo e os limites seguem guardados em embalagens; o
--    campo só lembra em qual medida a pessoa prefere ver e digitar.

alter table public.contas_recorrencias add column valor_variavel boolean not null default false;
alter table public.contas_pagar add column valor_estimado boolean not null default false;
alter table public.estoque_itens add column limites_em_unidades boolean not null default false;

create or replace function public.gerar_contas_recorrentes()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_limite date := (date_trunc('month', (now() at time zone 'America/Sao_Paulo')) + interval '1 month')::date;
  r public.contas_recorrencias%rowtype;
  m public.contas_pagar%rowtype;
  v_mes date;
  v_ultimo int;
  v_criadas int := 0;
begin
  for r in select * from public.contas_recorrencias where gerado_ate < v_limite for update loop
    -- Modelo: a conta mais recente da série (leva as mudanças de valor adiante).
    select * into m from public.contas_pagar where grupo_id = r.grupo_id order by vencimento desc limit 1;
    if not found then
      delete from public.contas_recorrencias where grupo_id = r.grupo_id;
      continue;
    end if;
    v_mes := r.gerado_ate;
    while v_mes < v_limite loop
      v_mes := (v_mes + interval '1 month')::date;
      -- Dia 31 em mês curto cai no último dia.
      v_ultimo := extract(day from (v_mes + interval '1 month' - interval '1 day'))::int;
      insert into public.contas_pagar (descricao, fornecedor, categoria, valor, valor_estimado, vencimento, observacoes, grupo_id, criado_por)
      values (
        m.descricao, m.fornecedor, m.categoria,
        -- Valor variável: parte do último valor realmente pago.
        case when r.valor_variavel then coalesce(m.valor_pago, m.valor) else m.valor end,
        r.valor_variavel,
        v_mes + (least(r.dia::int, v_ultimo) - 1), m.observacoes, r.grupo_id, m.criado_por
      );
      v_criadas := v_criadas + 1;
    end loop;
    update public.contas_recorrencias set gerado_ate = v_mes where grupo_id = r.grupo_id;
  end loop;
  return v_criadas;
end;
$$;

revoke all on function public.gerar_contas_recorrentes() from public, anon, authenticated;

create or replace function public.criar_despesa_recorrente(p_conta jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_grupo uuid := gen_random_uuid();
  v_vencimento date := (p_conta->>'vencimento')::date;
  v_variavel boolean := coalesce((p_conta->>'valor_variavel')::boolean, false);
begin
  if not public.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  insert into public.contas_pagar (descricao, fornecedor, categoria, valor, valor_estimado, vencimento, observacoes, grupo_id)
  values (
    p_conta->>'descricao', nullif(p_conta->>'fornecedor', ''), coalesce(nullif(p_conta->>'categoria', ''), 'Outros'),
    (p_conta->>'valor')::numeric, v_variavel, v_vencimento, nullif(p_conta->>'observacoes', ''), v_grupo
  );
  insert into public.contas_recorrencias (grupo_id, dia, gerado_ate, valor_variavel)
  values (v_grupo, extract(day from v_vencimento)::int, date_trunc('month', v_vencimento)::date, v_variavel);
  perform public.gerar_contas_recorrentes();
end;
$$;

revoke all on function public.criar_despesa_recorrente(jsonb) from public, anon;
grant execute on function public.criar_despesa_recorrente(jsonb) to authenticated;

-- Liga/desliga "o valor muda todo mês" numa despesa que já repete: vale para os
-- meses seguintes e para as contas ainda em aberto da série.
create or replace function public.definir_valor_variavel(p_grupo uuid, p_variavel boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.contas_recorrencias set valor_variavel = p_variavel where grupo_id = p_grupo;
  update public.contas_pagar set valor_estimado = p_variavel where grupo_id = p_grupo and pago_em is null;
end;
$$;

revoke all on function public.definir_valor_variavel(uuid, boolean) from public, anon;
grant execute on function public.definir_valor_variavel(uuid, boolean) to authenticated;
