import { describe, expect, it } from 'vitest'
import { agruparDespesas, contasDoTipo } from './tipoConta'

const conta = (categoria: string, valor = 10) => ({ categoria, valor, itens_nota: null })

describe('contasDoTipo', () => {
  const contas = [conta('Mercadoria – Bebidas'), conta('Limpeza e descartáveis'), conta('Energia'), conta('Folha e pessoal')]
  it('separa produtos dos demais pagamentos', () => {
    expect(contasDoTipo(contas, 'compras').map((c) => c.categoria)).toEqual(['Mercadoria – Bebidas', 'Limpeza e descartáveis'])
    expect(contasDoTipo(contas, 'despesas').map((c) => c.categoria)).toEqual(['Energia', 'Folha e pessoal'])
  })
  it('conta com itens de nota é compra mesmo com categoria antiga', () => {
    const comItens = { categoria: 'Outros', itens_nota: [{}] as never }
    expect(contasDoTipo([comItens], 'compras')).toHaveLength(1)
    expect(contasDoTipo([comItens], 'despesas')).toHaveLength(0)
  })
})

describe('agruparDespesas', () => {
  it('agrupa na ordem fixa, soma e joga categoria desconhecida em Outras', () => {
    const grupos = agruparDespesas([conta('Energia', 100), conta('Antiga', 5), conta('Folha e pessoal', 50), conta('Água', 20)], (c) => c.valor)
    expect(grupos.map((g) => [g.titulo, g.total])).toEqual([
      ['Pessoal', 50],
      ['Contas fixas', 120],
      ['Outras despesas', 5],
    ])
  })
})
