import { chaveFornecedor, normalizarTexto } from './notaHelpers'
import type { ContaPagarRow } from '../../types/database'

// "Outros": itens de notas lançadas sem produto do estoque. O mesmo nome do
// mesmo fornecedor vira um grupo só, vinculado de uma vez.
export interface GrupoOutros {
  chave: string
  descricao: string
  unidade: string
  fornecedor: string
  fornecedorChave: string
  quantidade: number
  valorTotal: number
  linhas: { conta_id: string; indice: number }[]
}

export function itensSemVinculo(
  contas: Pick<ContaPagarRow, 'id' | 'fornecedor' | 'fornecedor_cnpj' | 'itens_nota'>[],
  idsDoEstoque: Set<string>,
): GrupoOutros[] {
  const grupos = new Map<string, GrupoOutros>()
  for (const c of contas) {
    const fornecedor = c.fornecedor ?? ''
    const fornecedorChave = chaveFornecedor(c.fornecedor_cnpj ?? '', fornecedor)
    ;(c.itens_nota ?? []).forEach((i, indice) => {
      // Produto excluído também deixa o item sem vínculo.
      if (i.estoque_item_id && idsDoEstoque.has(i.estoque_item_id)) return
      const chave = `${fornecedorChave}|${normalizarTexto(i.descricao)}|${i.unidade}`
      const g = grupos.get(chave) ?? {
        chave,
        descricao: i.descricao,
        unidade: i.unidade,
        fornecedor,
        fornecedorChave,
        quantidade: 0,
        valorTotal: 0,
        linhas: [],
      }
      g.quantidade += i.quantidade
      g.valorTotal += i.valor_total
      g.linhas.push({ conta_id: c.id, indice })
      grupos.set(chave, g)
    })
  }
  return [...grupos.values()].sort((a, b) => a.descricao.localeCompare(b.descricao))
}
