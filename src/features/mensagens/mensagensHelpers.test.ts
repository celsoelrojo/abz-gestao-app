import { describe, expect, it } from 'vitest'
import {
  contasAPagarTexto,
  estoqueCriticoTexto,
  estoqueValidadeTexto,
  freelancersResumoTexto,
  pedidosAReceberTexto,
  reservasResumoTexto,
} from './mensagensHelpers'

describe('reservasResumoTexto', () => {
  it('null quando não há reservas', () => {
    expect(reservasResumoTexto(0)).toBeNull()
  })
  it('singular quando é 1 pessoa', () => {
    expect(reservasResumoTexto(1)).toBe('Hoje teremos 1 pessoa reservada para a noite conosco.')
  })
  it('plural', () => {
    expect(reservasResumoTexto(8)).toBe('Hoje teremos 8 pessoas reservadas para a noite conosco.')
  })
})

describe('freelancersResumoTexto', () => {
  it('null quando não há freelancers', () => {
    expect(freelancersResumoTexto(0)).toBeNull()
  })
  it('formata a noite', () => {
    expect(freelancersResumoTexto(1)).toBe('Freelancers na Noite: 1.')
  })
})

describe('estoqueCriticoTexto', () => {
  it('null sem itens críticos', () => {
    expect(estoqueCriticoTexto([])).toBeNull()
  })
  it('singular com 1 item', () => {
    expect(estoqueCriticoTexto(['Gin'])).toBe('Estoque crítico: "Gin" atingiu o estoque mínimo.')
  })
  it('plural com vários itens, listados', () => {
    expect(estoqueCriticoTexto(['Gin', 'Vodka'])).toBe('Estoque crítico: 2 itens atingiram o estoque mínimo (Gin, Vodka).')
  })
})

describe('pedidosAReceberTexto', () => {
  it('null quando não há entregas hoje', () => {
    expect(pedidosAReceberTexto([])).toBeNull()
  })
  it('singular com um fornecedor', () => {
    expect(pedidosAReceberTexto(['Distribuidora X'])).toBe('Mercadoria a receber hoje: entrega de Distribuidora X.')
  })
  it('plural, lista os fornecedores', () => {
    expect(pedidosAReceberTexto(['Distribuidora X', 'Hortifruti Y'])).toBe(
      'Mercadoria a receber hoje: 2 entregas (Distribuidora X, Hortifruti Y).',
    )
  })
})

describe('estoqueValidadeTexto', () => {
  it('null sem itens próximos', () => {
    expect(estoqueValidadeTexto([], '2026-08-25')).toBeNull()
  })
  it('singular, já vencido', () => {
    expect(estoqueValidadeTexto([{ title: 'Frango', validade: '2026-08-20' }], '2026-08-25')).toBe(
      'Validade próxima: "Frango" vencido.',
    )
  })
  it('plural, com rótulos individuais', () => {
    const texto = estoqueValidadeTexto(
      [
        { title: 'Frango', validade: '2026-08-25' },
        { title: 'Leite', validade: '2026-08-26' },
      ],
      '2026-08-25',
    )
    expect(texto).toBe('Validade próxima: 2 itens perto do vencimento — Frango (vence hoje), Leite (vence em 1 dia).')
  })
})

describe('contasAPagarTexto', () => {
  const hoje = '2026-12-15'
  it('sem contas vencidas ou do dia, não avisa', () => {
    expect(contasAPagarTexto([{ vencimento: '2026-12-20', valor: 50, pago_em: null }], hoje)).toBeNull()
  })
  it('ignora contas pagas', () => {
    expect(contasAPagarTexto([{ vencimento: '2026-12-01', valor: 50, pago_em: '2026-12-02' }], hoje)).toBeNull()
  })
  it('resume vencidas e as que vencem hoje', () => {
    const t = contasAPagarTexto(
      [
        { vencimento: '2026-12-01', valor: 100, pago_em: null },
        { vencimento: '2026-12-10', valor: 50, pago_em: null },
        { vencimento: '2026-12-15', valor: 30, pago_em: null },
      ],
      hoje,
    )
    expect(t).toContain('2 vencidas')
    expect(t).toContain('1 vence hoje')
  })
})
