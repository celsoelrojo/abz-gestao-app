// Aviso de vencimentos do dia no Telegram. TypeScript puro (sem dependências),
// para rodar na Edge Function e ser testado pelo vitest.
import { esc } from './agenda.ts'

export interface ContaAviso {
  descricao: string
  fornecedor: string | null
  categoria: string
  valor: number
  vencimento: string
  parcela: number | null
  parcelas: number | null
  itens_nota: unknown[] | null
}

const LIMITE = 3500 // o Telegram corta em 4096

const brl = (v: number) => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const dataBr = (iso: string) => iso.split('-').reverse().join('/')

// Mesma regra de src/features/financeiro/tipoConta.ts (ehCompra).
const ehCompra = (c: ContaAviso) =>
  c.categoria.startsWith('Mercadoria') || c.categoria === 'Limpeza e descartáveis' || (c.itens_nota?.length ?? 0) > 0

function linha(c: ContaAviso, comData: boolean): string {
  const parcela = c.parcela && c.parcelas ? ` (${c.parcela}/${c.parcelas})` : ''
  const fornecedor = c.fornecedor && c.fornecedor !== c.descricao ? ` · ${esc(c.fornecedor)}` : ''
  const venceu = comData ? ` · venceu em ${dataBr(c.vencimento)}` : ''
  return `• ${esc(c.descricao)}${parcela}${fornecedor}: <b>${brl(Number(c.valor))}</b>${venceu}`
}

// Só avisa em dia que tem vencimento; as atrasadas vão junto, como lembrete.
export function mensagensPagamentos(hoje: string, abertas: ContaAviso[]): string[] {
  const doDia = abertas.filter((c) => c.vencimento === hoje)
  if (doDia.length === 0) return []
  const atrasadas = abertas.filter((c) => c.vencimento < hoje)

  const linhas = [`💰 <b>Pagamentos de hoje (${dataBr(hoje)})</b>`]
  const bloco = (titulo: string, contas: ContaAviso[], comData = false) => {
    if (contas.length === 0) return
    const total = contas.reduce((s, c) => s + Number(c.valor), 0)
    linhas.push('', `<b>${titulo}</b> · ${brl(total)}`, ...contas.map((c) => linha(c, comData)))
  }
  bloco('Compras (mercadorias)', doDia.filter(ehCompra))
  bloco('Despesas', doDia.filter((c) => !ehCompra(c)))
  bloco('Atrasadas, ainda em aberto', atrasadas, true)

  const mensagens: string[] = []
  let atual = ''
  for (const l of linhas) {
    if (atual && atual.length + l.length + 1 > LIMITE) {
      mensagens.push(atual)
      atual = l
    } else atual = atual || mensagens.length > 0 ? `${atual}\n${l}` : l
  }
  if (atual) mensagens.push(atual)
  return mensagens
}
