import { formatBRL } from '../financeiro/contaHelpers'
import { formatValidadeRotulo, validadeInfo } from '../estoque/estoqueHelpers'

// Espelha reservasHojeResumoTexto() do protótipo (script.js:2970-2979) —
// visível pra qualquer perfil (não só quem gerencia Reservas), por isso vem
// de um RPC agregado (reservas_hoje_resumo) em vez de ler a tabela direto.
export function reservasResumoTexto(noite: number): string | null {
  if (!noite) return null
  return `Hoje teremos ${noite} ${noite === 1 ? 'pessoa reservada' : 'pessoas reservadas'} para a noite conosco.`
}

// Espelha freelancersHojeResumoCozinha() (script.js:6243-6252) — só
// Cozinha/Gestor de Cozinha veem (checado pelo chamador, não aqui).
export function freelancersResumoTexto(noite: number): string | null {
  if (!noite) return null
  return `Freelancers na Noite: ${noite}.`
}

// Aviso "Mercadoria a receber hoje" — pedidos_compra com data_entrega = hoje
// e status 'aberto'. Some quando alguém finaliza o recebimento.
export function pedidosAReceberTexto(fornecedores: string[]): string | null {
  if (!fornecedores.length) return null
  if (fornecedores.length === 1) return `Mercadoria a receber hoje: entrega de ${fornecedores[0]}.`
  return `Mercadoria a receber hoje: ${fornecedores.length} entregas (${fornecedores.join(', ')}).`
}

// Espelha estoqueCriticoAlertaTexto() (script.js:2984-2997).
export function estoqueCriticoTexto(titulos: string[]): string | null {
  if (!titulos.length) return null
  return titulos.length === 1
    ? `Estoque crítico: "${titulos[0]}" atingiu o estoque mínimo.`
    : `Estoque crítico: ${titulos.length} itens atingiram o estoque mínimo (${titulos.join(', ')}).`
}

// Espelha estoqueValidadeAlertaTexto() (script.js:3004-3023), reaproveitando
// o cálculo de dias/rótulo já existente no módulo Estoque.
export function estoqueValidadeTexto(itens: { title: string; validade: string }[], hojeIso: string): string | null {
  if (!itens.length) return null
  const comRotulo = itens.map((it) => ({ title: it.title, rotulo: formatValidadeRotulo(validadeInfo(it.validade, hojeIso)) }))
  if (comRotulo.length === 1) return `Validade próxima: "${comRotulo[0].title}" ${comRotulo[0].rotulo}.`
  const detalhes = comRotulo.map((it) => `${it.title} (${it.rotulo})`).join(', ')
  return `Validade próxima: ${comRotulo.length} itens perto do vencimento — ${detalhes}.`
}

// Aviso "Contas a pagar": só o que já venceu e o que vence hoje (contas em aberto).
// Só Administrador e Gestor Geral veem (checado pelo chamador).
export function contasAPagarTexto(contas: { vencimento: string; valor: number; pago_em: string | null }[], hoje: string): string | null {
  const abertas = contas.filter((c) => !c.pago_em)
  const vencidas = abertas.filter((c) => c.vencimento < hoje)
  const hojeLista = abertas.filter((c) => c.vencimento === hoje)
  const soma = (l: { valor: number }[]) => l.reduce((t, c) => t + c.valor, 0)
  const partes: string[] = []
  if (vencidas.length) partes.push(`${vencidas.length} ${vencidas.length === 1 ? 'vencida' : 'vencidas'} (${formatBRL(soma(vencidas))})`)
  if (hojeLista.length) partes.push(`${hojeLista.length} ${hojeLista.length === 1 ? 'vence' : 'vencem'} hoje (${formatBRL(soma(hojeLista))})`)
  return partes.length ? `Contas a pagar: ${partes.join(' e ')}.` : null
}
