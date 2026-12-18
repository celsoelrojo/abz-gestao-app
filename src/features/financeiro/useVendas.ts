import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabaseClient'
import type { VendaItemRow, VendaPeriodoRow } from '../../types/database'
import type { RelatorioVendas } from './vendasHelpers'

export const VENDAS_KEY = ['vendas_periodos']

export function useVendasPeriodos() {
  return useQuery({
    queryKey: VENDAS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from('vendas_periodos').select('*').order('inicio', { ascending: false })
      if (error) throw error
      return data as VendaPeriodoRow[]
    },
  })
}

export function useVendasItens(periodoId: string | null) {
  return useQuery({
    queryKey: [...VENDAS_KEY, 'itens', periodoId],
    enabled: !!periodoId,
    queryFn: async () => {
      const { data, error } = await supabase.from('vendas_itens').select('*').eq('periodo_id', periodoId!).limit(2000)
      if (error) throw error
      return data as VendaItemRow[]
    },
  })
}

// Grava o relatório. Se o período já existe, ele é substituído.
export async function salvarRelatorio(r: RelatorioVendas & { inicio: string; fim: string }): Promise<void> {
  const total = Math.round(r.itens.reduce((s, i) => s + i.total, 0) * 100) / 100
  const { error: eDel } = await supabase.from('vendas_periodos').delete().eq('inicio', r.inicio).eq('fim', r.fim)
  if (eDel) throw eDel
  const { data, error } = await supabase.from('vendas_periodos').insert({ inicio: r.inicio, fim: r.fim, total_produtos: total }).select('id').single()
  if (error) throw error
  const id = (data as { id: string }).id
  const linhas = r.itens.map((i) => ({ periodo_id: id, codigo: i.codigo || null, produto: i.produto, preco_unitario: i.preco_unitario, quantidade: i.quantidade, total: i.total }))
  const { error: eIt } = await supabase.from('vendas_itens').insert(linhas)
  if (eIt) {
    await supabase.from('vendas_periodos').delete().eq('id', id)
    throw eIt
  }
}

export async function apagarPeriodo(id: string): Promise<void> {
  const { error } = await supabase.from('vendas_periodos').delete().eq('id', id)
  if (error) throw error
}
