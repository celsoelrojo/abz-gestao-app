import { describe, expect, it } from 'vitest'
import { arredondarCompra, calcularNecessidade, estoqueIdeal, type FichaNecessidade, type ItemNecessidade } from './necessidadeCompra'

const item = (id: string, p: Partial<ItemNecessidade> = {}): ItemNecessidade => ({
  id,
  title: id,
  marca: null,
  categoria: 'Bar',
  setores_extras: [],
  unidade: 'Quilo',
  quantidade: 0,
  medio: null,
  max: null,
  tipo_produto: 'Matéria Prima',
  ficha_producao_id: null,
  ...p,
})
const ing = (estoqueItemId: string, quantidade: number) => ({ id: `i-${estoqueItemId}`, estoqueItemId, quantidade, custoUnitario: null, percentualPerda: null })
const ficha = (id: string, rende: number, ingredientes: ReturnType<typeof ing>[], unidade: FichaNecessidade['unidade_rendimento'] = 'Litros'): FichaNecessidade => ({
  id,
  nome: id,
  qtd_lote_padrao: rende,
  unidade_rendimento: unidade,
  ingredientes,
})

// PJ Limão Taiti: rende 5 L com 0,25 kg de limão, 0,19 kg de ácido e 5 L de água.
const pj = item('pj', { title: 'PJ limão taiti', unidade: 'Litro', quantidade: 1, medio: 4, max: 10, tipo_produto: 'Remanufaturado', ficha_producao_id: 'f-pj' })
const fPj = ficha('f-pj', 5, [ing('limao', 0.25), ing('acido', 0.19), ing('agua', 5)])

describe('estoqueIdeal', () => {
  it('80% do máximo; sem máximo, o médio; sem nada, zero', () => {
    expect(estoqueIdeal({ medio: 4, max: 10 })).toBe(8)
    expect(estoqueIdeal({ medio: 4, max: null })).toBe(4)
    expect(estoqueIdeal({ medio: null, max: null })).toBe(0)
  })
})

describe('calcularNecessidade', () => {
  it('remanufaturado abaixo do médio vira produção e os ingredientes entram na compra', () => {
    // Faltam 7 L de PJ (ideal 8, tem 1) = 1,4 receita.
    const r = calcularNecessidade([pj, item('limao'), item('acido'), item('agua', { unidade: 'Litro', quantidade: 3 })], [fPj])
    expect(r.produzir.map((p) => [p.item.id, p.quantidade])).toEqual([['pj', 7]])
    expect(r.comprar.find((c) => c.item.id === 'pj')).toBeUndefined()
    const q = Object.fromEntries(r.comprar.map((c) => [c.item.id, c.quantidade]))
    expect(q).toEqual({ limao: 0.35, acido: 0.27, agua: 4 }) // água: precisa 7, tem 3
    expect(r.comprar.find((c) => c.item.id === 'limao')?.origens).toEqual([{ produto: 'PJ limão taiti', quantidade: 0.35 }])
  })

  it('ingrediente com estoque suficiente não entra na compra', () => {
    const r = calcularNecessidade([pj, item('limao', { quantidade: 5 }), item('acido', { quantidade: 5 }), item('agua', { unidade: 'Litro', quantidade: 100 })], [fPj])
    expect(r.comprar).toEqual([])
    expect(r.produzir).toHaveLength(1)
  })

  it('ingrediente já abaixo do próprio médio soma a reposição e a produção', () => {
    const limao = item('limao', { quantidade: 0.5, medio: 1, max: 2 }) // ideal 1,6
    const r = calcularNecessidade([pj, limao, item('acido', { quantidade: 9 }), item('agua', { unidade: 'Litro', quantidade: 99 })], [fPj])
    const c = r.comprar.find((x) => x.item.id === 'limao')!
    expect(c.quantidade).toBe(1.45) // 1,6 + 0,35 - 0,5
    expect(c.proprio).toBe(true)
  })

  it('produção dentro de produção repassa a necessidade (Ginger Ale -> Xarope de gengibre -> gengibre)', () => {
    const ginger = item('ginger', { unidade: 'Litro', medio: 2, max: 5, tipo_produto: 'Remanufaturado', ficha_producao_id: 'f-ginger' }) // falta 4
    const xarope = item('xarope', { unidade: 'Litro', tipo_produto: 'Remanufaturado', ficha_producao_id: 'f-xarope' })
    const r = calcularNecessidade(
      [ginger, xarope, item('gengibre')],
      [ficha('f-ginger', 1, [ing('xarope', 0.5)]), ficha('f-xarope', 2, [ing('gengibre', 1)])],
    )
    expect(r.produzir.map((p) => [p.item.id, p.quantidade])).toEqual([
      ['ginger', 4],
      ['xarope', 2],
    ])
    expect(r.comprar.map((c) => [c.item.id, c.quantidade])).toEqual([['gengibre', 1]])
  })

  it('remanufaturado sem ficha utilizável continua na compra, com o motivo', () => {
    const semFicha = item('molho', { unidade: 'Grama', quantidade: 1, medio: 4, max: 6, tipo_produto: 'Remanufaturado' })
    const fichaErrada = item('pj2', { unidade: 'Litro', medio: 4, tipo_produto: 'Remanufaturado', ficha_producao_id: 'f-kg' })
    const r = calcularNecessidade([semFicha, fichaErrada], [ficha('f-kg', 1, [ing('x', 1)], 'Quilos')])
    expect(r.semFicha.map((s) => [s.item.id, s.motivo])).toEqual([
      ['molho', 'sem ficha de produção ligada'],
      ['pj2', 'a ficha rende em Quilos, o produto está em Litro'],
    ])
    expect(r.comprar.map((c) => c.item.id)).toEqual(['molho', 'pj2'])
  })

  it('remanufaturado acima do médio não gera nada', () => {
    expect(calcularNecessidade([{ ...pj, quantidade: 6 }, item('limao')], [fPj])).toEqual({ comprar: [], produzir: [], semFicha: [] })
  })

  it('fichas que usam uma à outra não travam', () => {
    const a = item('a', { unidade: 'Litro', medio: 1, tipo_produto: 'Remanufaturado', ficha_producao_id: 'fa' })
    const b = item('b', { unidade: 'Litro', tipo_produto: 'Remanufaturado', ficha_producao_id: 'fb' })
    const r = calcularNecessidade([a, b], [ficha('fa', 1, [ing('b', 1)]), ficha('fb', 1, [ing('a', 1)])])
    expect(r.produzir.length).toBeGreaterThan(0)
  })
})

describe('arredondarCompra', () => {
  it('unidade e embalagem para cima no inteiro; peso e volume em centésimos', () => {
    expect(arredondarCompra(0.45, 'Unidade')).toBe(1)
    expect(arredondarCompra(2.01, 'Fardo')).toBe(3)
    expect(arredondarCompra(0.351, 'Quilo')).toBe(0.36)
    expect(arredondarCompra(4, 'Litro')).toBe(4)
  })
})
