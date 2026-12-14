-- 0069_despesas_todo_mes.sql
-- Despesa "todo mês", sem número de meses: repete até a pessoa encerrar.
-- Ficam sempre lançadas as contas até o fim do mês seguinte; todo dia às 7h
-- (Brasília = 10:00 UTC, antes do aviso do Telegram) o banco completa o que
-- falta.

create table public.contas_recorrencias (
  grupo_id uuid primary key,
  dia smallint not null check (dia between 1 and 31),
  -- Primeiro dia do último mês já gerado: um mês apagado na mão não volta.
  gerado_ate date not null,
  created_at timestamptz not null default now()
);

alter table public.contas_recorrencias enable row level security;
grant select, delete on public.contas_recorrencias to authenticated;
create policy "contas_recorrencias_select" on public.contas_recorrencias for select using (public.is_admin());
-- Apagar a linha = encerrar a repetição.
create policy "contas_recorrencias_delete" on public.contas_recorrencias for delete using (public.is_admin());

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
      insert into public.contas_pagar (descricao, fornecedor, categoria, valor, vencimento, observacoes, grupo_id, criado_por)
      values (m.descricao, m.fornecedor, m.categoria, m.valor, v_mes + (least(r.dia::int, v_ultimo) - 1), m.observacoes, r.grupo_id, m.criado_por);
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
begin
  if not public.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  insert into public.contas_pagar (descricao, fornecedor, categoria, valor, vencimento, observacoes, grupo_id)
  values (
    p_conta->>'descricao', nullif(p_conta->>'fornecedor', ''), coalesce(nullif(p_conta->>'categoria', ''), 'Outros'),
    (p_conta->>'valor')::numeric, v_vencimento, nullif(p_conta->>'observacoes', ''), v_grupo
  );
  insert into public.contas_recorrencias (grupo_id, dia, gerado_ate)
  values (v_grupo, extract(day from v_vencimento)::int, date_trunc('month', v_vencimento)::date);
  perform public.gerar_contas_recorrentes();
end;
$$;

revoke all on function public.criar_despesa_recorrente(jsonb) from public, anon;
grant execute on function public.criar_despesa_recorrente(jsonb) to authenticated;

select cron.schedule('contas-recorrentes', '0 10 * * *', $$select public.gerar_contas_recorrentes()$$);
