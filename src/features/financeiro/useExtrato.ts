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
  // Lançamentos gravados antes de existir conta_documento ganham o dado agora.
  const contas = new Map(lancamentos.filter((l) => l.conta_documento).map((l) => [l.conta, l.conta_documento!]))
  for (const [conta, documento] of contas) {
    const { error } = await supabase.from('extrato_lancamentos').update({ conta_documento: documento }).eq('conta', conta).is('conta_documento', null)
    if (error) throw error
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

// ---- Categorias dos destinatários (0066) ----

export const DESTINATARIOS_KEY = ['extrato_destinatarios']

export function useDestinatariosClassificados() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const channel = supabase
      .channel('extrato_destinatarios:all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'extrato_destinatarios' }, () => {
        void queryClient.invalidateQueries({ queryKey: DESTINATARIOS_KEY })
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [queryClient])

  return useQuery({
    queryKey: DESTINATARIOS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from('extrato_destinatarios').select('chave, categoria')
      if (error) throw error
      return new Map((data ?? []).map((d) => [d.chave as string, d.categoria as string]))
    },
  })
}

export async function salvarCategoriaDestinatario(d: { chave: string; nome: string; documento: string | null }, categoria: string): Promise<void> {
  const { error } = await supabase
    .from('extrato_destinatarios')
    .upsert({ chave: d.chave, nome: d.nome, documento: d.documento, categoria, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' })
  if (error) throw error
}
