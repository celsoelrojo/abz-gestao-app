import { unidadeEstoqueDoRendimento } from '../fichas/vinculoEstoque'
import { ESTOQUE_UNIDADES_EMBALAGEM } from '../estoque/estoqueConstants'
import type { EstoqueItemRow, FichaProducaoRow } from '../../types/database'

// Lista de Compras com produção: produto Remanufaturado (feito na casa, ligado
// a uma ficha de produção) não se compra — compram-se os ingredientes da ficha,
// na quantidade que leva o produto de volta ao estoque ideal. Um ingrediente
// que também é feito na casa (ex.: Xarope de gengibre no Ginger Ale) repassa a
// necessidade para os ingredientes dele.

export type ItemNecessidade = Pick<
  EstoqueItemRow,
  'id' | 'title' | 'marca' | 'categoria' | 'setores_extras' | 'unidade' | 'quantidade' | 'medio' | 'max' | 'tipo_produto' | 'ficha_producao_id'
>
export type FichaNecessidade = Pick<FichaProducaoRow, 'id' | 'nome' | 'qtd_lote_padrao' | 'unidade_rendimento' | 'ingredientes'>

export interface OrigemNecessidade {
  // Produto feito na casa que precisa deste ingrediente.
  produto: string
  quantidade: number
}

export interface ItemParaComprar {
  item: ItemNecessidade
  quantidade: number
  // Abaixo do próprio estoque médio (o que já entrava na lista antes).
  proprio: boolean
  // Para quais produções este item é necessário (vazio = só reposição).
  origens: OrigemNecessidade[]
}

export interface ItemParaProduzir {
  item: ItemNecessidade
  ficha: FichaNecessidade
  quantidade: number
}

export interface NecessidadeCompra {
  comprar: ItemParaComprar[]
  produzir: ItemParaProduzir[]
  // Remanufaturado abaixo do médio sem ficha utilizável: entra na compra como
  // antes, com um aviso pra ligar/corrigir a ficha.
  semFicha: { item: ItemNecessidade; motivo: string }[]
}

const arred = (n: number) => Math.round(n * 1000) / 1000

// Estoque ideal: 80% do máximo (mesma régua da sugestão de compra); sem máximo,
// o próprio médio; sem nenhum dos dois, zero (só a produção conta).
export function estoqueIdeal(item: Pick<ItemNecessidade, 'medio' | 'max'>): number {
  if (item.max != null) return 0.8 * Number(item.max)
  if (item.medio != null) return Number(item.medio)
  return 0
}

const abaixoDoMedio = (item: ItemNecessidade) => item.medio != null && Number(item.quantidade) < Number(item.medio)

// Quanto falta deste item, somando o que as produções vão consumir dele.
// Só conta se o item está abaixo do médio ou se alguma produção precisa dele.
function falta(item: ItemNecessidade, demanda: number): number {
  if (!abaixoDoMedio(item) && demanda <= 0) return 0
  return Math.max(0, arred(estoqueIdeal(item) + demanda - Number(item.quantidade)))
}

// Ficha utilizável: rendimento > 0, rende na mesma unidade do produto e tem ingredientes.
function motivoFichaInvalida(item: ItemNecessidade, ficha: FichaNecessidade | undefined): string | null {
  if (!ficha) return 'sem ficha de produção ligada'
  if (!(Number(ficha.qtd_lote_padrao) > 0)) return 'a ficha está sem rendimento'
  if (unidadeEstoqueDoRendimento(ficha.unidade_rendimento) !== item.unidade) return `a ficha rende em ${ficha.unidade_rendimento ?? '?'}, o produto está em ${item.unidade}`
  if (!ficha.ingredientes.some((i) => i.estoqueItemId && Number(i.quantidade) > 0)) return 'a ficha está sem ingredientes'
  return null
}

// Compra de verdade: embalagem e unidade não se compram quebradas.
export function arredondarCompra(quantidade: number, unidade: ItemNecessidade['unidade']): number {
  if (unidade === 'Unidade' || ESTOQUE_UNIDADES_EMBALAGEM.includes(unidade)) return Math.ceil(quantidade - 1e-9)
  return Math.ceil(quantidade * 100 - 1e-9) / 100
}

export function calcularNecessidade(itens: ItemNecessidade[], fichas: FichaNecessidade[]): NecessidadeCompra {
  const porId = new Map(itens.map((it) => [it.id, it]))
  const fichaPorId = new Map(fichas.map((f) => [f.id, f]))
  const produz = (it: ItemNecessidade) => it.tipo_produto === 'Remanufaturado' && !!it.ficha_producao_id && !motivoFichaInvalida(it, fichaPorId.get(it.ficha_producao_id))

  // Demanda vinda das produções, recalculada até estabilizar (produção dentro
  // de produção). O limite de voltas evita laço infinito se duas fichas usarem
  // uma à outra.
  let demanda = new Map<string, number>()
  let origens = new Map<string, OrigemNecessidade[]>()
  for (let volta = 0; volta < 8; volta++) {
    const nova = new Map<string, number>()
    const novasOrigens = new Map<string, OrigemNecessidade[]>()
    for (const it of itens) {
      if (!produz(it)) continue
      const aProduzir = falta(it, demanda.get(it.id) ?? 0)
      if (aProduzir <= 0) continue
      const ficha = fichaPorId.get(it.ficha_producao_id!)!
      const escala = aProduzir / Number(ficha.qtd_lote_padrao)
      for (const ing of ficha.ingredientes) {
        const q = arred(Number(ing.quantidade) * escala)
        if (!ing.estoqueItemId || !(q > 0) || !porId.has(ing.estoqueItemId)) continue
        nova.set(ing.estoqueItemId, arred((nova.get(ing.estoqueItemId) ?? 0) + q))
        novasOrigens.set(ing.estoqueItemId, [...(novasOrigens.get(ing.estoqueItemId) ?? []), { produto: it.title, quantidade: q }])
      }
    }
    const igual = nova.size === demanda.size && [...nova].every(([k, v]) => demanda.get(k) === v)
    demanda = nova
    origens = novasOrigens
    if (igual) break
  }

  const comprar: ItemParaComprar[] = []
  const produzir: ItemParaProduzir[] = []
  const semFicha: NecessidadeCompra['semFicha'] = []
  for (const it of itens) {
    const q = falta(it, demanda.get(it.id) ?? 0)
    if (q <= 0) continue
    if (produz(it)) {
      produzir.push({ item: it, ficha: fichaPorId.get(it.ficha_producao_id!)!, quantidade: q })
      continue
    }
    if (it.tipo_produto === 'Remanufaturado') {
      semFicha.push({ item: it, motivo: motivoFichaInvalida(it, it.ficha_producao_id ? fichaPorId.get(it.ficha_producao_id) : undefined) ?? '' })
    }
    comprar.push({ item: it, quantidade: arredondarCompra(q, it.unidade), proprio: abaixoDoMedio(it), origens: origens.get(it.id) ?? [] })
  }
  return { comprar, produzir, semFicha }
}
