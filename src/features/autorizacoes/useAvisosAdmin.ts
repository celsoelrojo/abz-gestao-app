import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabaseClient'
import { isAdministrador, useAuthStore } from '../../store/authStore'
import type { AvisoAdministradorRow } from '../../types/database'

export const AVISOS_ADMIN_KEY = ['avisos_administrador']

// Avisos para o Administrador (ex.: gestor desativou uma tarefa do Checklist).
// Só ele lê (RLS); os mais recentes primeiro.
export function useAvisosAdmin() {
  const profile = useAuthStore((s) => s.profile)
  const enabled = isAdministrador(profile)
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!enabled) return
    const channel = supabase
      .channel('avisos_administrador:all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'avisos_administrador' }, () => {
        void queryClient.invalidateQueries({ queryKey: AVISOS_ADMIN_KEY })
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [enabled, queryClient])

  return useQuery({
    queryKey: AVISOS_ADMIN_KEY,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('avisos_administrador').select('*').order('criado_em', { ascending: false }).limit(100)
      if (error) throw error
      return data as AvisoAdministradorRow[]
    },
  })
}

export async function marcarAvisoLido(id: string, nome: string): Promise<void> {
  const { error } = await supabase.from('avisos_administrador').update({ lido_em: new Date().toISOString(), lido_por_nome: nome }).eq('id', id)
  if (error) throw error
}
