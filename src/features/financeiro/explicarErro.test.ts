import { describe, expect, it } from 'vitest'
import { explicarErro } from './explicarErro'

describe('explicarErro', () => {
  it('lê o erro do banco, que não é instanceof Error', () => {
    expect(explicarErro({ message: 'Produto em Unidade só aceita quantidade inteira', code: 'P0001' }, 'Não lancei')).toContain('número inteiro')
    expect(explicarErro({ message: 'algo específico', code: 'P0001' }, 'Não lancei')).toBe('Não lancei: algo específico (código P0001)')
  })
  it('explica falta de conexão', () => {
    expect(explicarErro(new TypeError('Failed to fetch'), 'X')).toContain('sem conexão')
  })
})
