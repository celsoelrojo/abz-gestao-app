-- 0062_avisos_administrador.sql
-- Avisos para o Administrador. Primeiro uso: quando alguém que não é o
-- Administrador desativa uma tarefa do Checklist (gestores podem desativar,
-- nunca apagar). O aviso aparece na tela Autorizações e vai para o Telegram dos
-- destinos "todos os setores".
--
-- Apagar tarefa continua como está: gestor de setor não apaga (policy
-- checklist_tasks_admin_delete) e o Gestor Geral só abre pedido de autorização (0052).

create table public.avisos_administrador (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  titulo text not null,
  detalhe text,
  setor public.setor,
  autor_id uuid references public.profiles(id),
  autor_nome text,
  criado_em timestamptz not null default now(),
  lido_em timestamptz,
  lido_por_nome text
);
create index avisos_administrador_nao_lidos_idx on public.avisos_administrador (criado_em desc) where lido_em is null;

alter table public.avisos_administrador enable row level security;

-- Só o Administrador lê e marca como lido. Ninguém insere direto: só o gatilho.
create policy "avisos_administrador_select" on public.avisos_administrador for select using (public.is_super_admin());
create policy "avisos_administrador_update" on public.avisos_administrador for update
  using (public.is_super_admin()) with check (public.is_super_admin());

create or replace function public.trg_aviso_tarefa_desativada()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_nome text;
  v_aviso uuid;
begin
  if not (old.active and not new.active) or public.is_super_admin() then
    return new;
  end if;
  select nome into v_nome from public.profiles where id = auth.uid();
  insert into public.avisos_administrador (tipo, titulo, detalhe, setor, autor_id, autor_nome)
  values (
    'tarefa_desativada',
    'Tarefa desativada: ' || new.title,
    'Checklist do ' || new.setor::text || ' · ' || new.periodicidade::text || ' · desativada por ' || coalesce(v_nome, 'alguém sem nome'),
    new.setor, auth.uid(), v_nome
  ) returning id into v_aviso;
  begin
    perform public.disparar_telegram(jsonb_build_object('tipo', 'aviso_admin', 'aviso_id', v_aviso));
  exception when others then
    null; -- o aviso no app já está gravado; o Telegram é secundário
  end;
  return new;
end;
$$;

create trigger aviso_tarefa_desativada
  after update of active on public.checklist_tasks
  for each row execute function public.trg_aviso_tarefa_desativada();
