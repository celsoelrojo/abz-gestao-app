import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { lerPlanilha } from '../../lib/planilhaXlsx'
import { lerPdfLinhas } from '../../lib/lerPdf'
import { mensagemDeErro } from '../../lib/mensagemDeErro'
import { confirmar } from '../../store/confirmStore'
import { formatBRL } from './contaHelpers'
import { FinanceiroAbas } from './FinanceiroAbas'
import { useExtratoLancamentos } from './useExtrato'
import { useFichasTecnicas } from '../fichas/useFichasTecnicas'
import { apagarPeriodo, salvarRelatorio, useVendasItens, useVendasPeriodos, VENDAS_KEY } from './useVendas'
import { casarComFichas, entradasDoPeriodo, lerRelatorioPlanilha, lerRelatorioTexto, resumoDeVendas, normalizarNome, type RelatorioVendas } from './vendasHelpers'

const dataBR = (iso: string) => iso.split('-').reverse().join('/')
const qtdBR = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

// Financeiro: Vendas — relatório de produtos vendidos do software de vendas.
export function VendasPage() {
  const queryClient = useQueryClient()
  const { data: periodos, isLoading, error } = useVendasPeriodos()
  const { data: fichas } = useFichasTecnicas()
  const { data: extrato } = useExtratoLancamentos()
  const arquivoRef = useRef<HTMLInputElement>(null)
  const [lendo, setLendo] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null)
  const [previa, setPrevia] = useState<{ relatorio: RelatorioVendas; inicio: string; fim: string } | null>(null)
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [soSemFicha, setSoSemFicha] = useState(false)

  const periodoId = escolhido ?? periodos?.[0]?.id ?? null
  const periodo = periodos?.find((p) => p.id === periodoId) ?? null
  const { data: itensDb } = useVendasItens(periodoId)
  const itens = useMemo(
    () => casarComFichas((itensDb ?? []).map((i) => ({ codigo: i.codigo ?? '', produto: i.produto, preco_unitario: Number(i.preco_unitario), quantidade: Number(i.quantidade), total: Number(i.total) })), fichas ?? []),
    [itensDb, fichas],
  )
  const resumo = useMemo(() => resumoDeVendas(itens), [itens])
  const creditos = useMemo(() => (periodo && extrato ? entradasDoPeriodo(extrato, periodo.inicio, periodo.fim) : null), [periodo, extrato])
  const visiveis = itens.filter((i) => (!soSemFicha || !i.fichaId) && (!busca || normalizarNome(i.produto).includes(normalizarNome(busca))))

  async function aoEscolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    setAviso(null)
    setLendo(true)
    try {
      const buffer = await arquivo.arrayBuffer()
      const ehPdf = /\.pdf$/i.test(arquivo.name) || arquivo.type === 'application/pdf'
      const relatorio = ehPdf ? lerRelatorioTexto((await lerPdfLinhas(buffer)).join('\n')) : lerRelatorioPlanilha(await lerPlanilha(buffer))
      if (relatorio.itens.length === 0) throw new Error('Nenhum produto encontrado no arquivo.')
      setPrevia({ relatorio, inicio: relatorio.inicio ?? '', fim: relatorio.fim ?? '' })
    } catch (err) {
      setAviso({ texto: mensagemDeErro(err, 'Não foi possível ler o arquivo.'), erro: true })
    } finally {
      setLendo(false)
    }
  }

  async function confirmarImportacao() {
    if (!previa || !previa.inicio || !previa.fim) return
    const existe = periodos?.some((p) => p.inicio === previa.inicio && p.fim === previa.fim)
    if (existe && !(await confirmar(`Já existe um relatório de ${dataBR(previa.inicio)} a ${dataBR(previa.fim)}. Substituir pelo novo?`))) return
    setLendo(true)
    try {
      await salvarRelatorio({ ...previa.relatorio, inicio: previa.inicio, fim: previa.fim })
      await queryClient.invalidateQueries({ queryKey: VENDAS_KEY })
      setEscolhido(null)
      setPrevia(null)
      setAviso({ texto: 'Relatório de vendas importado.' })
    } catch (err) {
      setAviso({ texto: mensagemDeErro(err, 'Não foi possível salvar o relatório.'), erro: true })
    } finally {
      setLendo(false)
    }
  }

  async function aoApagar() {
    if (!periodo || !(await confirmar(`Apagar o relatório de ${dataBR(periodo.inicio)} a ${dataBR(periodo.fim)}? Dá para importar de novo depois.`))) return
    try {
      await apagarPeriodo(periodo.id)
      await queryClient.invalidateQueries({ queryKey: VENDAS_KEY })
      setEscolhido(null)
    } catch (err) {
      setAviso({ texto: mensagemDeErro(err, 'Não foi possível apagar.'), erro: true })
    }
  }

  const totalPrevia = previa ? Math.round(previa.relatorio.itens.reduce((s, i) => s + i.total, 0) * 100) / 100 : 0
  const confere = previa?.relatorio.totalDeclarado == null || Math.abs(previa.relatorio.totalDeclarado - totalPrevia) < 0.01

  return (
    <div className="container">
      <div className="checklist-header">
        <div>
          <h2 className="page-title">Vendas</h2>
          <p className="page-subtitle">Produtos vendidos no período, vindos do software de vendas</p>
        </div>
      </div>

      <FinanceiroAbas />

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <button type="button" className="btn btn-primary" disabled={lendo} onClick={() => arquivoRef.current?.click()}>
          {lendo ? 'Lendo…' : 'Importar relatório de vendas'}
        </button>
        <input ref={arquivoRef} type="file" accept=".pdf,.xls,.xlsx,application/pdf" hidden onChange={aoEscolherArquivo} />
        <span className="field-hint">PDF ou Excel de produtos vendidos. Importar o mesmo período de novo substitui o anterior.</span>
      </div>
      {aviso && (
        <p className={aviso.erro ? 'login-error' : 'field-hint'} style={aviso.erro ? undefined : { color: 'var(--success)' }}>
          {aviso.texto}
        </p>
      )}

      {previa && (
        <section className="fin-resumo-card" style={{ marginBottom: 20 }}>
          <strong>Conferir antes de importar</strong>
          <p className="field-hint" style={{ margin: '6px 0' }}>
            {previa.relatorio.itens.length} produtos · {qtdBR(previa.relatorio.itens.reduce((s, i) => s + i.quantidade, 0))} itens · {formatBRL(totalPrevia)}
            {previa.relatorio.totalDeclarado != null && (confere ? ' · bate com o total do relatório ✓' : ` · o relatório diz ${formatBRL(previa.relatorio.totalDeclarado)}`)}
          </p>
          {!confere && <p className="login-error">A soma dos produtos lidos não bate com o total do relatório. Confira o arquivo antes de importar.</p>}
          {previa.relatorio.suspeitas.length > 0 && (
            <p className="login-error">{previa.relatorio.suspeitas.length} linha(s) em que preço × quantidade não fecha com o total.</p>
          )}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0' }}>
            <label className="field-hint">
              De <input type="date" value={previa.inicio} onChange={(e) => setPrevia({ ...previa, inicio: e.target.value })} />
            </label>
            <label className="field-hint">
              até <input type="date" value={previa.fim} onChange={(e) => setPrevia({ ...previa, fim: e.target.value })} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" disabled={lendo || !previa.inicio || !previa.fim || previa.fim < previa.inicio} onClick={() => void confirmarImportacao()}>
              Importar
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPrevia(null)}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      {isLoading && <div className="empty-state">Carregando…</div>}
      {error && <p className="login-error">{mensagemDeErro(error, 'Não foi possível carregar as vendas.')}</p>}
      {!isLoading && !error && (periodos?.length ?? 0) === 0 && !previa && <div className="empty-state">Nenhum relatório de vendas importado ainda.</div>}

      {periodo && (
        <>
          {(periodos?.length ?? 0) > 1 && (
            <div className="sector-filter" style={{ margin: '8px 0 16px', flexWrap: 'wrap' }}>
              {periodos!.map((p) => (
                <button key={p.id} type="button" className={`sector-filter-btn ${p.id === periodo.id ? 'active' : ''}`} onClick={() => setEscolhido(p.id)}>
                  {dataBR(p.inicio)} a {dataBR(p.fim)}
                </button>
              ))}
            </div>
          )}
          <h3 className="section-label">
            {dataBR(periodo.inicio)} a {dataBR(periodo.fim)}
          </h3>
          <div className="fin-resumo">
            <Card titulo="Vendido em produtos" valor={formatBRL(resumo.faturamento)} detalhe="sem taxas, juros e 10%" cor="var(--success)" />
            <Card titulo="Itens vendidos" valor={qtdBR(resumo.itensVendidos)} detalhe={`${resumo.produtos} produtos`} cor="var(--text-primary)" />
            <Card
              titulo="Entrou no extrato"
              valor={creditos == null ? '—' : formatBRL(creditos)}
              detalhe={creditos == null ? 'sem extrato importado' : creditos === 0 ? 'nenhum crédito no período' : `${formatBRL(creditos - resumo.faturamento)} em relação ao vendido (taxas, 10% e outras entradas)`}
              cor="var(--gold-bright)"
            />
            <Card titulo="Sem ficha técnica" valor={String(resumo.semFicha)} detalhe={`${formatBRL(resumo.valorSemFicha)} vendidos`} cor={resumo.semFicha ? 'var(--danger)' : 'var(--success)'} />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <input type="text" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ maxWidth: 260 }} />
            <button type="button" className={`sector-filter-btn ${soSemFicha ? 'active' : ''}`} onClick={() => setSoSemFicha(!soSemFicha)}>
              Só sem ficha
            </button>
            <button type="button" className="btn btn-ghost" style={{ color: 'var(--danger)', marginLeft: 'auto' }} onClick={() => void aoApagar()}>
              Apagar relatório
            </button>
          </div>

          <div className="manage-list">
            {visiveis.map((i, n) => (
              <div className="manage-row" key={`${i.codigo}-${i.produto}`} style={{ alignItems: 'center', gap: 12 }}>
                <div className="manage-row-info">
                  <strong>
                    {n + 1}. {i.produto}
                  </strong>
                  <span>
                    {qtdBR(i.quantidade)} × {formatBRL(i.preco_unitario)} · {(i.participacao * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do vendido
                    {i.fichaId ? '' : ' · sem ficha técnica'}
                  </span>
                </div>
                <strong style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatBRL(i.total)}</strong>
              </div>
            ))}
            {visiveis.length === 0 && <div className="empty-state">Nenhum produto.</div>}
          </div>
        </>
      )}
    </div>
  )
}

function Card({ titulo, valor, detalhe, cor }: { titulo: string; valor: string; detalhe: string; cor: string }) {
  return (
    <div className="fin-resumo-card">
      <span className="fin-resumo-titulo">{titulo}</span>
      <strong className="fin-resumo-valor" style={{ color: cor, fontVariantNumeric: 'tabular-nums' }}>
        {valor}
      </strong>
      <span className="fin-resumo-qtd">{detalhe}</span>
    </div>
  )
}
