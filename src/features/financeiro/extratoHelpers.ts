// Financeiro > Entradas e saídas: leitura do extrato do banco (planilha da
// Stone) e o resumo por mês. Entradas = créditos; saídas = débitos + tarifas
// (a Stone cobra a tarifa à parte do valor); resultado = entradas − saídas,
// que é exatamente quanto o saldo da conta mudou no mês.

export interface LancamentoExtrato {
  conta: string
  // CNPJ/CPF da própria conta (para reconhecer transferência entre contas da empresa).
  conta_documento: string | null
  data_hora: string
  movimentacao: 'Crédito' | 'Débito'
  tipo: string
  valor: number
  tarifa: number
  saldo_antes: number | null
  saldo_depois: number | null
  situacao: string | null
  contraparte_nome: string | null
  contraparte_documento: string | null
  contraparte_instituicao: string | null
  nosso_numero: string | null
  chave: string
}

const COLUNAS = {
  movimentacao: 'movimentação',
  tipo: 'tipo',
  valor: 'valor',
  saldoAntes: 'saldo antes',
  saldoDepois: 'saldo depois',
  tarifa: 'tarifa',
  data: 'data',
  nossoNumero: 'nosso número',
  situacao: 'situação',
  destino: 'destino',
  destinoDocumento: 'destino documento',
  destinoInstituicao: 'destino instituição',
  destinoConta: 'destino conta',
  origem: 'origem',
  origemDocumento: 'origem documento',
  origemInstituicao: 'origem instituição',
  origemConta: 'origem conta',
} as const
const OBRIGATORIAS: (keyof typeof COLUNAS)[] = ['movimentacao', 'tipo', 'valor', 'data']

const normalizar = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const vazio = (s: string | undefined) => {
  const t = (s ?? '').trim()
  return t === '' || t.toLowerCase() === 'desconhecido' ? null : t
}

// "R$ 14.478,90", "-207,76", "Grátis", "12.5" (número do Excel) -> número.
export function lerValor(texto: string | undefined): number | null {
  const t = (texto ?? '').trim()
  if (!t) return null
  if (/^grátis$/i.test(t)) return 0
  if (/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(t)) return Math.round(Number(t) * 100) / 100
  const limpo = t.replace(/R\$\s?/i, '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.')
  const n = Number(limpo)
  return Number.isFinite(n) && limpo !== '' ? Math.round(n * 100) / 100 : null
}

// "30/11/2026 17:29" (horário de Brasília) ou número de série do Excel -> ISO com fuso.
export function lerDataHora(texto: string | undefined): string | null {
  const t = (texto ?? '').trim()
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}T${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}-03:00`
  if (/^\d+(\.\d+)?$/.test(t)) {
    const d = new Date(Math.round((Number(t) - 25569) * 86400) * 1000)
    return d.toISOString().slice(0, 19) + '-03:00'
  }
  return null
}

export interface ResultadoLeitura {
  lancamentos: LancamentoExtrato[]
  ignoradas: number
}

export function lancamentosDoExtrato(linhas: string[][]): ResultadoLeitura {
  const iCab = linhas.findIndex((l) => l.some((c) => normalizar(c) === 'movimentação'))
  if (iCab < 0) throw new Error('Não encontrei a coluna "Movimentação". Use o extrato da Stone exportado em Excel.')
  const cab = linhas[iCab].map(normalizar)
  const idx = Object.fromEntries(Object.entries(COLUNAS).map(([k, nome]) => [k, cab.indexOf(nome)])) as Record<keyof typeof COLUNAS, number>
  const faltando = OBRIGATORIAS.filter((k) => idx[k] < 0)
  if (faltando.length) throw new Error(`O extrato não tem as colunas: ${faltando.map((k) => COLUNAS[k]).join(', ')}.`)
  const cel = (l: string[], k: keyof typeof COLUNAS) => (idx[k] >= 0 ? l[idx[k]] : undefined)

  const lancamentos: LancamentoExtrato[] = []
  let ignoradas = 0
  for (const l of linhas.slice(iCab + 1)) {
    if (l.every((c) => !c.trim())) continue
    const mov = normalizar(cel(l, 'movimentacao') ?? '')
    const movimentacao = mov.startsWith('créd') || mov.startsWith('cred') ? 'Crédito' : mov.startsWith('déb') || mov.startsWith('deb') ? 'Débito' : null
    const valorBruto = lerValor(cel(l, 'valor'))
    const data = lerDataHora(cel(l, 'data'))
    if (!movimentacao || valorBruto == null || !data) {
      ignoradas++
      continue
    }
    // O sinal segue a movimentação, mesmo se a planilha trouxer sem sinal.
    const valor = movimentacao === 'Débito' ? -Math.abs(valorBruto) : Math.abs(valorBruto)
    const credito = movimentacao === 'Crédito'
    // Nossa conta é o destino num crédito e a origem num débito.
    const nossaInst = vazio(cel(l, credito ? 'destinoInstituicao' : 'origemInstituicao'))
    const nossaConta = vazio(cel(l, credito ? 'destinoConta' : 'origemConta'))
    const conta = [nossaInst?.split(/\s+/)[0], nossaConta].filter(Boolean).join(' ') || 'Conta'
    const contaDocumento = vazio(cel(l, credito ? 'destinoDocumento' : 'origemDocumento'))
    const tipo = (cel(l, 'tipo') ?? '').trim() || '—'
    const saldoDepois = lerValor(cel(l, 'saldoDepois'))
    lancamentos.push({
      conta,
      conta_documento: contaDocumento,
      data_hora: data,
      movimentacao,
      tipo,
      valor,
      tarifa: Math.abs(lerValor(cel(l, 'tarifa')) ?? 0),
      saldo_antes: lerValor(cel(l, 'saldoAntes')),
      saldo_depois: saldoDepois,
      situacao: vazio(cel(l, 'situacao')),
      contraparte_nome: vazio(cel(l, credito ? 'origem' : 'destino')),
      contraparte_documento: vazio(cel(l, credito ? 'origemDocumento' : 'destinoDocumento')),
      contraparte_instituicao: vazio(cel(l, credito ? 'origemInstituicao' : 'destinoInstituicao')),
      nosso_numero: vazio(cel(l, 'nossoNumero')),
      chave: [conta, data, valor.toFixed(2), saldoDepois?.toFixed(2) ?? '', tipo].join('|'),
    })
  }
  // Duas linhas idênticas na mesma planilha (raro): numera para não perder nenhuma.
  const vistas = new Map<string, number>()
  for (const lan of lancamentos) {
    const n = (vistas.get(lan.chave) ?? 0) + 1
    vistas.set(lan.chave, n)
    if (n > 1) lan.chave += `|${n}`
  }
  return { lancamentos, ignoradas }
}

// ---- Resumo mensal ----

type ParaResumo = Pick<LancamentoExtrato, 'data_hora' | 'tipo' | 'valor' | 'tarifa' | 'saldo_depois'>

// Mês (AAAA-MM) no horário de Brasília.
export function mesDoLancamento(dataHora: string): string {
  return new Date(new Date(dataHora).getTime() - 3 * 3600_000).toISOString().slice(0, 7)
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export function rotuloMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  const nome = MESES[m - 1] ?? mes
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${a}`
}

export interface LinhaTipo {
  tipo: string
  total: number
  quantidade: number
}

export interface ResumoMes {
  mes: string
  entradas: number
  saidas: number
  tarifas: number
  resultado: number
  entradasPorTipo: LinhaTipo[]
  saidasPorTipo: LinhaTipo[]
  saldoFinal: number | null
  quantidade: number
}

const r2 = (n: number) => Math.round(n * 100) / 100

function somarPorTipo(mapa: Map<string, LinhaTipo>, tipo: string, valor: number) {
  const l = mapa.get(tipo) ?? { tipo, total: 0, quantidade: 0 }
  l.total = r2(l.total + valor)
  l.quantidade++
  mapa.set(tipo, l)
}

// Meses do mais recente para o mais antigo.
export function resumoMensal(lancamentos: ParaResumo[]): ResumoMes[] {
  const porMes = new Map<string, ParaResumo[]>()
  for (const l of lancamentos) {
    const mes = mesDoLancamento(l.data_hora)
    porMes.set(mes, [...(porMes.get(mes) ?? []), l])
  }
  return [...porMes.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([mes, doMes]) => {
      const ent = new Map<string, LinhaTipo>()
      const sai = new Map<string, LinhaTipo>()
      let entradas = 0
      let saidasDebito = 0
      let tarifas = 0
      for (const l of doMes) {
        const v = Number(l.valor)
        if (v > 0) {
          entradas += v
          somarPorTipo(ent, l.tipo, v)
        } else if (v < 0) {
          saidasDebito += -v
          somarPorTipo(sai, l.tipo, -v)
        }
        tarifas += Number(l.tarifa) || 0
      }
      const ultimo = [...doMes].sort((a, b) => b.data_hora.localeCompare(a.data_hora))[0]
      const saidas = r2(saidasDebito + tarifas)
      const ordenar = (m: Map<string, LinhaTipo>) => [...m.values()].sort((a, b) => b.total - a.total)
      return {
        mes,
        entradas: r2(entradas),
        saidas,
        tarifas: r2(tarifas),
        resultado: r2(entradas - saidas),
        entradasPorTipo: ordenar(ent),
        saidasPorTipo: ordenar(sai),
        saldoFinal: ultimo?.saldo_depois != null ? Number(ultimo.saldo_depois) : null,
        quantidade: doMes.length,
      }
    })
}
