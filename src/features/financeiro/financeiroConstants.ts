// Duas famílias de contas, cada uma com sua tela. COMPRAS são produtos que vêm
// de fornecedor; só as "Mercadoria" entram no CMV. DESPESAS são os demais
// pagamentos, agrupados para leitura.
export const CATEGORIA_LIMPEZA = 'Limpeza e descartáveis'

export const CATEGORIAS_COMPRA = [
  'Mercadoria – Bebidas',
  'Mercadoria – Alimentos',
  'Mercadoria – Outros insumos',
  CATEGORIA_LIMPEZA,
]

export const GRUPOS_DESPESA: { titulo: string; categorias: string[] }[] = [
  { titulo: 'Pessoal', categorias: ['Folha e pessoal'] },
  { titulo: 'Impostos', categorias: ['Impostos e taxas'] },
  { titulo: 'Contas fixas', categorias: ['Aluguel', 'Energia', 'Água', 'Internet e telefone', 'Gás'] },
  { titulo: 'Outras despesas', categorias: ['Manutenção', 'Marketing', 'Equipamentos', 'Outros'] },
]

export const CATEGORIAS_DESPESA = GRUPOS_DESPESA.flatMap((g) => g.categorias)

export const CONTA_CATEGORIAS = [...CATEGORIAS_COMPRA, ...CATEGORIAS_DESPESA]

export type TipoConta = 'compras' | 'despesas'

export const FORMAS_PAGAMENTO = ['Pix', 'Boleto', 'Transferência', 'Dinheiro', 'Cartão', 'Débito automático', 'Outro']
