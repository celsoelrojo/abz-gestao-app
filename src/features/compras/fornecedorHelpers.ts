import { normalizarWhatsapp } from '../reservas/whatsapp'
import type { EstoqueUnidade, FornecedorRow } from '../../types/database'

export interface FornecedorComProdutos extends FornecedorRow {
  fornecedor_produtos: { estoque_item_id: string }[]
}

export interface NecessidadeItem {
  id: string
  title: string
  unidade: EstoqueUnidade
  // Quanto falta comprar (sugestão da Lista de Compras); null = sem sugestão.
  quantidade: number | null
}

export interface NecessidadePorFornecedor {
  fornecedor: FornecedorComProdutos
  itens: NecessidadeItem[]
}

export const idsDosProdutos = (f: FornecedorComProdutos): Set<string> => new Set(f.fornecedor_produtos.map((p) => p.estoque_item_id))

// Cada fornecedor recebe os produtos que ele vende e que estão na necessidade.
// Produto vendido por mais de um fornecedor aparece em todos (é pra cotar).
// Produto que ninguém vende vai pra `semFornecedor`.
export function agruparNecessidade(
  itens: NecessidadeItem[],
  fornecedores: FornecedorComProdutos[],
): { porFornecedor: NecessidadePorFornecedor[]; semFornecedor: NecessidadeItem[] } {
  const porFornecedor: NecessidadePorFornecedor[] = []
  const cobertos = new Set<string>()
  for (const f of fornecedores) {
    const ids = idsDosProdutos(f)
    const meus = itens.filter((it) => ids.has(it.id))
    if (meus.length === 0) continue
    meus.forEach((it) => cobertos.add(it.id))
    porFornecedor.push({ fornecedor: f, itens: meus })
  }
  porFornecedor.sort((a, b) => a.fornecedor.nome.localeCompare(b.fornecedor.nome, 'pt-BR'))
  return { porFornecedor, semFornecedor: itens.filter((it) => !cobertos.has(it.id)) }
}

// "2 fardos", "1 caixa", "2,5 litros" — por extenso, pra quem lê no WhatsApp.
const rotuloQuantidade = (q: number, unidade: EstoqueUnidade) => {
  const nome = unidade.toLowerCase()
  return `${String(Number(q.toFixed(3))).replace('.', ',')} ${q === 1 ? nome : `${nome}s`}`
}

// Mensagem pedindo o preço dos produtos que estão faltando.
export function mensagemDeCotacao(fornecedor: Pick<FornecedorRow, 'nome' | 'responsavel'>, itens: NecessidadeItem[]): string {
  const saudacao = fornecedor.responsavel?.trim() ? `Olá, ${fornecedor.responsavel.trim()}! Tudo bem?` : 'Olá! Tudo bem?'
  const linhas = itens.map((it) => (it.quantidade && it.quantidade > 0 ? `• ${rotuloQuantidade(it.quantidade, it.unidade)} — ${it.title}` : `• ${it.title}`))
  return [saudacao, 'Estamos precisando dos itens abaixo. Pode nos passar o preço e o prazo de entrega?', '', ...linhas, '', 'Obrigado!'].join('\n')
}

// Link que abre o WhatsApp já com a mensagem (o envio é a pessoa quem confirma).
// Telefone sem DDD/inválido volta null.
export function linkWhatsapp(telefone: string | null | undefined, texto: string): string | null {
  const normalizado = telefone ? normalizarWhatsapp(telefone) : null
  if (!normalizado) return null
  const numero = normalizado.length <= 11 ? `55${normalizado}` : normalizado
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
}

export const FILTRO_SEM_FORNECEDOR = '__sem_fornecedor__'

// Filtro da Lista de Compras: 'Todos', um fornecedor, ou os produtos sem fornecedor.
export function itemPassaNoFiltroFornecedor(itemId: string, filtro: string, fornecedores: FornecedorComProdutos[]): boolean {
  if (filtro === 'Todos') return true
  if (filtro === FILTRO_SEM_FORNECEDOR) return !fornecedores.some((f) => idsDosProdutos(f).has(itemId))
  const f = fornecedores.find((x) => x.id === filtro)
  return !!f && idsDosProdutos(f).has(itemId)
}

// "Fornecedores: Alfa, Zeta" — o mesmo produto pode ter vários.
export function nomesDosFornecedores(itemId: string, fornecedores: FornecedorComProdutos[]): string {
  const nomes = fornecedores.filter((f) => idsDosProdutos(f).has(itemId)).map((f) => f.nome)
  return nomes.length > 0 ? `Fornecedores: ${nomes.join(', ')}` : ''
}
