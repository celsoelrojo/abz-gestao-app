import { describe, expect, it } from 'vitest'
import {
  agruparDestinatarios,
  chaveDestinatario,
  documentosProprios,
  idsDeRetencao,
  recorrentes,
  saidasPorCategoria,
  sugerirCategoria,
  type ContextoSugestao,
  type LancamentoDest,
} from './destinatariosHelpers'

let seq = 0
const lan = (data: string, valor: number, nome: string | null = null, doc: string | null = null, tipo = 'Pix', tarifa = 0): LancamentoDest => ({
  id: `l${++seq}`,
  conta_documento: '45.432.581/0001-79',
  data_hora: `${data}-03:00`,
  tipo,
  valor,
  tarifa,
  contraparte_nome: nome,
  contraparte_documento: doc,
  contraparte_instituicao: null,
})
const ctx: ContextoSugestao = { cnpjsDeNotas: new Set(['42671071000166']), nomesFornecedores: ['Horta Viva'] }

describe('chaveDestinatario', () => {
  it('CNPJ pelos dígitos; CPF mascarado junto com o nome', () => {
    expect(chaveDestinatario('CAIXA ECONOMICA FEDERAL', '00.360.305/0001-04')).toBe('cnpj:00360305000104')
    expect(chaveDestinatario('CAIXA CARTOES', '00.360.305/0001-04')).toBe('cnpj:00360305000104')
    expect(chaveDestinatario('Gabriela  Lins', '***.727.335-**')).toBe('pf:***.727.335-**|GABRIELA LINS')
    expect(chaveDestinatario(null, 'x')).toBeNull()
  })
})

describe('idsDeRetencao', () => {
  it('débito "Transação" sem destinatário no mesmo minuto de uma entrada', () => {
    const entrada = lan('2026-11-30T08:27:00', 880.96, null, null, 'Recebível de Cartão')
    const ret = lan('2026-11-30T08:27:00', -132.14, null, null, 'Transação')
    const solto = lan('2026-11-30T09:00:00', -10, null, null, 'Transação')
    const pix = lan('2026-11-30T08:27:00', -50, 'Fulano', '***.1-**')
    expect([...idsDeRetencao([entrada, ret, solto, pix])]).toEqual([ret.id])
  })
})

describe('sugerirCategoria', () => {
  it('notas fiscais, cadastro de fornecedores e palavras conhecidas', () => {
    expect(sugerirCategoria('HIPER CARNE PASSOS LTDA', '42.671.071/0001-66', ctx)).toBe('Fornecedor')
    expect(sugerirCategoria('HORTA VIVA LTDA', '05.935.087/0001-02', ctx)).toBe('Fornecedor')
    expect(sugerirCategoria('ENERGISA SERGIPE', '13.017.462/0001-63', ctx)).toBe('Contas de consumo')
    expect(sugerirCategoria('MINISTERIO DA FAZENDA', '00.394.460/0058-87', ctx)).toBe('Impostos e taxas')
    expect(sugerirCategoria('FACEBOOK SERVICOS ONLINE', null, ctx)).toBe('Marketing')
    expect(sugerirCategoria('LEGISLAR ADMINISTRADORA DE IMOVEIS LTDA', null, ctx)).toBe('Aluguel')
    expect(sugerirCategoria('Gabriela Lins Brito', '***.727.335-**', ctx)).toBeNull()
    expect(sugerirCategoria('INDUSTRIA DE BEBIDAS JARDIM DAS LARANJE', '12.550.241/0001-93', ctx)).toBe('Fornecedor')
    const comProprios = { ...ctx, documentosProprios: documentosProprios([{ conta_documento: '45.432.581/0001-79' }]) }
    expect(sugerirCategoria('ARACAJU ALIMENTOS E HOSPITALIDADE LIMITADA', '45.432.581/0001-79', comProprios)).toBe('Transferência própria')
  })
})

describe('destinatários, recorrentes e categorias', () => {
  const gab = (d: string, v: number) => lan(d, v, 'Gabriela Lins Brito', '***.727.335-**')
  const lancs = [
    gab('2026-10-05T10:00:00', -1000),
    gab('2026-11-06T10:00:00', -1200),
    gab('2026-11-20T10:00:00', -300),
    lan('2026-10-10T10:00:00', -1965.25, 'ENERGISA SERGIPE', '13.017.462/0001-63'),
    lan('2026-11-01T00:18:00', 51.7, 'Cliente', '***.1-**', 'Transação', 0.28),
    lan('2026-11-01T00:18:00', -7.71, null, null, 'Transação'),
    lan('2026-11-02T10:00:00', -3000, 'LEGISLAR ADMINISTRADORA DE IMOVEIS LTDA', '04.248.066/0001-56'),
  ]
  const classif = new Map([['pf:***.727.335-**|GABRIELA LINS BRITO', 'Equipe / Freelancer']])

  it('agrupa por destinatário com total, média, meses e categoria', () => {
    const ds = agruparDestinatarios(lancs, classif, ctx)
    expect(ds.map((d) => [d.nome, d.total, d.quantidade, d.categoria, d.origemCategoria])).toEqual([
      ['LEGISLAR ADMINISTRADORA DE IMOVEIS LTDA', 3000, 1, 'Aluguel', 'sugerida'],
      ['Gabriela Lins Brito', 2500, 3, 'Equipe / Freelancer', 'manual'],
      ['ENERGISA SERGIPE', 1965.25, 1, 'Contas de consumo', 'sugerida'],
    ])
    expect(ds[1].meses).toEqual(['2026-11', '2026-10'])
    expect(ds[1].media).toBe(833.33)
  })

  it('recorrente = pago em 2+ meses; status no mês de referência', () => {
    const ds = agruparDestinatarios(lancs, classif, ctx)
    const r = recorrentes(ds, ['2026-11', '2026-10'], '2026-11')
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ mesesComPagamento: 2, mesesPossiveis: 2, mediaMensal: 1250, diaTipico: 6, pagoNoMesReferencia: true, totalNoMesReferencia: 1500 })
    const r2 = recorrentes(ds, ['2026-12', '2026-11', '2026-10'], '2026-12')
    expect(r2[0]).toMatchObject({ pagoNoMesReferencia: false, mesesPossiveis: 3 })
  })

  it('saídas do mês por categoria, com retenção e tarifas à parte', () => {
    const nov = lancs.filter((l) => l.data_hora.startsWith('2026-11'))
    const cats = saidasPorCategoria(nov, classif, ctx, idsDeRetencao(nov))
    expect(cats.map((c) => [c.tipo, c.total])).toEqual([
      ['Aluguel', 3000],
      ['Equipe / Freelancer', 1500],
      ['Retenção Stone', 7.71],
      ['Tarifas', 0.28],
    ])
  })
})
