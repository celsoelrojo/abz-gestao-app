// Entradas e saídas, parte 2: para quem pagamos, pagamentos recorrentes,
// categorias das saídas e a retenção automática da Stone.
import { mesDoLancamento, type LinhaTipo } from './extratoHelpers'
import type { ExtratoLancamentoRow } from '../../types/database'

export type LancamentoDest = Pick<
  ExtratoLancamentoRow,
  'id' | 'conta_documento' | 'data_hora' | 'tipo' | 'valor' | 'tarifa' | 'contraparte_nome' | 'contraparte_documento' | 'contraparte_instituicao'
>

export const CATEGORIAS_SAIDA = [
  'Fornecedor',
  'Equipe / Freelancer',
  'Aluguel',
  'Contas de consumo',
  'Impostos e taxas',
  'Marketing',
  'Serviços',
  'Retirada de sócio',
  'Transferência própria',
  'Outros',
] as const

// Categorias que a tela calcula sozinha (não se escolhem no destinatário).
export const CATEGORIA_RETENCAO = 'Retenção Stone'
export const CATEGORIA_TARIFAS = 'Tarifas'
export const SEM_CATEGORIA = 'Sem categoria'
export const SEM_DESTINATARIO = 'Sem destinatário'

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')

// CNPJ (só dígitos) identifica a empresa mesmo com nomes diferentes no Pix
// ("CAIXA ECONOMICA FEDERAL" e "CAIXA CARTOES ELO PJ"); CPF vem mascarado no
// extrato, então pessoa física é CPF mascarado + nome.
export function chaveDestinatario(nome: string | null, documento: string | null): string | null {
  if (!nome) return null
  const digitos = (documento ?? '').replace(/\D/g, '')
  if (documento && !documento.includes('*') && digitos.length === 14) return `cnpj:${digitos}`
  return `pf:${documento ?? ''}|${normalizar(nome)}`
}

const diaHora = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString()
export const diaDoMes = (iso: string) => Number(diaHora(iso).slice(8, 10))

// Retenção da Stone: débito "Transação" sem destinatário, no mesmo minuto de
// uma entrada (a Stone separa ~15% de cada recebimento, em geral para pagar
// empréstimo/capital de giro).
export function idsDeRetencao(lancamentos: LancamentoDest[]): Set<string> {
  const minutosComEntrada = new Set(lancamentos.filter((l) => Number(l.valor) > 0).map((l) => new Date(l.data_hora).getTime()))
  return new Set(
    lancamentos
      .filter((l) => Number(l.valor) < 0 && l.tipo === 'Transação' && !l.contraparte_nome && minutosComEntrada.has(new Date(l.data_hora).getTime()))
      .map((l) => l.id),
  )
}

// ---- Sugestão automática de categoria ----

export interface ContextoSugestao {
  // CNPJs (só dígitos) das notas lançadas em Contas a pagar.
  cnpjsDeNotas: Set<string>
  // Nomes do cadastro de fornecedores (Compras).
  nomesFornecedores: string[]
  // Documentos (só dígitos) das próprias contas do extrato.
  documentosProprios?: Set<string>
}

export function documentosProprios(lancamentos: Pick<LancamentoDest, 'conta_documento'>[]): Set<string> {
  return new Set(lancamentos.map((l) => (l.conta_documento ?? '').replace(/\D/g, '')).filter((d) => d.length === 14))
}

const PALAVRAS: [RegExp, (typeof CATEGORIAS_SAIDA)[number]][] = [
  [/ENERGISA|COELBA|NEOENERGIA|\bIGUA\b|\bDESO\b|SANEAMENTO|\bCLARO\b|\bVIVO\b|TELEFONICA|\bTIM\b|\bGAS\b|COPERGAS|INTERNET/, 'Contas de consumo'],
  [/MINISTERIO DA FAZENDA|RECEITA FEDERAL|SECRETARIA DA FAZENDA|SEFAZ|PREFEITURA|MUNICIPIO|DAS SIMPLES|SIMPLES NACIONAL|\bINSS\b|\bFGTS\b/, 'Impostos e taxas'],
  [/FACEBOOK|\bMETA\b|GOOGLE|INSTAGRAM|TIKTOK|IFOOD ADS/, 'Marketing'],
  [/ADMINISTRADORA DE IMOVEIS|IMOBILIARIA|IMOVEIS/, 'Aluguel'],
  [/DISTRIBUIDOR|ATACAD|ALIMENTOS|BEBIDAS|REFRESCOS|SUPERMERCADO|HORTIFRUTI|CARNES?\b|PADARIA|SENDAS|ASSAI|ATACADAO|MAKRO|ESTIVAS/, 'Fornecedor'],
]

export function sugerirCategoria(nome: string, documento: string | null, ctx: ContextoSugestao): string | null {
  const digitos = (documento ?? '').replace(/\D/g, '')
  if (digitos.length === 14 && ctx.documentosProprios?.has(digitos)) return 'Transferência própria'
  if (digitos.length === 14 && ctx.cnpjsDeNotas.has(digitos)) return 'Fornecedor'
  const n = normalizar(nome)
  if (ctx.nomesFornecedores.some((f) => normalizar(f).length >= 4 && (n.includes(normalizar(f)) || normalizar(f).includes(n)))) return 'Fornecedor'
  for (const [re, cat] of PALAVRAS) if (re.test(n)) return cat
  return null
}

// ---- Destinatários ----

export interface Destinatario {
  chave: string
  nome: string
  documento: string | null
  instituicao: string | null
  categoria: string
  // De onde veio a categoria: escolhida por alguém, sugerida pela tela, ou nenhuma.
  origemCategoria: 'manual' | 'sugerida' | 'nenhuma'
  pagamentos: LancamentoDest[]
  quantidade: number
  total: number
  media: number
  meses: string[]
}

const r2 = (n: number) => Math.round(n * 100) / 100

export function categoriaDe(
  chave: string,
  nome: string,
  documento: string | null,
  classificacoes: Map<string, string>,
  ctx: ContextoSugestao,
): { categoria: string; origem: Destinatario['origemCategoria'] } {
  const manual = classificacoes.get(chave)
  if (manual) return { categoria: manual, origem: 'manual' }
  const sugerida = sugerirCategoria(nome, documento, ctx)
  return sugerida ? { categoria: sugerida, origem: 'sugerida' } : { categoria: SEM_CATEGORIA, origem: 'nenhuma' }
}

// Saídas agrupadas por destinatário (maior total primeiro). Débitos sem
// destinatário (retenção etc.) ficam de fora.
export function agruparDestinatarios(lancamentos: LancamentoDest[], classificacoes: Map<string, string>, ctx: ContextoSugestao): Destinatario[] {
  const grupos = new Map<string, Destinatario>()
  for (const l of lancamentos) {
    const v = Number(l.valor)
    if (v >= 0) continue
    const chave = chaveDestinatario(l.contraparte_nome, l.contraparte_documento)
    if (!chave) continue
    let g = grupos.get(chave)
    if (!g) {
      const { categoria, origem } = categoriaDe(chave, l.contraparte_nome!, l.contraparte_documento, classificacoes, ctx)
      g = {
        chave,
        nome: l.contraparte_nome!,
        documento: l.contraparte_documento,
        instituicao: l.contraparte_instituicao,
        categoria,
        origemCategoria: origem,
        pagamentos: [],
        quantidade: 0,
        total: 0,
        media: 0,
        meses: [],
      }
      grupos.set(chave, g)
    }
    g.pagamentos.push(l)
    g.quantidade++
    g.total = r2(g.total + -v)
  }
  return [...grupos.values()]
    .map((g) => ({
      ...g,
      media: r2(g.total / g.quantidade),
      meses: [...new Set(g.pagamentos.map((p) => mesDoLancamento(p.data_hora)))].sort().reverse(),
      pagamentos: [...g.pagamentos].sort((a, b) => b.data_hora.localeCompare(a.data_hora)),
    }))
    .sort((a, b) => b.total - a.total)
}

// ---- Recorrentes ----

export interface Recorrente {
  destinatario: Destinatario
  mesesComPagamento: number
  // Meses importados desde o primeiro pagamento a ele.
  mesesPossiveis: number
  mediaMensal: number
  diaTipico: number
  pagoNoMesReferencia: boolean
  totalNoMesReferencia: number
}

const mediana = (ns: number[]) => {
  const s = [...ns].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

// Recorrente = recebeu em pelo menos 2 meses diferentes. `meses` são os meses
// importados; `mesReferencia`, o mais recente (onde se checa se já foi pago).
export function recorrentes(destinatarios: Destinatario[], meses: string[], mesReferencia: string): Recorrente[] {
  return destinatarios
    .filter((d) => d.meses.length >= 2)
    .map((d) => {
      const primeiro = d.meses[d.meses.length - 1]
      const doMesRef = d.pagamentos.filter((p) => mesDoLancamento(p.data_hora) === mesReferencia)
      // Dia do primeiro pagamento de cada mês.
      const dias = d.meses.map((m) => {
        const doMes = d.pagamentos.filter((p) => mesDoLancamento(p.data_hora) === m)
        return Math.min(...doMes.map((p) => diaDoMes(p.data_hora)))
      })
      return {
        destinatario: d,
        mesesComPagamento: d.meses.length,
        mesesPossiveis: meses.filter((m) => m >= primeiro).length,
        mediaMensal: r2(d.total / d.meses.length),
        diaTipico: mediana(dias),
        pagoNoMesReferencia: doMesRef.length > 0,
        totalNoMesReferencia: r2(doMesRef.reduce((s, p) => s - Number(p.valor), 0)),
      }
    })
    .sort((a, b) => b.mediaMensal - a.mediaMensal)
}

// ---- Saídas por categoria (de um mês) ----

export function saidasPorCategoria(
  lancamentos: LancamentoDest[],
  classificacoes: Map<string, string>,
  ctx: ContextoSugestao,
  retencao: Set<string>,
): LinhaTipo[] {
  const mapa = new Map<string, LinhaTipo>()
  const somar = (tipo: string, valor: number, conta = true) => {
    if (valor <= 0) return
    const l = mapa.get(tipo) ?? { tipo, total: 0, quantidade: 0 }
    l.total = r2(l.total + valor)
    if (conta) l.quantidade++
    mapa.set(tipo, l)
  }
  for (const l of lancamentos) {
    somar(CATEGORIA_TARIFAS, Number(l.tarifa) || 0, false)
    const v = Number(l.valor)
    if (v >= 0) continue
    if (retencao.has(l.id)) {
      somar(CATEGORIA_RETENCAO, -v)
      continue
    }
    const chave = chaveDestinatario(l.contraparte_nome, l.contraparte_documento)
    if (!chave) {
      somar(SEM_DESTINATARIO, -v)
      continue
    }
    somar(categoriaDe(chave, l.contraparte_nome!, l.contraparte_documento, classificacoes, ctx).categoria, -v)
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total)
}
