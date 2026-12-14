import { CATEGORIAS_DESPESA } from './financeiroConstants'
import type { ContaPagarRow } from '../../types/database'

export interface DespesaLida {
  legivel: boolean
  beneficiario: string
  descricao: string
  categoria: string
  valor: number
  vencimento: string
  dataPagamento: string
  observacoes: string
  // Preenchido só quando há dois ou mais recebedores (folha, 13º...).
  pagamentos: Recebedor[]
}

export interface Recebedor {
  nome: string
  valor: number
  dataPagamento: string
}

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const reais = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v * 100) / 100 : 0)
const data = (v: unknown) => {
  const t = texto(v)
  const d = new Date(t + 'T00:00:00Z')
  return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(t) ? t : ''
}

// O que vem da IA nunca vai direto pra tela: tipos, datas e categoria conferidos.
export function sanearDespesa(bruto: unknown): DespesaLida {
  const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>
  const categoria = texto(b.categoria)
  return {
    legivel: b.legivel === true,
    beneficiario: texto(b.beneficiario),
    descricao: texto(b.descricao) || texto(b.beneficiario),
    categoria: CATEGORIAS_DESPESA.includes(categoria) ? categoria : 'Outros',
    valor: reais(b.valor),
    vencimento: data(b.vencimento),
    dataPagamento: data(b.data_pagamento),
    observacoes: texto(b.observacoes),
    pagamentos: sanearRecebedores(b.pagamentos),
  }
}

// Valor zerado é mantido: a pessoa precisa aparecer para o valor ser digitado.
function sanearRecebedores(bruto: unknown): Recebedor[] {
  const lista = (Array.isArray(bruto) ? bruto : [])
    .map((p) => (p && typeof p === 'object' ? p : {}) as Record<string, unknown>)
    .map((p) => ({ nome: texto(p.nome), valor: reais(p.valor), dataPagamento: data(p.data_pagamento) }))
    .filter((p) => p.nome)
  return lista.length > 1 ? lista : []
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

// Conta do mesmo valor que cita o nome da pessoa (na descrição ou no credor).
export function contaDoRecebedor(contas: ContaPagarRow[], nome: string, valor: number): ContaPagarRow[] {
  const alvo = semAcento(nome)
  if (!alvo) return []
  return contas.filter(
    (c) => Math.abs(c.valor - valor) < 0.005 && semAcento(`${c.descricao} | ${c.fornecedor ?? ''}`).includes(alvo),
  )
}

// Contas já lançadas com o mesmo valor: evita lançar o mesmo boleto duas vezes.
export function contasParecidas(contas: ContaPagarRow[], valor: number, vencimento: string) {
  const mesmoValor = contas.filter((c) => Math.abs(c.valor - valor) < 0.005)
  return {
    abertas: mesmoValor.filter((c) => !c.pago_em),
    jaLancada: mesmoValor.find((c) => c.vencimento === vencimento) ?? null,
  }
}
