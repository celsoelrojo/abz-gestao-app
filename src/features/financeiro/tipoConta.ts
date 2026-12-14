import { CATEGORIAS_COMPRA, GRUPOS_DESPESA, type TipoConta } from './financeiroConstants'
import { ehMercadoria } from './cmvHelpers'
import type { ContaPagarRow } from '../../types/database'

// É compra (produto) se a categoria é de compra ou se a conta tem itens de nota.
export function ehCompra(c: Pick<ContaPagarRow, 'categoria' | 'itens_nota'>): boolean {
  return ehMercadoria(c.categoria) || CATEGORIAS_COMPRA.includes(c.categoria) || (c.itens_nota?.length ?? 0) > 0
}

export function contasDoTipo<T extends Pick<ContaPagarRow, 'categoria' | 'itens_nota'>>(contas: T[], tipo: TipoConta): T[] {
  return contas.filter((c) => ehCompra(c) === (tipo === 'compras'))
}

// Despesas por grupo, na ordem fixa; categoria desconhecida cai no último.
export function agruparDespesas<T extends Pick<ContaPagarRow, 'categoria'>>(contas: T[], valorDe: (c: T) => number) {
  const ultimo = GRUPOS_DESPESA.length - 1
  const indice = (categoria: string) => {
    const i = GRUPOS_DESPESA.findIndex((g) => g.categorias.includes(categoria))
    return i < 0 ? ultimo : i
  }
  return GRUPOS_DESPESA.map((g, i) => {
    const doGrupo = contas.filter((c) => indice(c.categoria) === i)
    return { titulo: g.titulo, contas: doGrupo, total: doGrupo.reduce((s, c) => s + valorDe(c), 0) }
  }).filter((g) => g.contas.length > 0)
}
