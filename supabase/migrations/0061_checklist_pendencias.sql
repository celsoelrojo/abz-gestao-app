-- 0061_checklist_pendencias.sql
-- Tarefa não feita nunca some sozinha: cada dia programado e não concluído fica
-- pendente até ser feito (a conclusão é gravada NA DATA em que deveria ter sido
-- feita, sem ocupar o dia de hoje) ou até o Administrador apagar a pendência.
-- Esta tabela guarda as pendências apagadas pelo Administrador.

create table public.checklist_pendencias_descartadas (
  id uuid primary key default gen_random_uuid(),
  task_id bigint not null references public.checklist_tasks(id) on delete cascade,
  data_referencia date not null,
  descartada_por uuid references public.profiles(id),
  descartada_por_nome text,
  descartada_em timestamptz not null default now(),
  unique (task_id, data_referencia)
);

alter table public.checklist_pendencias_descartadas enable row level security;

-- Lê quem enxerga a tarefa (mesma regra do Checklist).
create policy "pendencias_descartadas_select" on public.checklist_pendencias_descartadas for select
  using (exists (
    select 1 from public.checklist_tasks t
    where t.id = task_id and (public.is_admin() or t.setor = public.user_setor())
  ));

-- Só o Administrador apaga (ou devolve) uma pendência.
create policy "pendencias_descartadas_admin_insert" on public.checklist_pendencias_descartadas for insert
  with check (public.is_super_admin());
create policy "pendencias_descartadas_admin_delete" on public.checklist_pendencias_descartadas for delete
  using (public.is_super_admin());

create trigger audit_checklist_pendencias_descartadas after insert or update or delete on public.checklist_pendencias_descartadas
  for each row execute function public.audit_trigger_fn();
