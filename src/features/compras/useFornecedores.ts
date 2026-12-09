import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '../../store/authStore'
import { supabase } from '../../lib/supabaseClient'
import type { FornecedorComProdutos } from './fornecedorHelpers'

export const FORNECEDORES_KEY = ['fornecedores']

// Administração e Gestor de setor leem (RLS fornecedores_select); só a
// Administração escreve. Um fornecedor traz junto os ids dos produtos que vende.
export function useFornecedores() {
  const profile = useAuthStore((s) => s.profile)
  return useQuery({
    queryKey: [...FORNECEDORES_KEY, profile?.id],
    enabled: !!profile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fornecedores')
        .select('*, fornecedor_produtos(estoque_item_id)')
        .order('nome')
      if (error) throw error
      return data as unknown as FornecedorComProdutos[]
    },
  })
}

export interface FornecedorInput {
  id: string | null
  nome: string
  telefone: string
  responsavel: string
  produtoIds: string[]
}

// Grava o fornecedor e troca a lista de produtos de uma vez (apaga e insere de
// novo). Se a lista nova falhar, o fornecedor já está salvo — a tela mostra o
// erro e dá pra salvar outra vez.
export async function salvarFornecedor(input: FornecedorInput): Promise<string> {
  const campos = {
    nome: input.nome.trim(),
    telefone: input.telefone.trim() || null,
    responsavel: input.responsavel.trim() || null,
    atualizado_em: new Date().toISOString(),
  }
  let id = input.id
  if (id) {
    const { data, error } = await supabase.from('fornecedores').update(campos).eq('id', id).select('id')
    if (error) throw error
    if (!data || data.length === 0) throw new Error('Sem permissão para alterar este fornecedor.')
  } else {
    const { data, error } = await supabase
      .from('fornecedores')
      .insert({ ...campos, criado_por: useAuthStore.getState().profile?.id ?? null })
      .select('id')
      .single()
    if (error) throw error
    id = data.id
  }

  const { error: delError } = await supabase.from('fornecedor_produtos').delete().eq('fornecedor_id', id)
  if (delError) throw delError
  if (input.produtoIds.length > 0) {
    const { error: insError } = await supabase
      .from('fornecedor_produtos')
      .insert(input.produtoIds.map((estoque_item_id) => ({ fornecedor_id: id, estoque_item_id })))
    if (insError) throw insError
  }
  return id
}

// Gestor Geral: o banco não apaga e abre um pedido de autorização (0 linhas, sem erro).
export async function excluirFornecedor(id: string): Promise<void> {
  const { error } = await supabase.from('fornecedores').delete().eq('id', id)
  if (error) throw error
}
