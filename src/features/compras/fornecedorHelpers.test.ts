import { describe, expect, it } from 'vitest'
import {
  FILTRO_SEM_FORNECEDOR,
  agruparNecessidade,
  itemPassaNoFiltroFornecedor,
  linkWhatsapp,
  mensagemDeCotacao,
  nomesDosFornecedores,
  type FornecedorComProdutos,
  type NecessidadeItem,
} from './fornecedorHelpers'

const forn = (id: string, nome: string, produtos: string[], extra: Partial<FornecedorComProdutos> = {}): FornecedorComProdutos => ({
  id,
  nome,
  telefone: null,
  responsavel: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
  fornecedor_produtos: produtos.map((estoque_item_id) => ({ estoque_item_id })),
  ...extra,
})
const item = (id: string, title: string, quantidade: number | null = 2): NecessidadeItem => ({ id, title, unidade: 'Fardo', quantidade })

describe('agruparNecessidade', () => {
  it('manda a cada fornecedor só o que ele vende, repete o produto de dois e separa o sem fornecedor', () => {
    const itens = [item('a', 'Coca'), item('b', 'Gin'), item('c', 'Sal')]
    const r = agruparNecessidade(itens, [forn('f2', 'Zeta', ['a', 'b']), forn('f1', 'Alfa', ['a']), forn('f3', 'Vazio', ['x'])])
    expect(r.porFornecedor.map((p) => [p.fornecedor.nome, p.itens.map((i) => i.id)])).toEqual([
      ['Alfa', ['a']],
      ['Zeta', ['a', 'b']],
    ])
    expect(r.semFornecedor.map((i) => i.id)).toEqual(['c'])
  })
})

describe('mensagemDeCotacao', () => {
  it('cumprimenta o responsável e lista quantidade e produto', () => {
    const m = mensagemDeCotacao({ nome: 'Alfa', responsavel: 'João' }, [item('a', 'Coca', 2.5), item('b', 'Gin', null)])
    expect(m).toContain('Olá, João! Tudo bem?')
    expect(m).toContain('• 2,5 fardos — Coca')
    expect(m).toContain('• Gin')
  })
  it('sem responsável, saudação simples', () => {
    expect(mensagemDeCotacao({ nome: 'Alfa', responsavel: ' ' }, [item('a', 'Coca')])).toContain('Olá! Tudo bem?')
  })
})

describe('linkWhatsapp', () => {
  it('monta o link com 55 e o texto codificado', () => {
    expect(linkWhatsapp('(79) 98149-5581', 'Olá & oi')).toBe('https://wa.me/5579981495581?text=Ol%C3%A1%20%26%20oi')
    expect(linkWhatsapp('+55 79 98149-5581', 'x')).toBe('https://wa.me/5579981495581?text=x')
  })
  it('telefone ausente ou inválido não gera link', () => {
    expect(linkWhatsapp(null, 'x')).toBeNull()
    expect(linkWhatsapp('1234', 'x')).toBeNull()
  })
})

describe('itemPassaNoFiltroFornecedor', () => {
  const lista = [forn('f1', 'Alfa', ['a'])]
  it('filtra por fornecedor e por "sem fornecedor"', () => {
    expect(itemPassaNoFiltroFornecedor('a', 'Todos', lista)).toBe(true)
    expect(itemPassaNoFiltroFornecedor('a', 'f1', lista)).toBe(true)
    expect(itemPassaNoFiltroFornecedor('b', 'f1', lista)).toBe(false)
    expect(itemPassaNoFiltroFornecedor('b', FILTRO_SEM_FORNECEDOR, lista)).toBe(true)
    expect(itemPassaNoFiltroFornecedor('a', FILTRO_SEM_FORNECEDOR, lista)).toBe(false)
  })
})

describe('nomesDosFornecedores', () => {
  it('lista todos os fornecedores do mesmo produto', () => {
    const lista = [forn('f1', 'Alfa', ['a']), forn('f2', 'Zeta', ['a', 'b'])]
    expect(nomesDosFornecedores('a', lista)).toBe('Fornecedores: Alfa, Zeta')
    expect(nomesDosFornecedores('b', lista)).toBe('Fornecedores: Zeta')
    expect(nomesDosFornecedores('c', lista)).toBe('')
  })
})
