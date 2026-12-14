import { describe, expect, it } from 'vitest'
import { aplicarCustoProducao, aplicarCustoTecnica } from './fichaHelpers'

const custos = new Map([['a', 5]])

describe('custo da última compra nas fichas', () => {
  it('ficha de produção: troca o custo unitário só de quem tem compra', () => {
    const r = aplicarCustoProducao([{ estoqueItemId: 'a', custoUnitario: 1 }, { estoqueItemId: 'b', custoUnitario: 2 }], custos)
    expect(r.map((i) => i.custoUnitario)).toEqual([5, 2])
  })
  it('ficha técnica: preço da base segue o custo, e sem base vale 1 unidade', () => {
    const r = aplicarCustoTecnica([{ estoqueItemId: 'a', qtdBase: 2, precoBase: 1 }, { estoqueItemId: 'a', qtdBase: null, precoBase: null }], custos)
    expect(r.map((i) => [i.qtdBase, i.precoBase])).toEqual([[2, 10], [1, 5]])
  })
})
