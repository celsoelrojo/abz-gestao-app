import { describe, expect, it } from 'vitest'
import { daBase, opcoesDeQuantidade, paraBase, textoQuantidade } from './subUnidade'

const garrafa = { unidade: 'Unidade' as const, volume_padrao: 750, volume_padrao_unidade: 'Mililitro' as const }

describe('digitação em ml/g', () => {
  it('converte para a unidade do produto e de volta', () => {
    const [, ml] = opcoesDeQuantidade({ unidade: 'Litro' })
    expect(paraBase('450', ml.fator)).toBe('0.45')
    expect(daBase('0.45', ml.fator)).toBe('450')
    expect(paraBase('', ml.fator)).toBe('')
  })
  it('garrafa: 50 ml são uma fração da unidade', () => {
    const [un, ml, litro] = opcoesDeQuantidade(garrafa)
    expect([un.rotulo, ml.rotulo, litro.rotulo]).toEqual(['un', 'ml', 'L'])
    const guardado = paraBase('50', ml.fator)
    expect(Number(guardado)).toBeCloseTo(50 / 750, 7)
    expect(daBase(guardado, ml.fator)).toBe('50')
    expect(textoQuantidade(Number(guardado), garrafa)).toBe('50 ml')
  })
  it('pacote usa o conteúdo de todas as peças; sem conteúdo não há opção', () => {
    const pacote = { unidade: 'Pacote' as const, volume_padrao: 1.5, volume_padrao_unidade: 'Quilo' as const, unidades_por_embalagem: 2 }
    expect(paraBase('300', opcoesDeQuantidade(pacote)[1].fator)).toBe('0.1')
    expect(opcoesDeQuantidade({ unidade: 'Unidade' })).toEqual([])
    expect(textoQuantidade(2, { unidade: 'Unidade' })).toBe('2 Unidade')
  })
})
