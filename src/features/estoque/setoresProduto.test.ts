import { describe, expect, it } from 'vitest'
import { itemNoSetor, itemVisivelPara, rotuloSetores, setoresDoItem } from './setoresProduto'

const limao = { categoria: 'Bar' as const, setores_extras: ['Cozinha' as const] }
const gelo = { categoria: 'Bar' as const, setores_extras: [] }

describe('produto compartilhado entre setores', () => {
  it('aparece no setor dono e nos extras', () => {
    expect(itemNoSetor(limao, 'Bar')).toBe(true)
    expect(itemNoSetor(limao, 'Cozinha')).toBe(true)
    expect(itemNoSetor(limao, 'Salão')).toBe(false)
    expect(itemNoSetor(gelo, 'Cozinha')).toBe(false)
  })
  it('visível se algum setor do usuário bate', () => {
    expect(itemVisivelPara(limao, ['Cozinha'])).toBe(true)
    expect(itemVisivelPara(gelo, ['Cozinha'])).toBe(false)
  })
  it('rótulo e lista sem repetir o dono', () => {
    expect(setoresDoItem({ categoria: 'Bar', setores_extras: ['Bar', 'Cozinha'] })).toEqual(['Bar', 'Cozinha'])
    expect(rotuloSetores(limao)).toBe('Bar + Cozinha')
    expect(rotuloSetores({ categoria: 'Cozinha', setores_extras: null })).toBe('Cozinha')
  })
})
