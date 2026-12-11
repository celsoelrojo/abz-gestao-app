import { describe, expect, it } from 'vitest'
import { lancamentosDoExtrato, lerDataHora, lerValor, mesDoLancamento, resumoMensal, rotuloMes } from './extratoHelpers'

const CAB = ['Movimentação', 'Tipo', 'Valor', 'Saldo antes', 'Saldo depois', 'Tarifa', 'Data', 'Nosso Número', 'Situação', 'Destino', 'Destino Documento', 'Destino Instituição', 'Destino Agência', 'Destino Conta', 'Origem', 'Origem Documento', 'Origem Instituição', 'Origem Agência', 'Origem Conta']
const BAR = ['BAR LTDA', '00.000.000/0001-00', 'Stone Instituição de Pagamento S.A.', '0001', '123-4']
const linha = (mov: string, tipo: string, valor: string, antes: string, depois: string, tarifa: string, data: string, outro: string[]) =>
  mov === 'Crédito' ? [mov, tipo, valor, antes, depois, tarifa, data, '', 'FINISHED', ...BAR, ...outro] : [mov, tipo, valor, antes, depois, tarifa, data, '', 'Enviado', ...outro, ...BAR]
const CLIENTE = ['Fulana', '***.312.165-**', 'NU PAGAMENTOS', 'Desconhecido', 'Desconhecido']
const FORNECEDOR = ['PIX Marketplace', '10.573.521/0001-91', 'MERCADO PAGO', 'Desconhecido', 'Desconhecido']

describe('lerValor / lerDataHora', () => {
  it('lê os formatos do extrato', () => {
    expect(lerValor('R$ 14.478,90')).toBe(14478.9)
    expect(lerValor('-207,76')).toBe(-207.76)
    expect(lerValor('Grátis')).toBe(0)
    expect(lerValor('12.5')).toBe(12.5)
    expect(lerValor('')).toBeNull()
    expect(lerDataHora('30/11/2026 17:29')).toBe('2026-11-30T17:29:00-03:00')
    expect(lerDataHora('xx')).toBeNull()
  })
})

describe('lancamentosDoExtrato', () => {
  const linhas = [
    CAB,
    linha('Débito', 'Pix', '-207,76', 'R$ 14.478,90', 'R$ 14.271,14', 'Grátis', '30/11/2026 17:29', FORNECEDOR),
    linha('Crédito', 'Transação', '51,70', 'R$ 4.975,14', 'R$ 5.026,56', 'R$ 0,28', '01/11/2026 00:18', CLIENTE),
    ['', '', ''],
    ['lixo', 'x', 'y'],
  ]
  it('converte as linhas, com conta, contraparte e chave', () => {
    const { lancamentos, ignoradas } = lancamentosDoExtrato(linhas)
    expect(ignoradas).toBe(1)
    expect(lancamentos).toHaveLength(2)
    const [deb, cred] = lancamentos
    expect(deb).toMatchObject({ conta: 'Stone 123-4', conta_documento: '00.000.000/0001-00', movimentacao: 'Débito', valor: -207.76, tarifa: 0, contraparte_nome: 'PIX Marketplace', saldo_depois: 14271.14 })
    expect(cred).toMatchObject({ conta: 'Stone 123-4', valor: 51.7, tarifa: 0.28, contraparte_nome: 'Fulana', contraparte_documento: '***.312.165-**' })
    expect(cred.chave).toBe('Stone 123-4|2026-11-01T00:18:00-03:00|51.70|5026.56|Transação')
  })
  it('linhas idênticas ganham chaves diferentes', () => {
    const l = linha('Crédito', 'Pix', '10,00', '', '', '', '01/11/2026 10:00', CLIENTE)
    const { lancamentos } = lancamentosDoExtrato([CAB, l, [...l]])
    expect(new Set(lancamentos.map((x) => x.chave)).size).toBe(2)
  })
  it('recusa planilha sem as colunas do extrato', () => {
    expect(() => lancamentosDoExtrato([['Nome', 'Idade']])).toThrow('Movimentação')
    expect(() => lancamentosDoExtrato([['Movimentação', 'Tipo']])).toThrow('valor, data')
  })
})

describe('resumoMensal', () => {
  it('entradas, saídas (com tarifas) e resultado por mês; meses recentes primeiro', () => {
    const r = resumoMensal([
      { data_hora: '2026-11-01T00:18:00-03:00', tipo: 'Transação', valor: 51.7, tarifa: 0.28, saldo_depois: 5026.56 },
      { data_hora: '2026-11-30T17:29:00-03:00', tipo: 'Pix', valor: -207.76, tarifa: 0, saldo_depois: 14271.14 },
      { data_hora: '2026-11-30T08:00:00-03:00', tipo: 'Recebível de Cartão', valor: 1000, tarifa: 0, saldo_depois: 14478.9 },
      // 31/10 23:30 em Brasília é 01/11 em UTC: tem que ficar em outubro.
      { data_hora: '2026-11-01T02:30:00Z', tipo: 'Pix', valor: -10, tarifa: 0, saldo_depois: 100 },
    ])
    expect(r.map((m) => m.mes)).toEqual(['2026-11', '2026-10'])
    expect(r[0]).toMatchObject({ entradas: 1051.7, saidas: 208.04, tarifas: 0.28, resultado: 843.66, saldoFinal: 14271.14, quantidade: 3 })
    expect(r[0].entradasPorTipo.map((t) => t.tipo)).toEqual(['Recebível de Cartão', 'Transação'])
    expect(r[1]).toMatchObject({ entradas: 0, saidas: 10, resultado: -10 })
  })
  it('rótulos', () => {
    expect(rotuloMes('2026-11')).toBe('Novembro de 2026')
    expect(mesDoLancamento('2026-12-01T01:00:00Z')).toBe('2026-11')
  })
})
