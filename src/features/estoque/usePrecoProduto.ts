import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isFullAdmin, useAuthStore } from '../../store/authStore'
import { ESTOQUE_CUSTOS_KEY, salvarCusto, useEstoqueCustos } from '../financeiro/useCmv'

// Preço do produto comprado, por unidade de medida. Fica em estoque_custos (só
// Administrador e Gestor Geral); as notas lançadas atualizam depois. Produto
// feito na casa não tem este campo: o preço vem da ficha de produção.
export function usePrecoProduto(itemId: string | null) {
  const admin = isFullAdmin(useAuthStore((s) => s.profile))
  const queryClient = useQueryClient()
  const { data: custos } = useEstoqueCustos()
  // null = o usuário não mexeu (nada é gravado, nem apagado).
  const [digitado, setDigitado] = useState<string | null>(null)
  const atual = custos?.find((c) => c.item_id === itemId)?.custo_unitario
  const valor = digitado ?? (atual == null ? '' : String(Number(atual)))

  async function salvar(id: string) {
    if (!admin || digitado === null) return
    const novo = digitado.trim() === '' ? null : Number(digitado)
    if (novo === (atual == null ? null : Number(atual))) return
    await salvarCusto(id, novo)
    await queryClient.invalidateQueries({ queryKey: ESTOQUE_CUSTOS_KEY })
  }

  return { admin, valor, onChange: setDigitado, salvar, limpar: () => setDigitado(null) }
}
