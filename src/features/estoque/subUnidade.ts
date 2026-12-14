// Digitar em ml/g num produto medido em litro, quilo ou em "unidade" com
// conteúdo cadastrado (garrafa de 750 ml). O valor guardado continua sempre na
// unidade do produto; a conversão é só na digitação e na exibição.
import type { EstoqueItemRow } from '../../types/database'

export type ProdutoMedido = Partial<
  Pick<EstoqueItemRow, 'unidade' | 'volume_padrao' | 'volume_padrao_unidade' | 'unidades_por_embalagem'>
>

export interface OpcaoQuantidade {
  rotulo: string
  /** Quanto 1 do rótulo vale na unidade do produto. */
  fator: number
}

// Conteúdo de 1 unidade do produto, em litros ou quilos (null = não cadastrado).
function conteudo(p: ProdutoMedido): { medida: 'L' | 'kg'; total: number } | null {
  if (!['Unidade', 'Pacote', 'Caixa', 'Fardo'].includes(p.unidade ?? '')) return null
  const volume = Number(p.volume_padrao) || 0
  const u = p.volume_padrao_unidade
  if (volume <= 0 || !u) return null
  const pecas = p.unidade === 'Unidade' ? 1 : Number(p.unidades_por_embalagem) || 1
  if (u === 'Litro' || u === 'Mililitro') return { medida: 'L', total: (volume * pecas) / (u === 'Litro' ? 1 : 1000) }
  if (u === 'Quilo' || u === 'Grama') return { medida: 'kg', total: (volume * pecas) / (u === 'Quilo' ? 1 : 1000) }
  return null
}

const ABREVIADA: Record<string, string> = { Unidade: 'un', Pacote: 'pct', Caixa: 'cx', Fardo: 'fardo' }

// A primeira opção é sempre a unidade do produto; a segunda, a menor (ml/g).
// Vazio = só existe a unidade do produto.
export function opcoesDeQuantidade(p: ProdutoMedido | null | undefined): OpcaoQuantidade[] {
  if (p?.unidade === 'Litro') return [{ rotulo: 'L', fator: 1 }, { rotulo: 'ml', fator: 0.001 }]
  if (p?.unidade === 'Quilo') return [{ rotulo: 'kg', fator: 1 }, { rotulo: 'g', fator: 0.001 }]
  const c = p ? conteudo(p) : null
  if (!p || !c) return []
  return [
    { rotulo: ABREVIADA[p.unidade!], fator: 1 },
    { rotulo: c.medida === 'L' ? 'ml' : 'g', fator: 0.001 / c.total },
    { rotulo: c.medida, fator: 1 / c.total },
  ]
}

// Produto contado em peças, mas que a receita usa em ml/g.
export const usaConteudo = (p: ProdutoMedido | null | undefined) => opcoesDeQuantidade(p).length === 3

const arredonda = (n: number, casas: number) => String(Number(n.toFixed(casas)))

export function paraBase(digitado: string, fator: number): string {
  if (fator === 1 || digitado.trim() === '') return digitado
  return arredonda(Number(digitado) * fator, 8)
}

export function daBase(valor: string, fator: number): string {
  if (fator === 1 || valor.trim() === '') return valor
  return arredonda(Number(valor) / fator, 3)
}

// Quantidade de uma ficha para leitura: "50 ml" em vez de "0.0667 Unidade".
export function textoQuantidade(qtd: number | null | undefined, p: ProdutoMedido | null | undefined): string {
  const unidade = p?.unidade ?? ''
  if (qtd == null) return `— ${unidade}`.trim()
  const opcoes = opcoesDeQuantidade(p)
  if (opcoes.length && (usaConteudo(p) || (qtd > 0 && qtd < 1))) return `${daBase(String(qtd), opcoes[1].fator)} ${opcoes[1].rotulo}`
  return `${qtd} ${unidade}`.trim()
}
