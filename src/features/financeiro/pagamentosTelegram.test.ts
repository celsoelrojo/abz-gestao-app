import { describe, expect, it } from 'vitest'
import { mensagensPagamentos, type ContaAviso } from '../../../supabase/functions/_shared/pagamentos'

const conta = (c: Partial<ContaAviso>): ContaAviso => ({
  descricao: 'Conta', fornecedor: null, categoria: 'Energia', valor: 10, vencimento: '2026-12-14', parcela: null, parcelas: null, itens_nota: null, ...c,
})

describe('mensagensPagamentos', () => {
  it('sem vencimento hoje não manda nada, mesmo com atrasada', () => {
    expect(mensagensPagamentos('2026-12-14', [conta({ vencimento: '2026-12-01' })])).toEqual([])
  })
  it('separa compras, despesas e atrasadas', () => {
    const [texto] = mensagensPagamentos('2026-12-14', [
      conta({ descricao: 'Atrasada', vencimento: '2026-12-10' }),
      conta({ descricao: 'Cerveja', categoria: 'Mercadoria – Bebidas', valor: 1234.5 }),
      conta({ descricao: 'Luz <mês>', valor: 300 }),
    ])
    expect(texto).toContain('Compras (mercadorias)</b> · R$ 1.234,50')
    expect(texto).toContain('Despesas</b> · R$ 300,00')
    expect(texto).toContain('• Luz &lt;mês&gt;: <b>R$ 300,00</b>')
    expect(texto).toContain('venceu em 10/12/2026')
  })
  it('divide quando passa do limite do Telegram', () => {
    const muitas = Array.from({ length: 120 }, (_, i) => conta({ descricao: 'Fornecedor número ' + i }))
    const textos = mensagensPagamentos('2026-12-14', muitas)
    expect(textos.length).toBeGreaterThan(1)
    expect(textos.every((t) => t.length <= 3500)).toBe(true)
  })
})
