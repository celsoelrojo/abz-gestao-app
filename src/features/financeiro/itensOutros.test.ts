import { describe, expect, it } from 'vitest'
import { itensSemVinculo } from './itensOutros'
import { sugerirProduto } from './notaHelpers'

const item = (descricao: string, estoque_item_id: string | null) => ({
  descricao,
  quantidade: 2,
  unidade: 'UN',
  valor_unitario: 5,
  valor_total: 10,
  estoque_item_id,
})

describe('itensSemVinculo', () => {
  it('agrupa pelo nome e fornecedor e inclui vínculo com produto excluído', () => {
    const contas = [
      { id: 'a', fornecedor: 'Giro', fornecedor_cnpj: null, itens_nota: [item('Gelo', null), item('Açúcar', 'ok')] },
      { id: 'b', fornecedor: 'Giro', fornecedor_cnpj: null, itens_nota: [item('GELO', 'excluido')] },
    ]
    const [g, ...resto] = itensSemVinculo(contas, new Set(['ok']))
    expect(resto).toEqual([])
    expect(g.quantidade).toBe(4)
    expect(g.linhas).toEqual([
      { conta_id: 'a', indice: 0 },
      { conta_id: 'b', indice: 0 },
    ])
  })
})

describe('vínculo entre fornecedores', () => {
  const produtos = [{ id: 'p1', title: 'Cachaça Ouro' }]
  const mapas = [{ fornecedor_chave: 'forn a', descricao_norm: 'aguardente boa luz 700ml', estoque_item_id: 'p1', fator: 1 }]

  it('nome igual em outro fornecedor já vem vinculado', () => {
    expect(sugerirProduto('AGUARDENTE BOA LUZ 700 ML', 'forn b', produtos, mapas)).toMatchObject({
      estoqueItemId: 'p1',
      origem: 'aprendido',
      mesmoFornecedor: false,
    })
  })
  it('nome parecido com um já vinculado é sugerido', () => {
    expect(sugerirProduto('AGUARD BOA LUZ 700ML CX', 'forn b', produtos, mapas)).toMatchObject({ estoqueItemId: 'p1', origem: 'sugerido' })
  })
})
