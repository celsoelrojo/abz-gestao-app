import { describe, expect, it } from 'vitest'
import { casarComFichas, entradasDoPeriodo, itemDaLinha, lerRelatorioPlanilha, lerRelatorioTexto, normalizarNome, resumoDeVendas } from './vendasHelpers'

describe('itemDaLinha', () => {
  it('lê a linha colada do PDF', () => {
    expect(itemDaLinha('73COUVERTR$ 15,00320,0000R$ 4.800,00')).toEqual({ codigo: '73', produto: 'COUVERT', preco_unitario: 15, quantidade: 320, total: 4800 })
  })
  it('lê com espaços entre as colunas e nome com número', () => {
    expect(itemDaLinha('19 BABY 95 R$ 28,00 121,0000 R$ 3.388,00')).toMatchObject({ codigo: '19', produto: 'BABY 95', quantidade: 121, total: 3388 })
  })
  it('lê preço com centavos quebrados', () => {
    expect(itemDaLinha('68ADICIONAL MAIONESER$ 2,5012,0000R$ 30,00')).toMatchObject({ produto: 'ADICIONAL MAIONESE', preco_unitario: 2.5, quantidade: 12, total: 30 })
  })
  it('ignora cabeçalho e rodapé', () => {
    expect(itemDaLinha('CódigoProdutoUnitQtdTotal')).toBeNull()
    expect(itemDaLinha('QUANTIDADE TOTAL: 3.512,0000        TOTAL PRODUTOS: R$ 80.400,00')).toBeNull()
  })
})

describe('lerRelatorioTexto', () => {
  const texto = `Empresa: X
Período: 1/11/2026 à
30/11/2026
CódigoProdutoUnitQtdTotal
73COUVERTR$ 15,00320,0000R$ 4.800,00
42CROCHICKENR$ 29,00183,0000R$ 5.307,00
42CROCHICKENR$ 29,001,0000R$ 29,00
99ERRADOR$ 10,005,0000R$ 90,00
QUANTIDADE TOTAL: 3.512,0000        TOTAL PRODUTOS: R$ 80.400,00`
  const r = lerRelatorioTexto(texto)
  it('lê período, total e itens', () => {
    expect(r.inicio).toBe('2026-11-01')
    expect(r.fim).toBe('2026-11-30')
    expect(r.totalDeclarado).toBe(80400)
    expect(r.itens).toHaveLength(3)
  })
  it('soma linhas repetidas do mesmo produto', () => {
    expect(r.itens.find((i) => i.codigo === '42')).toMatchObject({ quantidade: 184, total: 5336 })
  })
  it('aponta linhas em que preço × quantidade não bate com o total', () => {
    expect(r.suspeitas).toEqual(['99ERRADOR$ 10,005,0000R$ 90,00'])
  })
})

describe('lerRelatorioPlanilha', () => {
  it('lê as colunas pelo cabeçalho', () => {
    const r = lerRelatorioPlanilha([['Relatório'], ['Código', 'Produto', 'Unit', 'Qtd', 'Total'], ['73', 'COUVERT', 'R$ 15,00', '320', 'R$ 4.800,00'], ['', '', '', '', '']])
    expect(r.itens).toEqual([{ codigo: '73', produto: 'COUVERT', preco_unitario: 15, quantidade: 320, total: 4800 }])
  })
})

describe('fichas e resumo', () => {
  const itens = [
    { codigo: '1', produto: 'Croc Chicken', preco_unitario: 29, quantidade: 10, total: 290 },
    { codigo: '2', produto: 'COUVERT', preco_unitario: 10, quantidade: 10, total: 100 },
  ]
  const casados = casarComFichas(itens, [{ id: 'f1', nome: 'CROC CHICKEN' }])
  it('casa pelo nome sem diferenciar maiúsculas e acento', () => {
    expect(casados[0]).toMatchObject({ produto: 'Croc Chicken', fichaId: 'f1' })
    expect(casados[1].fichaId).toBeNull()
    expect(normalizarNome('  Coração  Bobó ')).toBe('coracao bobo')
  })
  it('resume', () => {
    expect(resumoDeVendas(casados)).toEqual({ faturamento: 390, itensVendidos: 20, produtos: 2, semFicha: 1, valorSemFicha: 100 })
  })
})

describe('entradasDoPeriodo', () => {
  it('soma só os créditos do período (Brasília)', () => {
    const l = [
      { data_hora: '2026-11-01T02:00:00Z', valor: 100 }, // 31/10 23h em Brasília: fora
      { data_hora: '2026-11-01T12:00:00Z', valor: 200 },
      { data_hora: '2026-11-30T20:00:00Z', valor: 300 },
      { data_hora: '2026-11-15T12:00:00Z', valor: -50 },
    ]
    expect(entradasDoPeriodo(l, '2026-11-01', '2026-11-30')).toBe(500)
  })
})
