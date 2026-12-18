import { useEffect, useMemo, useState } from 'react'
import { useAuthStore } from '../../store/authStore'
import { confirmar } from '../../store/confirmStore'
import { diaOperacional, isoDate } from '../../lib/date'
import { useEstoqueItens, ESTOQUE_ITENS_KEY, ESTOQUE_MOVIMENTOS_KEY } from '../estoque/useEstoque'
import { useQueryClient } from '@tanstack/react-query'
import { CATEGORIAS_COMPRA, FORMAS_PAGAMENTO } from './financeiroConstants'
import { lerXmlNfe } from './nfeXml'
import { formatBRL, parseValorBR } from './contaHelpers'
import {
  candidatosProduto,
  chaveFornecedor,
  descricaoDoDocumento,
  divergenciaTotal,
  fatorDeConversao,
  fatorPorUnidades,
  normalizarTexto,
  notaFormError,
  quantidadeNoEstoque,
  somaItens,
  sugerirProduto,
  TIPOS_DOCUMENTO,
  unidadeDaNota,
  unidadeDoProdutoNovo,
  type NotaLida,
  type SugestaoProduto,
  type TipoDocumento,
} from './notaHelpers'
import { explicarErro } from './explicarErro'
import {
  ehPdf,
  NOTA_MAPEAMENTOS_KEY,
  lancarNota,
  lerNotaFiscal,
  removerNotaFoto,
  uploadNotaFoto,
  useNotaMapeamentos,
} from './useNotaFiscal'
import { formatCusto, formatQuantidade } from './cmvHelpers'
import { saldoLegivel } from '../estoque/estoqueHelpers'
import { ProdutoNotaPicker } from './ProdutoNotaPicker'
import { NovoProdutoNotaModal } from './NovoProdutoNotaModal'
import type { ContaPagarRow, EstoqueItemRow } from '../../types/database'

interface LinhaItem {
  descricao: string
  quantidade: number
  unidade: string
  valor_unitario: number
  valor_total: number
  produtoId: string | null
  origem: SugestaoProduto['origem'] | null
  // Unidades do estoque por 1 da nota (1 CX = 12 UN → 12); vem do vínculo aprendido.
  fator: number
  darEntrada: boolean
  qtdEntrada: string
  // Item digitado à mão: descrição, quantidade e preço editáveis.
  editavel?: boolean
  qTxt?: string
  uTxt?: string
}

const paraNumero = (texto: string) => Number(texto.replace(',', '.')) || 0
const paraTexto = (n: number) => String(Number(n.toFixed(3))).replace('.', ',')

const CATEGORIA_POR_SETOR: Record<string, string> = {
  Bar: 'Mercadoria – Bebidas',
  Cozinha: 'Mercadoria – Alimentos',
  'Material de Limpeza': 'Limpeza e descartáveis',
}

function formaPagamentoConhecida(texto: string): string {
  const t = normalizarTexto(texto)
  if (t.includes('pix')) return 'Pix'
  if (t.includes('cart') || t.includes('credito') || t.includes('debito')) return 'Cartão'
  if (t.includes('dinheiro') || t.includes('especie')) return 'Dinheiro'
  if (t.includes('boleto')) return 'Boleto'
  return ''
}

function linhaManual(): LinhaItem {
  return {
    descricao: '',
    quantidade: 0,
    unidade: 'UN',
    valor_unitario: 0,
    valor_total: 0,
    produtoId: null,
    origem: null,
    fator: 1,
    darEntrada: false,
    qtdEntrada: '',
    editavel: true,
    qTxt: '',
    uTxt: '',
  }
}

function notaVazia(hoje: string): NotaLida {
  return {
    legivel: true,
    tipo_documento: 'pedido',
    fornecedor: '',
    cnpj: '',
    numero_nota: '',
    chave_acesso: '',
    data_emissao: hoje,
    vencimento: '',
    valor_total: 0,
    forma_pagamento: '',
    itens: [],
    observacoes: '',
  }
}

export function LerNotaModal({
  contas,
  comecarManual = false,
  onClose,
  onSaved,
}: {
  contas: ContaPagarRow[]
  // Abre direto na compra digitada à mão, sem pedir arquivo.
  comecarManual?: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const profile = useAuthStore((s) => s.profile)
  const queryClient = useQueryClient()
  const { data: estoque } = useEstoqueItens()
  const { data: mapeamentos } = useNotaMapeamentos()

  const [etapa, setEtapa] = useState<'foto' | 'lendo' | 'revisar'>(comecarManual ? 'revisar' : 'foto')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [foto, setFoto] = useState<Blob | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  // Dados da nota, editáveis na conferência.
  const [leitura, setLeitura] = useState<NotaLida | null>(comecarManual ? notaVazia(isoDate(diaOperacional())) : null)
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>(comecarManual ? 'pedido' : 'nota_fiscal')
  const [descricao, setDescricao] = useState('')
  const [fornecedor, setFornecedor] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [numeroNota, setNumeroNota] = useState('')
  const [chave, setChave] = useState('')
  const [vencimento, setVencimento] = useState(comecarManual ? isoDate(diaOperacional()) : '')
  const [valorTexto, setValorTexto] = useState('')
  const [categoria, setCategoria] = useState('Mercadoria – Outros insumos')
  const [jaPaga, setJaPaga] = useState(false)
  const [pagoEm, setPagoEm] = useState(comecarManual ? isoDate(diaOperacional()) : '')
  const [forma, setForma] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [linhas, setLinhas] = useState<LinhaItem[]>(comecarManual ? [linhaManual()] : [])
  // Compra lançada à mão (sem arquivo): o total acompanha a soma dos itens até ser editado.
  const [manual, setManual] = useState(comecarManual)
  const [totalEditado, setTotalEditado] = useState(false)

  const previaUrl = useMemo(() => (arquivo ? URL.createObjectURL(arquivo) : null), [arquivo])
  useEffect(
    () => () => {
      if (previaUrl) URL.revokeObjectURL(previaUrl)
    },
    [previaUrl],
  )

  const [escolhendo, setEscolhendo] = useState<number | null>(null)
  const [cadastrando, setCadastrando] = useState<number | null>(null)

  const produtos = useMemo(() => (estoque ?? []).map((i) => ({ id: i.id, title: i.title, marca: i.marca })), [estoque])
  const porId = useMemo(() => new Map((estoque ?? []).map((i) => [i.id, i] as const)), [estoque])

  // Foto: a função ler-nota (IA) devolve os dados; vai pra conferência.
  async function ler() {
    if (!arquivo) return
    setErro(null)
    setEtapa('lendo')
    try {
      const { nota, foto: fotoReduzida } = await lerNotaFiscal(arquivo)
      carregarNota(nota, fotoReduzida)
    } catch (err) {
      setErro(explicarErro(err, 'Não consegui ler a nota'))
      setEtapa('foto')
    }
  }

  // XML da NF-e: leitura exata no próprio navegador, sem IA e sem foto.
  async function importarXml(file: File) {
    setErro(null)
    try {
      carregarNota(lerXmlNfe(await file.text()), null)
    } catch (err) {
      setErro(explicarErro(err, 'Não consegui ler o XML'))
    }
  }

  function carregarNota(nota: NotaLida, fotoReduzida: Blob | null) {
    if (!nota.legivel) {
      setErro(nota.observacoes || 'Não consegui ler uma nota, orçamento ou recibo nesta foto. Tente de novo, com o papel reto e bem iluminado.')
      setEtapa('foto')
      return
    }
    const hoje = isoDate(new Date())
    const emissao = nota.data_emissao || hoje
    const fornecedorChave = chaveFornecedor(nota.cnpj, nota.fornecedor)

    const novasLinhas: LinhaItem[] = nota.itens.map((i) => {
      const sug = sugerirProduto(i.descricao, fornecedorChave, produtos, mapeamentos ?? [])
      const prod = sug ? (estoque ?? []).find((e) => e.id === sug.estoqueItemId) : undefined
      // Conversão: a que já foi aprendida; senão, a deduzida das unidades; senão, 1.
      const porUnidade = prod ? fatorPorUnidades(i.unidade, prod) : null
      const fator = (sug?.mesmoFornecedor ? sug.fator : sug?.origem === 'aprendido' ? (porUnidade ?? sug.fator) : porUnidade) ?? 1
      return {
        ...i,
        produtoId: prod?.id ?? null,
        origem: sug?.origem ?? null,
        fator,
        // Já vem tudo preenchido (produto, entrada e quantidade convertida); o
        // que é só "parecido" fica marcado "Sugerido, confira" na conferência.
        darEntrada: !!prod,
        qtdEntrada: prod && i.quantidade ? paraTexto(quantidadeNoEstoque(i.quantidade, fator)) : '',
      }
    })

    const primeiro = novasLinhas.map((l) => (l.produtoId ? porId.get(l.produtoId) : undefined)).find(Boolean)
    setLeitura(nota)
    setFoto(fotoReduzida)
    setTipoDocumento(nota.tipo_documento)
    setDescricao(descricaoDoDocumento(nota.tipo_documento, nota.numero_nota, nota.fornecedor))
    setFornecedor(nota.fornecedor)
    setCnpj(nota.cnpj)
    setNumeroNota(nota.numero_nota)
    setChave(nota.chave_acesso)
    setVencimento(nota.vencimento || emissao)
    // Orçamento ou nota de balcão às vezes não traz o total escrito: vale a soma dos itens.
    const total = nota.valor_total || somaItens(nota.itens)
    setValorTexto(total ? total.toFixed(2).replace('.', ',') : '')
    setCategoria(primeiro ? (CATEGORIA_POR_SETOR[primeiro.categoria] ?? 'Mercadoria – Outros insumos') : 'Mercadoria – Outros insumos')
    const formaConhecida = formaPagamentoConhecida(nota.forma_pagamento)
    // Cupom pago no balcão já está pago; nota a prazo (duplicata no XML ou boleto) fica a pagar.
    setJaPaga(!!nota.forma_pagamento && !nota.vencimento && formaConhecida !== 'Boleto')
    setPagoEm(emissao)
    setForma(formaConhecida)
    setObservacoes(nota.observacoes)
    setLinhas(novasLinhas)
    setEtapa('revisar')
  }

  // Edita quantidade/preço de um item digitado e refaz o total da linha e a entrada.
  function editarItem(i: number, parcial: Partial<LinhaItem>) {
    setLinhas((ls) =>
      ls.map((l, idx) => {
        if (idx !== i) return l
        const novo = { ...l, ...parcial }
        const quantidade = paraNumero(novo.qTxt ?? '')
        const unitario = parseValorBR(novo.uTxt ?? '') ?? 0
        const prod = novo.produtoId ? porId.get(novo.produtoId) : undefined
        return {
          ...novo,
          quantidade,
          valor_unitario: unitario,
          valor_total: Math.round(quantidade * unitario * 100) / 100,
          qtdEntrada: prod && novo.darEntrada ? (quantidade ? paraTexto(quantidadeNoEstoque(quantidade, novo.fator)) : '') : novo.qtdEntrada,
        }
      }),
    )
  }

  function atualizarLinha(i: number, parcial: Partial<LinhaItem>) {
    setLinhas((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...parcial } : l)))
  }

  function escolherProduto(i: number, prod: EstoqueItemRow | null) {
    setEscolhendo(null)
    const l = linhas[i]
    if (!prod) {
      // Sem vínculo: nada entra no estoque.
      atualizarLinha(i, { produtoId: null, origem: null, fator: 1, darEntrada: false })
      return
    }
    if (prod.id === l.produtoId) return
    // Se este fornecedor já teve esta descrição ligada a este produto, a conversão vem de lá.
    const aprendido = (mapeamentos ?? []).find(
      (m) =>
        m.fornecedor_chave === chaveFornecedor(cnpj, fornecedor) &&
        m.descricao_norm === normalizarTexto(l.descricao) &&
        m.estoque_item_id === prod.id,
    )
    const fator = (aprendido && aprendido.fator > 0 ? aprendido.fator : fatorPorUnidades(l.unidade, prod)) ?? 1
    atualizarLinha(i, {
      produtoId: prod.id,
      // Escolha manual vale como conferida.
      origem: 'aprendido',
      fator,
      darEntrada: true,
      qtdEntrada: l.quantidade ? paraTexto(quantidadeNoEstoque(l.quantidade, fator)) : '',
    })
  }

  // Compra à mão: o total é a soma dos itens enquanto a pessoa não digitar outro.
  const somaManual = somaItens(linhas.map((l) => ({ valor_total: l.valor_total })))
  const totalAutomatico = manual && !totalEditado
  const totalTexto = totalAutomatico ? (somaManual ? somaManual.toFixed(2).replace('.', ',') : '') : valorTexto
  const valor = parseValorBR(totalTexto)
  const itensLidos = linhas.map((l) => ({ valor_total: l.valor_total }))
  const diferenca = valor != null ? divergenciaTotal(valor, itensLidos) : 0
  const duplicadaPorChave = chave ? contas.find((c) => c.chave_acesso === chave) : undefined
  const duplicadaPorNumero =
    !duplicadaPorChave && cnpj && numeroNota
      ? contas.find((c) => c.fornecedor_cnpj === cnpj && c.numero_nota === numeroNota)
      : undefined

  // Sem número e sem CNPJ (comum em nota sem valor fiscal): compara fornecedor, valor e data.
  const parecida =
    !duplicadaPorChave && !duplicadaPorNumero && fornecedor.trim() && valor != null
      ? contas.find(
          (c) =>
            normalizarTexto(c.fornecedor ?? '') === normalizarTexto(fornecedor) &&
            c.valor === valor &&
            c.data_compra === leitura?.data_emissao,
        )
      : undefined

  function mudarTipo(tipo: TipoDocumento) {
    // Só troca a descrição se a pessoa não tiver editado a sugerida.
    if (descricao === descricaoDoDocumento(tipoDocumento, numeroNota, fornecedor)) {
      setDescricao(descricaoDoDocumento(tipo, numeroNota, fornecedor))
    }
    setTipoDocumento(tipo)
  }

  async function salvar() {
    if (!profile) return
    const msg = notaFormError({
      descricao,
      valor,
      vencimento,
      pagaEm: jaPaga ? pagoEm : null,
      pagaSemData: jaPaga && !pagoEm,
    })
    if (msg || valor == null) return setErro(msg)
    if (duplicadaPorChave) return setErro('Esta nota já foi lançada (mesma chave de acesso).')
    if (linhas.some((l) => l.editavel && !l.descricao.trim())) return setErro('Dê um nome a cada item ou remova a linha vazia.')
    if (linhas.some((l) => l.editavel && !(l.quantidade > 0))) return setErro('Informe a quantidade de cada item.')
    if (duplicadaPorNumero && !(await confirmar(`Já existe uma conta com a nota nº ${numeroNota} deste fornecedor. Lançar mesmo assim?`))) return
    if (parecida && !(await confirmar(`Já existe uma conta deste fornecedor com o mesmo valor e a mesma data ("${parecida.descricao}"). Lançar mesmo assim?`))) return

    const resolvidas = linhas.map((l) => ({ l, prod: l.produtoId ? porId.get(l.produtoId) : undefined }))
    const comEntrada = resolvidas.filter(({ l, prod }) => prod && l.darEntrada)
    for (const { l } of comEntrada) {
      if (!(paraNumero(l.qtdEntrada) > 0)) return setErro(`Informe a quantidade de entrada de "${l.descricao}".`)
    }
    const quebrada = comEntrada.find(({ l, prod }) => prod!.unidade === 'Unidade' && !Number.isInteger(paraNumero(l.qtdEntrada)))
    if (quebrada) {
      return setErro(`"${quebrada.prod!.title}" é contado em unidades: a quantidade de entrada de "${quebrada.l.descricao}" precisa ser um número inteiro.`)
    }
    const semVinculo = resolvidas.filter(({ prod }) => !prod).length
    const sugeridos = comEntrada.filter(({ l }) => l.origem === 'sugerido').length
    const resumoEstoque = comEntrada.length
      ? `\nDar entrada no estoque de ${comEntrada.length} ${comEntrada.length === 1 ? 'produto' : 'produtos'}.` +
        (sugeridos ? `\n${sugeridos} ${sugeridos === 1 ? 'vínculo foi só sugerido' : 'vínculos foram só sugeridos'} pelo nome: confirme que estão certos.` : '')
      : '\nNenhuma entrada de estoque será feita.'
    const resumoOutros = semVinculo
      ? `\n${semVinculo} ${semVinculo === 1 ? 'item sem vínculo vira produto' : 'itens sem vínculo viram produtos'} em "Outros" no estoque, para vincular depois.`
      : ''
    if (!(await confirmar(`Lançar ${manual ? 'a compra' : 'a nota'} de ${formatBRL(valor)}${jaPaga ? ' (já paga)' : ''}?${resumoEstoque}${resumoOutros}`))) return

    setErro(null)
    setSalvando(true)
    let fotoPath: string | null = null
    try {
      if (foto) fotoPath = await uploadNotaFoto(profile.id, foto)
      await lancarNota(
        {
          descricao,
          fornecedor,
          fornecedorCnpj: cnpj,
          categoria,
          valor,
          vencimento,
          // Sem data de emissão legível, vale o dia em que a nota está sendo lançada.
          dataCompra: leitura?.data_emissao || isoDate(diaOperacional()),
          observacoes,
          numeroNota,
          chaveAcesso: chave,
          fotoPath,
          itensNota: resolvidas.map(({ l, prod }) => ({
            descricao: l.descricao,
            quantidade: l.quantidade,
            unidade: l.unidade,
            valor_unitario: l.valor_unitario,
            valor_total: l.valor_total,
            estoque_item_id: prod?.id ?? null,
          })),
          pagoEm: jaPaga ? pagoEm : null,
          formaPagamento: jaPaga ? forma || null : null,
        },
        resolvidas.map(({ l, prod }, indice) => ({
          indice,
          estoqueItemId: prod?.id ?? null,
          // Sem vínculo: vira produto em "Outros", com a quantidade da nota.
          novoTitulo: prod ? undefined : l.descricao,
          novaUnidade: prod ? undefined : unidadeDoProdutoNovo(l.unidade, l.quantidade),
          quantidade: prod ? paraNumero(l.qtdEntrada) : l.quantidade,
          darEntrada: prod ? l.darEntrada : l.quantidade > 0,
          descricaoNorm: normalizarTexto(l.descricao),
          valorTotal: l.valor_total,
          // O que a pessoa conferiu vira a conversão lembrada pra próxima nota.
          fator: prod ? (l.darEntrada && fatorDeConversao(l.quantidade, paraNumero(l.qtdEntrada))) || l.fator : 1,
        })),
        chaveFornecedor(cnpj, fornecedor),
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ESTOQUE_ITENS_KEY }),
        queryClient.invalidateQueries({ queryKey: ESTOQUE_MOVIMENTOS_KEY }),
        queryClient.invalidateQueries({ queryKey: NOTA_MAPEAMENTOS_KEY }),
      ])
      await onSaved()
    } catch (err) {
      // A conta não foi criada: a foto enviada não deve ficar solta no bucket.
      if (fotoPath) await removerNotaFoto(fotoPath)
      setErro(explicarErro(err, 'A nota não foi lançada (nada foi salvo)'))
    } finally {
      setSalvando(false)
    }
  }

  const linhaEscolhendo = escolhendo != null ? linhas[escolhendo] : undefined

  return (
    <>
    <div className="modal-overlay">
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>{manual ? 'Nova compra manual' : 'Ler nota'}</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        {etapa !== 'revisar' && (
          <div className="modal-body">
            <p className="page-subtitle" style={{ marginBottom: 12 }}>
              Envie um PDF ou tire uma foto da nota fiscal, cupom, orçamento, pedido ou recibo (reta, bem iluminada, com todos os itens) ou
              escolha uma imagem da galeria. Vale também documento sem valor fiscal. Você confere tudo antes de salvar.
            </p>
            <div className="field">
              <input
                type="file"
                accept="image/*,application/pdf,.pdf"
                disabled={etapa === 'lendo'}
                onChange={(e) => {
                  setArquivo(e.target.files?.[0] ?? null)
                  setErro(null)
                }}
              />
            </div>
            <div className="field">
              <label>Ou importe o XML da NF-e (o arquivo que o fornecedor envia por e-mail)</label>
              <input
                type="file"
                accept=".xml,text/xml,application/xml"
                disabled={etapa === 'lendo'}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void importarXml(f)
                  e.target.value = ''
                }}
              />
              <span className="field-hint">Leitura exata, sem IA e sem custo; traz todos os itens e valores.</span>
            </div>
            {arquivo && ehPdf(arquivo) && <p className="field-hint">PDF selecionado: {arquivo.name}</p>}
            {previaUrl && arquivo && !ehPdf(arquivo) && (
              <img
                src={previaUrl}
                alt="Prévia da nota"
                style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 8, display: 'block', margin: '8px auto' }}
              />
            )}
            {etapa === 'lendo' && <p className="field-hint">Lendo a nota… isso leva alguns segundos.</p>}
            {erro && <p className="login-error">{erro}</p>}
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="button" className="btn btn-primary" onClick={ler} disabled={!arquivo || etapa === 'lendo'}>
                {etapa === 'lendo' ? 'Lendo...' : 'Ler nota'}
              </button>
            </div>
          </div>
        )}

        {etapa === 'revisar' && leitura && (
          <div className="modal-body">
            <p className="page-subtitle" style={{ marginBottom: 12 }}>
              {manual
                ? 'Preencha os dados da compra e adicione os itens. Nada foi salvo ainda.'
                : 'Confira o que foi lido — a leitura pode errar vírgulas, quantidades e valores. Nada foi salvo ainda.'}
            </p>
            {leitura.observacoes && <p className="field-hint">Aviso da leitura: {leitura.observacoes}</p>}
            {duplicadaPorChave && <p className="login-error">Esta nota já foi lançada (mesma chave de acesso).</p>}
            {duplicadaPorNumero && (
              <p className="login-error">Já existe uma conta com a nota nº {numeroNota} deste fornecedor.</p>
            )}

            <h4 className="section-label">Conta a pagar</h4>
            <div className="field">
              <label>Tipo de documento</label>
              <select value={tipoDocumento} onChange={(e) => mudarTipo(e.target.value as TipoDocumento)}>
                {Object.entries(TIPOS_DOCUMENTO).map(([valorTipo, rotulo]) => (
                  <option key={valorTipo} value={valorTipo}>
                    {rotulo}
                  </option>
                ))}
              </select>
              {tipoDocumento === 'orcamento' && (
                <span className="field-hint">Orçamento não confirma a compra: confira se os itens chegaram e se os preços são os cobrados.</span>
              )}
            </div>
            <div className="field">
              <label>Descrição *</label>
              <input value={descricao} onChange={(e) => setDescricao(e.target.value)} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Fornecedor</label>
                <input value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} />
              </div>
              <div className="field">
                <label>Nº do documento</label>
                <input value={numeroNota} onChange={(e) => setNumeroNota(e.target.value)} />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Valor total (R$) *</label>
                <input
                  inputMode="decimal"
                  value={totalTexto}
                  onChange={(e) => {
                    setTotalEditado(true)
                    setValorTexto(e.target.value)
                  }}
                />
                {valor != null && valor > 0 && <span className="field-hint">{formatBRL(valor)}</span>}
              </div>
              <div className="field">
                <label>Vencimento *</label>
                <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
              </div>
              <div className="field">
                <label>Categoria</label>
                <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                  {CATEGORIAS_COMPRA.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {manual && (
              <div className="field">
                <label>Data da compra</label>
                <input
                  type="date"
                  value={leitura.data_emissao}
                  onChange={(e) => setLeitura({ ...leitura, data_emissao: e.target.value })}
                  style={{ maxWidth: 200 }}
                />
              </div>
            )}
            <div className="field">
              <label>Esta nota já foi paga?</label>
              <div className="sector-filter">
                <button type="button" className={`sector-filter-btn ${!jaPaga ? 'active' : ''}`} onClick={() => setJaPaga(false)}>
                  Ainda não (a pagar)
                </button>
                <button type="button" className={`sector-filter-btn ${jaPaga ? 'active' : ''}`} onClick={() => setJaPaga(true)}>
                  Já paga
                </button>
              </div>
            </div>
            {jaPaga && (
              <div className="field-row">
                <div className="field">
                  <label>Data do pagamento *</label>
                  <input type="date" value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
                </div>
                <div className="field">
                  <label>Forma de pagamento</label>
                  <select value={forma} onChange={(e) => setForma(e.target.value)}>
                    <option value="">Selecione...</option>
                    {FORMAS_PAGAMENTO.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <h4 className="section-label">
              Itens {manual ? 'da compra' : 'da nota'} ({linhas.length}
              {linhas.length > 0 && ` · ${linhas.filter((l) => l.produtoId).length} vinculados ao estoque`})
            </h4>
            {linhas.length > 0 && (
              <p className="field-hint">
                Soma dos itens: {formatBRL(somaItens(itensLidos))}
                {Math.abs(diferenca) > 0.05 && valor != null && (
                  <strong style={{ color: 'var(--gold-bright)' }}>
                    {' '}
                    · diferente do total em {formatBRL(Math.abs(diferenca))} (frete, desconto ou erro de leitura — confira)
                  </strong>
                )}
              </p>
            )}
            <div className="manage-list">
              {linhas.map((l, i) => {
                const prod = l.produtoId ? porId.get(l.produtoId) : undefined
                const qtdEstoque = paraNumero(l.qtdEntrada)
                // Enquanto não há vínculo conferido, oferece os nomes do estoque que aparecem na descrição.
                const sugestoes = l.origem === 'aprendido' ? [] : candidatosProduto(l.descricao, estoque ?? []).filter((p) => p.id !== l.produtoId)
                const unidadeDiferente = !!prod && !!l.unidade && unidadeDaNota(l.unidade) !== prod.unidade
                const mudouUnidade = prod && l.darEntrada && qtdEstoque > 0 && l.quantidade > 0 && qtdEstoque !== l.quantidade
                return (
                  <div className="manage-row" key={i} style={{ display: 'block' }}>
                    {l.editavel ? (
                      <>
                        <div className="field">
                          <label>Item *</label>
                          <input
                            value={l.descricao}
                            onChange={(e) => atualizarLinha(i, { descricao: e.target.value })}
                            placeholder="Ex.: Cerveja Heineken 600 ml"
                          />
                        </div>
                        <div className="field-row">
                          <div className="field">
                            <label>Quantidade *</label>
                            <input inputMode="decimal" value={l.qTxt ?? ''} onChange={(e) => editarItem(i, { qTxt: e.target.value })} />
                          </div>
                          <div className="field">
                            <label>Unidade</label>
                            <input value={l.unidade} onChange={(e) => atualizarLinha(i, { unidade: e.target.value })} placeholder="UN, CX, KG, L" />
                          </div>
                          <div className="field">
                            <label>Preço unitário (R$)</label>
                            <input inputMode="decimal" value={l.uTxt ?? ''} onChange={(e) => editarItem(i, { uTxt: e.target.value })} />
                          </div>
                        </div>
                        <span className="field-hint">Total do item: {formatBRL(l.valor_total)}</span>
                      </>
                    ) : (
                      <>
                        <strong>{l.descricao}</strong>
                        <span className="field-hint">
                          Na nota: {formatQuantidade(l.quantidade)} {l.unidade} × {formatBRL(l.valor_unitario)} = {formatBRL(l.valor_total)}
                        </span>
                      </>
                    )}

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                      {prod ? (
                        <>
                          <span>
                            <strong>{prod.title}</strong>
                            {prod.marca ? ` · ${prod.marca}` : ''}
                            <span className="field-hint" style={{ display: 'inline', marginLeft: 6 }}>
                              saldo {saldoLegivel(prod)}
                            </span>
                          </span>
                          {l.origem === 'sugerido' && <span className="badge-status badge-status-pendente">Sugerido, confira</span>}
                          {l.origem === 'aprendido' && <span className="badge-status badge-status-ativa">Vinculado</span>}
                        </>
                      ) : (
                        <span className="badge-status badge-status-bloqueada">Sem vínculo (vira produto em Outros)</span>
                      )}
                      <button type="button" className="btn btn-ghost" onClick={() => setEscolhendo(i)}>
                        {prod ? 'Trocar produto' : 'Vincular produto'}
                      </button>
                      {(!prod || l.origem === 'sugerido') && (
                        <button type="button" className="btn btn-ghost" onClick={() => setCadastrando(i)}>
                          + Adicionar produto no estoque
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setLinhas((ls) => ls.filter((_, idx) => idx !== i))}
                      >
                        Remover item
                      </button>
                    </div>

                    {sugestoes.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                        <span className="field-hint">Parece ser:</span>
                        {sugestoes.map((p) => (
                          <button key={p.id} type="button" className="btn btn-ghost" onClick={() => escolherProduto(i, p)}>
                            {p.title}
                            {p.marca ? ` · ${p.marca}` : ''}
                          </button>
                        ))}
                      </div>
                    )}

                    {prod && (
                      <div style={{ marginTop: 8 }}>
                        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="checkbox"
                            checked={l.darEntrada}
                            onChange={(e) =>
                              atualizarLinha(i, {
                                darEntrada: e.target.checked,
                                qtdEntrada: l.qtdEntrada || (l.quantidade ? paraTexto(quantidadeNoEstoque(l.quantidade, l.fator)) : ''),
                              })
                            }
                          />
                          Dar entrada no estoque
                        </label>
                        {l.darEntrada && (
                          <div className="field" style={{ marginTop: 6 }}>
                            <label>Quantidade que entra no estoque ({prod.unidade.toLowerCase()})</label>
                            <input
                              inputMode="decimal"
                              value={l.qtdEntrada}
                              onChange={(e) => atualizarLinha(i, { qtdEntrada: e.target.value })}
                              style={{ maxWidth: 120 }}
                            />
                            <span className="field-hint">
                              {mudouUnidade
                                ? `Conversão: 1 ${l.unidade || 'da nota'} = ${formatQuantidade(qtdEstoque / l.quantidade)} ${prod.unidade.toLowerCase()} (o app lembra pra próxima nota). `
                                : unidadeDiferente
                                  ? `A nota vem em ${l.unidade} e o estoque é em ${prod.unidade.toLowerCase()}: confira a quantidade. `
                                  : 'Mesma unidade do estoque. '}
                              {qtdEstoque > 0 && l.valor_total > 0 && `Custo: ${formatCusto(l.valor_total / qtdEstoque)} por ${prod.unidade.toLowerCase()}.`}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <button type="button" className="btn btn-ghost" onClick={() => setLinhas((ls) => [...ls, linhaManual()])}>
              + Adicionar item
            </button>

            <div className="field">
              <label>Observações</label>
              <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} />
            </div>

            {erro && <p className="login-error">{erro}</p>}
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  if (comecarManual) return onClose()
                  setManual(false)
                  setEtapa('foto')
                }}
                disabled={salvando}
              >
                {comecarManual ? 'Cancelar' : manual ? 'Voltar' : 'Trocar arquivo'}
              </button>
              <button type="button" className="btn btn-primary" onClick={salvar} disabled={salvando || !!duplicadaPorChave}>
                {salvando ? 'Lançando...' : manual ? 'Lançar compra' : 'Lançar nota'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
    {cadastrando !== null && linhas[cadastrando] && (
      <NovoProdutoNotaModal
        nomeInicial={linhas[cadastrando].descricao}
        unidadeInicial={unidadeDoProdutoNovo(linhas[cadastrando].unidade, linhas[cadastrando].quantidade)}
        onCriado={(p) => {
          escolherProduto(cadastrando, p)
          setCadastrando(null)
        }}
        onClose={() => setCadastrando(null)}
      />
    )}
    {linhaEscolhendo && (
      <ProdutoNotaPicker
        descricaoNota={linhaEscolhendo.descricao}
        produtos={estoque ?? []}
        selecionadoId={linhaEscolhendo.produtoId}
        onEscolher={(p) => escolherProduto(escolhendo as number, p)}
        onClose={() => setEscolhendo(null)}
      />
    )}
    </>
  )
}
