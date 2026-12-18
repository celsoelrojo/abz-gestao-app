// Vendas: leitura do relatório "produtos vendidos" do software de vendas.
// Tudo puro (sem rede) para poder ser testado.

export interface ItemVendido {
  codigo: string
  produto: string
  preco_unitario: number
  quantidade: number
  total: number
}

export interface RelatorioVendas {
  inicio: string | null // AAAA-MM-DD
  fim: string | null
  totalDeclarado: number | null // "TOTAL PRODUTOS" do rodapé
  itens: ItemVendido[]
  // Linhas que pareciam produto mas não fecharam a conta (preço × quantidade ≠ total).
  suspeitas: string[]
}

const r2 = (n: number) => Math.round(n * 100) / 100

// "1.234,56" → 1234.56
export function numeroBR(texto: string): number {
  return Number(texto.replace(/\./g, '').replace(',', '.'))
}

const DINHEIRO = String.raw`(\d{1,3}(?:\.\d{3})*,\d{2})`
const QUANTIDADE = String.raw`(\d{1,3}(?:\.\d{3})*,\d{4})`
// código, nome, R$ unitário, quantidade (4 casas), R$ total — com ou sem espaços
// entre as colunas (o PDF entrega tudo colado: "73COUVERTR$ 15,00320,0000R$ 4.800,00").
const LINHA = new RegExp(String.raw`^(\d+)\s*(.+?)\s*R\$\s*${DINHEIRO}\s*${QUANTIDADE}\s*R\$\s*${DINHEIRO}$`)

export function itemDaLinha(linha: string): ItemVendido | null {
  const m = LINHA.exec(linha.trim())
  if (!m) return null
  return {
    codigo: m[1],
    produto: m[2].trim().replace(/\s+/g, ' '),
    preco_unitario: numeroBR(m[3]),
    quantidade: numeroBR(m[4]),
    total: numeroBR(m[5]),
  }
}

const dataISO = (d: string, m: string, a: string) => `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`

// Lê o texto do relatório (uma linha por linha do PDF).
export function lerRelatorioTexto(texto: string): RelatorioVendas {
  const tudo = texto.replace(/\r/g, '')
  const per = /Per[ií]odo:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*[àa]\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(tudo)
  const tot = /TOTAL PRODUTOS:\s*R\$\s*([\d.]+,\d{2})/i.exec(tudo)
  const porCodigo = new Map<string, ItemVendido>()
  const suspeitas: string[] = []
  for (const linha of tudo.split('\n')) {
    const item = itemDaLinha(linha)
    if (!item) continue
    if (Math.abs(item.preco_unitario * item.quantidade - item.total) > 0.05 * Math.max(1, item.quantidade)) suspeitas.push(linha.trim())
    const chave = `${item.codigo}|${item.produto}`
    const antigo = porCodigo.get(chave)
    if (antigo) {
      antigo.quantidade = r2(antigo.quantidade + item.quantidade)
      antigo.total = r2(antigo.total + item.total)
    } else porCodigo.set(chave, item)
  }
  return {
    inicio: per ? dataISO(per[1], per[2], per[3]) : null,
    fim: per ? dataISO(per[4], per[5], per[6]) : null,
    totalDeclarado: tot ? numeroBR(tot[1]) : null,
    itens: [...porCodigo.values()],
    suspeitas,
  }
}

// Planilha Excel/CSV com cabeçalho (Código, Produto, Unit, Qtd, Total).
export function lerRelatorioPlanilha(linhas: string[][]): RelatorioVendas {
  const norm = (s: string) => normalizarNome(s)
  const iCab = linhas.findIndex((l) => l.some((c) => norm(c) === 'produto') && l.some((c) => norm(c) === 'qtd' || norm(c) === 'quantidade'))
  if (iCab < 0) throw new Error('Não encontrei as colunas "Produto" e "Qtd" na planilha.')
  const cab = linhas[iCab].map(norm)
  const col = (...nomes: string[]) => cab.findIndex((c) => nomes.includes(c))
  const iCod = col('codigo', 'cod')
  const iProd = col('produto')
  const iUnit = col('unit', 'unitario', 'preco', 'valor unitario')
  const iQtd = col('qtd', 'quantidade')
  const iTot = col('total', 'valor total')
  const num = (t: string | undefined) => {
    const s = (t ?? '').replace(/R\$/g, '').trim()
    if (!s) return NaN
    return s.includes(',') ? numeroBR(s) : Number(s)
  }
  const itens: ItemVendido[] = []
  for (const l of linhas.slice(iCab + 1)) {
    const produto = (l[iProd] ?? '').trim()
    const quantidade = num(l[iQtd])
    if (!produto || Number.isNaN(quantidade)) continue
    const total = iTot >= 0 ? num(l[iTot]) : NaN
    const unit = iUnit >= 0 ? num(l[iUnit]) : NaN
    const t = Number.isNaN(total) ? (Number.isNaN(unit) ? NaN : r2(unit * quantidade)) : total
    if (Number.isNaN(t)) continue
    itens.push({
      codigo: iCod >= 0 ? (l[iCod] ?? '').trim() : '',
      produto,
      preco_unitario: Number.isNaN(unit) ? r2(t / (quantidade || 1)) : unit,
      quantidade,
      total: t,
    })
  }
  return { inicio: null, fim: null, totalDeclarado: null, itens, suspeitas: [] }
}

// Minúsculas, sem acento, espaços únicos: "Croc Chicken" = "CROC  CHICKEN".
export function normalizarNome(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export interface ItemComFicha extends ItemVendido {
  fichaId: string | null
  participacao: number // 0–1 do faturamento em produtos
}

// Casa cada produto com a ficha técnica de mesmo nome.
export function casarComFichas(itens: ItemVendido[], fichas: { id: string; nome: string }[]): ItemComFicha[] {
  const porNome = new Map(fichas.map((f) => [normalizarNome(f.nome), f.id]))
  const total = itens.reduce((s, i) => s + i.total, 0)
  return itens
    .map((i) => ({ ...i, fichaId: porNome.get(normalizarNome(i.produto)) ?? null, participacao: total > 0 ? i.total / total : 0 }))
    .sort((a, b) => b.total - a.total)
}

export interface ResumoVendas {
  faturamento: number
  itensVendidos: number
  produtos: number
  semFicha: number
  valorSemFicha: number
}

export function resumoDeVendas(itens: ItemComFicha[]): ResumoVendas {
  const sem = itens.filter((i) => !i.fichaId)
  return {
    faturamento: r2(itens.reduce((s, i) => s + i.total, 0)),
    itensVendidos: itens.reduce((s, i) => s + i.quantidade, 0),
    produtos: itens.length,
    semFicha: sem.length,
    valorSemFicha: r2(sem.reduce((s, i) => s + i.total, 0)),
  }
}

// Períodos que o extrato cobre: créditos entre as duas datas (horário de Brasília).
export function entradasDoPeriodo(lancamentos: { data_hora: string; valor: number }[], inicio: string, fim: string): number {
  const de = new Date(`${inicio}T00:00:00-03:00`).getTime()
  const ate = new Date(`${fim}T23:59:59.999-03:00`).getTime()
  return r2(
    lancamentos
      .filter((l) => {
        const t = new Date(l.data_hora).getTime()
        return Number(l.valor) > 0 && t >= de && t <= ate
      })
      .reduce((s, l) => s + Number(l.valor), 0),
  )
}
