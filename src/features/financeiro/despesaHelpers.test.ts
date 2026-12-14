import { describe, expect, it } from 'vitest'
import { contaDoRecebedor, contasParecidas, sanearDespesa } from './despesaHelpers'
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

describe('vários recebedores', () => {
  it('mantém um item por pessoa e ignora linha sem nome', () => {
    const d = sanearDespesa({ pagamentos: [{ nome: 'Ana', valor: 1500.004 }, { nome: '', valor: 3000 }, { nome: 'Bia', valor: 0 }] })
    expect(d.pagamentos.map((p) => [p.nome, p.valor])).toEqual([['Ana', 1500], ['Bia', 0]])
  })
  it('um só recebedor é tratado como documento simples', () => {
    expect(sanearDespesa({ pagamentos: [{ nome: 'Ana', valor: 10 }] }).pagamentos).toEqual([])
  })
  it('só casa conta com o mesmo nome e valor, sem ligar para acento', () => {
    const contas = [{ descricao: 'Salário – João', fornecedor: null, valor: 100 }] as ContaPagarRow[]
    expect(contaDoRecebedor(contas, 'JOAO', 100)).toHaveLength(1)
    expect(contaDoRecebedor(contas, 'Maria', 100)).toHaveLength(0)
    expect(contaDoRecebedor(contas, 'João', 90)).toHaveLength(0)
  })
})
