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
}

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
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
    valor: typeof b.valor === 'number' && b.valor > 0 ? Math.round(b.valor * 100) / 100 : 0,
    vencimento: data(b.vencimento),
    dataPagamento: data(b.data_pagamento),
    observacoes: texto(b.observacoes),
  }
}

// Contas já lançadas com o mesmo valor: evita lançar o mesmo boleto duas vezes.
export function contasParecidas(contas: ContaPagarRow[], valor: number, vencimento: string) {
  const mesmoValor = contas.filter((c) => Math.abs(c.valor - valor) < 0.005)
  return {
    abertas: mesmoValor.filter((c) => !c.pago_em),
    jaLancada: mesmoValor.find((c) => c.vencimento === vencimento) ?? null,
  }
}
