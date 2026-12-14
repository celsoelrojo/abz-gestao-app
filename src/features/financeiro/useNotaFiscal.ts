import { useQuery } from '@tanstack/react-query'
import { blobParaBase64, reduzirImagem } from '../../lib/imagem'
import { supabase } from '../../lib/supabaseClient'
import { sanearNota, type NotaLida } from './notaHelpers'
import type { ItemNotaSalvo, NotaMapeamentoRow } from '../../types/database'

export const NOTA_MAPEAMENTOS_KEY = ['nota_mapeamentos']

// Nota fiscal tem letra miúda: mais resolução que a foto de requisição.
const LADO_MAX_NOTA = 2000

// PDF vai inteiro; acima disto a função recusa.
const PDF_MAX_BYTES = 10 * 1024 * 1024

export interface NotaLidaComFoto {
  nota: NotaLida
  foto: Blob
}

// A foto vai reduzida para a função `ler-nota` (que chama a IA no servidor, com
// a chave guardada lá). A resposta é sempre "saneada" antes de ir pra tela.
export async function lerNotaFiscal(file: File): Promise<NotaLidaComFoto> {
  const { dados, foto } = await lerArquivo(file)
  return { nota: sanearNota(dados), foto }
}

// Envia a foto/PDF para a IA; `modo` escolhe o que ela deve extrair.
export async function lerArquivo(file: File, modo?: 'despesa'): Promise<{ dados: unknown; foto: Blob }> {
  const pdf = ehPdf(file)
  if (pdf && file.size > PDF_MAX_BYTES) {
    throw new Error('O PDF tem mais de 10 MB. Envie um arquivo menor ou fotografe as páginas.')
  }
  const foto = pdf
    ? file
    : await reduzirImagem(file, LADO_MAX_NOTA, 0.85).catch(() => {
        throw new Error('Não consegui abrir esta imagem (formato não aceito, como HEIC, ou arquivo corrompido). Envie JPG, PNG ou PDF.')
      })
  const imagem_base64 = await blobParaBase64(foto)
  const { data, error } = await supabase.functions.invoke('ler-nota', {
    body: { imagem_base64, media_type: pdf ? 'application/pdf' : 'image/jpeg', modo },
  })
  if (error) {
    // FunctionsHttpError guarda a Response; a mensagem útil vem no corpo.
    const resposta = (error as { context?: Response }).context
    const corpo = resposta ? await resposta.json().catch(() => null) : null
    if (corpo?.error) throw new Error(corpo.error)
    if (!resposta?.status) {
      throw new Error('Não consegui falar com o servidor de leitura. Verifique a internet e tente de novo.')
    }
    throw new Error(`A leitura falhou no servidor (código ${resposta.status}). O arquivo pode ser grande demais ou demorou demais: tente uma foto ou um PDF menor.`)
  }
  return { dados: data?.nota, foto }
}

export function useNotaMapeamentos() {
  return useQuery({
    queryKey: NOTA_MAPEAMENTOS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from('nota_mapeamentos').select('*')
      if (error) throw error
      return data as NotaMapeamentoRow[]
    },
  })
}

export async function uploadNotaFoto(userId: string, foto: Blob): Promise<string> {
  const pdf = foto.type === 'application/pdf'
  const path = `${userId}/${Date.now()}.${pdf ? 'pdf' : 'jpg'}`
  const { error } = await supabase.storage
    .from('notas-fiscais')
    .upload(path, foto, { contentType: pdf ? 'application/pdf' : 'image/jpeg' })
  if (error) throw error
  return path
}

export function ehPdf(file: { type: string; name?: string }): boolean {
  return file.type === 'application/pdf' || !!file.name?.toLowerCase().endsWith('.pdf')
}

export async function criarProdutosOutros(itens: Record<string, unknown>[]): Promise<void> {
  const { error } = await supabase.rpc('criar_produtos_outros', { p_itens: itens })
  if (error) throw error
}

export async function vincularProdutoOutros(outrosId: string, destinoId: string, quantidade: number, fator: number): Promise<void> {
  const { error } = await supabase.rpc('vincular_produto_outros', {
    p_outros_id: outrosId,
    p_destino_id: destinoId,
    p_quantidade: quantidade,
    p_fator: fator,
  })
  if (error) throw error
}

export async function removerNotaFoto(path: string): Promise<void> {
  await supabase.storage.from('notas-fiscais').remove([path]).catch(() => undefined)
}

export function useNotaFotoUrl(path: string | null) {
  return useQuery({
    queryKey: ['nota-foto', path],
    enabled: !!path,
    staleTime: 4 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('notas-fiscais').createSignedUrl(path as string, 300)
      if (error) throw error
      return data.signedUrl
    },
  })
}

export interface LancamentoNota {
  descricao: string
  fornecedor: string
  fornecedorCnpj: string
  categoria: string
  valor: number
  vencimento: string
  // Data da compra (emissão da nota): é a competência do CMV.
  dataCompra: string
  observacoes: string
  numeroNota: string
  chaveAcesso: string
  fotoPath: string | null
  itensNota: ItemNotaSalvo[]
  pagoEm: string | null
  formaPagamento: string | null
}

export interface LancamentoItem {
  // null = sem vínculo: o banco cria o produto em "Outros" com novoTitulo/novaUnidade.
  estoqueItemId: string | null
  novoTitulo?: string
  novaUnidade?: string
  indice: number
  quantidade: number
  darEntrada: boolean
  descricaoNorm: string
  // R$ da linha na nota: com a quantidade lançada no estoque dá o custo unitário.
  valorTotal: number
  // Unidades do estoque por 1 da nota: lembrado pro vínculo da próxima vez.
  fator: number
}

// Tudo numa transação no banco (função registrar_nota_compra, migrations 0049 e
// 0050): conta a pagar + entrada de estoque + custo do produto + aprendizado. Se algo falhar, nada fica
// pela metade.
export async function lancarNota(l: LancamentoNota, itens: LancamentoItem[], fornecedorChave: string): Promise<string> {
  const { data, error } = await supabase.rpc('registrar_nota_compra', {
    p_conta: {
      descricao: l.descricao.trim(),
      fornecedor: l.fornecedor.trim(),
      fornecedor_cnpj: l.fornecedorCnpj,
      categoria: l.categoria,
      valor: l.valor,
      vencimento: l.vencimento,
      data_compra: l.dataCompra,
      observacoes: l.observacoes.trim(),
      numero_nota: l.numeroNota.trim(),
      chave_acesso: l.chaveAcesso,
      nota_foto_path: l.fotoPath ?? '',
      itens_nota: l.itensNota,
      pago_em: l.pagoEm ?? '',
      valor_pago: l.pagoEm ? l.valor : '',
      forma_pagamento: l.formaPagamento ?? '',
    },
    p_itens: itens.map((i) => ({
      estoque_item_id: i.estoqueItemId,
      quantidade: i.quantidade,
      dar_entrada: i.darEntrada,
      descricao_norm: i.descricaoNorm,
      valor_total: i.valorTotal,
      fator: i.fator,
      novo_titulo: i.novoTitulo ?? '',
      nova_unidade: i.novaUnidade ?? '',
      indice: i.indice,
    })),
    p_fornecedor_chave: fornecedorChave,
  })
  if (error) {
    if (error.code === '23505') throw new Error('Esta nota já foi lançada (a chave de acesso já existe no sistema).')
    throw error
  }
  return data as string
}
