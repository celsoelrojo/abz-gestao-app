-- 0059_reserva_chegada.sql
-- Qualquer pessoa do Salão (Atendente, Gestor) e o Administrador sinalizam que
-- a reserva chegou. A tabela só aceita escrita da Gestão (reservas_manager_write),
-- então o Atendente passa por esta função, que mexe apenas no status (e no
-- histórico) — nunca em dados do cliente.

create or replace function public.sinalizar_chegada_reserva(p_reserva_id uuid, p_chegou boolean default true)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_reserva public.reservas;
  v_nome text;
begin
  if not (public.is_admin() or public.user_setor() = 'Salão') then
    raise exception 'Sem permissão para sinalizar a chegada de reservas';
  end if;

  select * into v_reserva from public.reservas where id = p_reserva_id for update;
  if not found then raise exception 'Reserva não encontrada'; end if;

  select coalesce(nome, '') into v_nome from public.profiles where id = auth.uid();

  if p_chegou then
    if v_reserva.status not in ('pendente', 'confirmada') then
      raise exception 'Só dá para sinalizar a chegada de uma reserva pendente ou confirmada';
    end if;
    update public.reservas
      set status = 'cliente_chegou',
          historico = historico || jsonb_build_array(jsonb_build_object(
            'data', now(), 'tipo', 'chegada', 'autor', v_nome, 'detalhe', 'Cliente chegou'))
      where id = p_reserva_id;
  else
    if v_reserva.status <> 'cliente_chegou' then
      raise exception 'Esta reserva não está marcada como chegou';
    end if;
    update public.reservas
      set status = 'confirmada',
          historico = historico || jsonb_build_array(jsonb_build_object(
            'data', now(), 'tipo', 'chegada_desfeita', 'autor', v_nome, 'detalhe', 'Chegada desfeita'))
      where id = p_reserva_id;
  end if;
end;
$$;

grant execute on function public.sinalizar_chegada_reserva(uuid, boolean) to authenticated;
