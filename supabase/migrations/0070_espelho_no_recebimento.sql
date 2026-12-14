-- 0070_espelho_no_recebimento.sql
-- Quem recebe a mercadoria anexa o espelho do pedido para conferência. Antes só
-- o Administrador anexava (na tela "Pedidos de Compra", que saiu).

create policy "pedidos_espelhos_insert_recebimento"
  on storage.objects for insert
  with check (bucket_id = 'pedidos-espelhos' and public.current_role_name() <> 'freelancer');

-- Só grava o caminho do arquivo, e só em pedido ainda aberto.
create or replace function public.anexar_espelho(p_pedido_id uuid, p_path text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_role_name()::text, 'freelancer') = 'freelancer' then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.pedidos_compra set espelho_url = p_path where id = p_pedido_id and status = 'aberto';
  if not found then
    raise exception 'Este pedido já foi recebido ou não existe';
  end if;
end;
$$;

revoke all on function public.anexar_espelho(uuid, text) from public, anon;
grant execute on function public.anexar_espelho(uuid, text) to authenticated;
