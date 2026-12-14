import { describe, expect, it } from 'vitest'
import { contasParecidas, sanearDespesa } from './despesaHelpers'
import type { ContaPagarRow } from '../../types/database'

describe('sanearDespesa', () => {
  it('descarta data impossível, valor inválido e categoria desconhecida', () => {
    const d = sanearDespesa({ legivel: true, beneficiario: 'Energisa', categoria: 'Mercadoria – Bebidas', valor: -1, vencimento: '2026-02-30', data_pagamento: '2026-12-01' })
    expect(d).toMatchObject({ descricao: 'Energisa', categoria: 'Outros', valor: 0, vencimento: '', dataPagamento: '2026-12-01' })
  })
})

describe('contasParecidas', () => {
  const conta = (valor: number, vencimento: string, pago_em: string | null) => ({ valor, vencimento, pago_em }) as ContaPagarRow
  it('acha as abertas de mesmo valor e a de mesmo vencimento', () => {
    const contas = [conta(100, '2026-12-10', null), conta(100, '2026-11-10', '2026-11-10'), conta(90, '2026-12-10', null)]
    const r = contasParecidas(contas, 100, '2026-11-10')
    expect(r.abertas).toHaveLength(1)
    expect(r.jaLancada).toBe(contas[1])
  })
})
