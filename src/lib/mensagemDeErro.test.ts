import { describe, expect, it } from 'vitest'
import { mensagemDeErro } from './mensagemDeErro'

describe('mensagemDeErro', () => {
  it('usa a mensagem de um erro do Supabase (objeto simples)', () => {
    expect(mensagemDeErro({ message: 'Saldo insuficiente', code: 'P0001' }, 'padrão')).toBe('Saldo insuficiente')
  })

  it('cai no texto padrão quando não há mensagem', () => {
    expect(mensagemDeErro(null, 'padrão')).toBe('padrão')
    expect(mensagemDeErro({ message: '' }, 'padrão')).toBe('padrão')
  })
})
