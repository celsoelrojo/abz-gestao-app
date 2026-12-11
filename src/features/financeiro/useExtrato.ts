import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabaseClient'
import type { LancamentoExtrato } from './extratoHelpers'
import type { ExtratoLancamentoRow } from '../../types/database'

export type { ExtratoLancamentoRow }

export const EXTRATO_KEY = ['extrato_lancamentos']

// Todos os lançamentos (a API devolve no máximo 1000 por vez: busca em páginas).
export function useExtratoLancamentos() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const channel = supabase
      .channel('extrato_lancamentos:all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'extrato_lancamentos' }, () => {
        void queryClient.invalidateQueries({ queryKey: EXTRATO_KEY })
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [queryClient])

  return useQuery({
    queryKey: EXTRATO_KEY,
    queryFn: async () => {
      const todos: ExtratoLancamentoRow[] = []
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase
          .from('extrato_lancamentos')
          .select('*')
          .order('data_hora', { ascending: false })
          .order('id')
          .range(de, de + 999)
        if (error) throw error
        todos.push(...((data ?? []) as ExtratoLancamentoRow[]))
        if (!data || data.length < 1000) break
      }
      return todos
    },
  })
}

// Grava os lançamentos; os que já existem (mesma chave) ficam como estão.
export async function importarLancamentos(lancamentos: LancamentoExtrato[]): Promise<{ novos: number; repetidos: number }> {
  let novos = 0
  for (let i = 0; i < lancamentos.length; i += 500) {
    const lote = lancamentos.slice(i, i + 500)
    const { data, error } = await supabase
      .from('extrato_lancamentos')
      .upsert(lote, { onConflict: 'chave', ignoreDuplicates: true })
      .select('id')
    if (error) throw error
    novos += data?.length ?? 0
  }
  return { novos, repetidos: lancamentos.length - novos }
}

// Apaga os lançamentos de um mês (AAAA-MM, horário de Brasília). Só o Administrador.
export async function apagarMes(mes: string): Promise<void> {
  const [a, m] = mes.split('-').map(Number)
  const proximo = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`
  const { error } = await supabase
    .from('extrato_lancamentos')
    .delete()
    .gte('data_hora', `${mes}-01T00:00:00-03:00`)
    .lt('data_hora', `${proximo}-01T00:00:00-03:00`)
  if (error) throw error
}
