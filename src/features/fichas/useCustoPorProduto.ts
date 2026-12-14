import { useMemo } from 'react'
import { useEstoqueCustos } from '../financeiro/useCmv'

// Custo por unidade de cada produto. Só Administrador e Gestor Geral recebem as
// linhas (RLS); para os demais o mapa vem vazio e o banco aplica ao gravar.
export function useCustoPorProduto(): ReadonlyMap<string, number> {
  const { data } = useEstoqueCustos()
  return useMemo(() => new Map((data ?? []).map((c) => [c.item_id, Number(c.custo_unitario)])), [data])
}
