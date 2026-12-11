import { useCallback, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { lerPlanilha } from '../../lib/planilhaXlsx'
import { mensagemDeErro } from '../../lib/mensagemDeErro'
import { confirmar } from '../../store/confirmStore'
import { isAdministrador, useAuthStore } from '../../store/authStore'
import { formatBRL } from './contaHelpers'
import { lancamentosDoExtrato, mesDoLancamento, resumoMensal, rotuloMes, type LinhaTipo, type ResumoMes } from './extratoHelpers'
import { FinanceiroAbas } from './FinanceiroAbas'
import { apagarMes, EXTRATO_KEY, importarLancamentos, useDestinatariosClassificados, useExtratoLancamentos, type ExtratoLancamentoRow } from './useExtrato'
import { agruparDestinatarios, CATEGORIA_RETENCAO, documentosProprios, idsDeRetencao, recorrentes, saidasPorCategoria, type ContextoSugestao } from './destinatariosHelpers'
import { DestinatariosView } from './DestinatariosView'
import { RecorrentesView } from './RecorrentesView'
import { useContasPagar } from './useContasPagar'
import { useFornecedores } from '../compras/useFornecedores'

type Visao = 'meses' | 'destinatarios' | 'recorrentes'
const VISOES: { chave: Visao; rotulo: string }[] = [
  { chave: 'meses', rotulo: 'Mês a mês' },
  { chave: 'destinatarios', rotulo: 'Para quem pagamos' },
  { chave: 'recorrentes', rotulo: 'Recorrentes' },
]

const corDoResultado = (v: number) => (v > 0 ? 'var(--success)' : v < 0 ? 'var(--danger)' : 'var(--text-primary)')
const horaBR = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

// Financeiro, parte 3: Entradas e saídas do extrato do banco, mês a mês.
// Resultado = Entradas − Saídas (as tarifas entram nas saídas).
export function EntradasSaidasPage() {
  const queryClient = useQueryClient()
  const profile = useAuthStore((s) => s.profile)
  const { data: lancamentos, isLoading, error } = useExtratoLancamentos()
  const arquivoRef = useRef<HTMLInputElement>(null)
  const [importando, setImportando] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)

  const meses = useMemo(() => resumoMensal(lancamentos ?? []), [lancamentos])
  const [visao, setVisao] = useState<Visao>('meses')
  const { data: classificacoesData } = useDestinatariosClassificados()
  const { data: contas } = useContasPagar()
  const { data: fornecedores } = useFornecedores()
  const classificacoes = useMemo(() => classificacoesData ?? new Map<string, string>(), [classificacoesData])
  const ctx: ContextoSugestao = useMemo(
    () => ({
      cnpjsDeNotas: new Set((contas ?? []).map((c) => (c.fornecedor_cnpj ?? '').replace(/\D/g, '')).filter((c) => c.length === 14)),
      nomesFornecedores: (fornecedores ?? []).map((f) => f.nome),
      documentosProprios: documentosProprios(lancamentos ?? []),
    }),
    [contas, fornecedores, lancamentos],
  )
  const retencao = useMemo(() => idsDeRetencao(lancamentos ?? []), [lancamentos])
  const porMesLancamentos = useMemo(() => {
    const mapa = new Map<string, ExtratoLancamentoRow[]>()
    for (const l of lancamentos ?? []) {
      const m = mesDoLancamento(l.data_hora)
      mapa.set(m, [...(mapa.get(m) ?? []), l])
    }
    return mapa
  }, [lancamentos])
  const destinatariosDe = useCallback(
    (mes: string | 'todos') => agruparDestinatarios(mes === 'todos' ? (lancamentos ?? []) : (porMesLancamentos.get(mes) ?? []), classificacoes, ctx),
    [lancamentos, porMesLancamentos, classificacoes, ctx],
  )
  const listaMeses = useMemo(() => meses.map((m) => m.mes), [meses])
  const listaRecorrentes = useMemo(
    () => (listaMeses.length ? recorrentes(destinatariosDe('todos'), listaMeses, listaMeses[0]) : []),
    [destinatariosDe, listaMeses],
  )

  async function aoEscolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    setAviso(null)
    setImportando(true)
    try {
      const { lancamentos: lidos, ignoradas } = lancamentosDoExtrato(await lerPlanilha(await arquivo.arrayBuffer()))
      if (lidos.length === 0) throw new Error('Nenhum lançamento encontrado na planilha.')
      const { novos, repetidos } = await importarLancamentos(lidos)
      await queryClient.invalidateQueries({ queryKey: EXTRATO_KEY })
      const partes = [`${novos} ${novos === 1 ? 'lançamento novo' : 'lançamentos novos'}`]
      if (repetidos) partes.push(`${repetidos} já ${repetidos === 1 ? 'estava' : 'estavam'} no sistema`)
      if (ignoradas) partes.push(`${ignoradas} ${ignoradas === 1 ? 'linha ignorada' : 'linhas ignoradas'} (sem data ou valor)`)
      setAviso({ texto: `Extrato importado: ${partes.join(', ')}.` })
      if (novos > 0) setAberto(mesDoLancamento(lidos[0].data_hora))
    } catch (err) {
      setAviso({ texto: mensagemDeErro(err, 'Não foi possível importar o extrato.'), erro: true })
    } finally {
      setImportando(false)
    }
  }

  async function aoApagarMes(m: ResumoMes) {
    if (!(await confirmar(`Apagar os ${m.quantidade} lançamentos de ${rotuloMes(m.mes)}? Dá para importar o extrato de novo depois.`))) return
    try {
      await apagarMes(m.mes)
      await queryClient.invalidateQueries({ queryKey: EXTRATO_KEY })
      setAviso({ texto: `Lançamentos de ${rotuloMes(m.mes)} apagados.` })
    } catch (err) {
      setAviso({ texto: mensagemDeErro(err, 'Não foi possível apagar.'), erro: true })
    }
  }

  return (
    <div className="container">
      <div className="checklist-header">
        <div>
          <h2 className="page-title">Financeiro</h2>
          <p className="page-subtitle">Entradas e saídas — extrato do banco, mês a mês</p>
        </div>
      </div>

      <FinanceiroAbas />

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <button type="button" className="btn btn-primary" disabled={importando} onClick={() => arquivoRef.current?.click()}>
          {importando ? 'Importando…' : 'Importar extrato (Excel)'}
        </button>
        <input ref={arquivoRef} type="file" accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={aoEscolherArquivo} />
        <span className="field-hint">Extrato da Stone exportado em Excel. Pode importar de novo um período que se repete: nada é duplicado.</span>
      </div>
      {aviso && (
        <p className={aviso.erro ? 'login-error' : 'field-hint'} style={aviso.erro ? undefined : { color: 'var(--success)' }}>
          {aviso.texto}
        </p>
      )}

      {isLoading && <div className="empty-state">Carregando…</div>}
      {error && <p className="login-error">{mensagemDeErro(error, 'Não foi possível carregar os lançamentos.')}</p>}
      {!isLoading && !error && meses.length === 0 && <div className="empty-state">Nenhum extrato importado ainda.</div>}

      {meses.length > 0 && (
        <div className="sector-filter" style={{ margin: '8px 0 16px', flexWrap: 'wrap' }}>
          {VISOES.map((v) => (
            <button key={v.chave} type="button" className={`sector-filter-btn ${visao === v.chave ? 'active' : ''}`} onClick={() => setVisao(v.chave)}>
              {v.rotulo}
            </button>
          ))}
        </div>
      )}

      {visao === 'destinatarios' && meses.length > 0 && <DestinatariosView meses={listaMeses} porMes={destinatariosDe} />}
      {visao === 'recorrentes' && meses.length > 0 && <RecorrentesView lista={listaRecorrentes} meses={listaMeses} mesReferencia={listaMeses[0] ?? null} />}

      {visao === 'meses' && meses.map((m) => (
        <MesCard
          key={m.mes}
          resumo={m}
          aberto={aberto === m.mes}
          onAlternar={() => setAberto(aberto === m.mes ? null : m.mes)}
          lancamentos={aberto === m.mes ? (porMesLancamentos.get(m.mes) ?? []) : []}
          categorias={saidasPorCategoria(porMesLancamentos.get(m.mes) ?? [], classificacoes, ctx, retencao)}
          onApagar={isAdministrador(profile) ? () => aoApagarMes(m) : undefined}
        />
      ))}
    </div>
  )
}

function MesCard({
  resumo: m,
  aberto,
  onAlternar,
  lancamentos,
  categorias,
  onApagar,
}: {
  resumo: ResumoMes
  aberto: boolean
  onAlternar: () => void
  lancamentos: ExtratoLancamentoRow[]
  categorias: LinhaTipo[]
  onApagar?: () => void
}) {
  const retido = categorias.find((c) => c.tipo === CATEGORIA_RETENCAO)?.total ?? 0
  const [filtro, setFiltro] = useState<'todos' | 'entradas' | 'saidas'>('todos')
  const visiveis = lancamentos.filter((l) => filtro === 'todos' || (filtro === 'entradas' ? Number(l.valor) > 0 : Number(l.valor) < 0 || Number(l.tarifa) > 0))

  return (
    <section style={{ marginBottom: 24 }}>
      <h3 className="section-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span>{rotuloMes(m.mes)}</span>
        <span style={{ fontWeight: 400, fontSize: '0.85rem' }}>{m.quantidade} lançamentos</span>
      </h3>
      <div className="fin-resumo">
        <Card titulo="Entradas" valor={formatBRL(m.entradas)} cor="var(--success)" detalhe="créditos na conta" />
        <Card titulo="Saídas" valor={formatBRL(m.saidas)} cor="var(--danger)" detalhe={m.tarifas > 0 ? `inclui ${formatBRL(m.tarifas)} de tarifas` : 'débitos da conta'} />
        <Card
          titulo="Entradas − Saídas"
          valor={formatBRL(m.resultado)}
          cor={corDoResultado(m.resultado)}
          detalhe={m.saldoFinal != null ? `saldo no fim do mês: ${formatBRL(m.saldoFinal)}` : 'resultado do mês'}
        />
        {retido > 0 && (
          <Card
            titulo={CATEGORIA_RETENCAO}
            valor={formatBRL(retido)}
            cor="var(--gold-bright)"
            detalhe={`retido automaticamente (${m.entradas > 0 ? Math.round((retido / m.entradas) * 1000) / 10 : 0}% das entradas), já incluído nas saídas`}
          />
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <button type="button" className="btn btn-ghost" onClick={onAlternar}>
          {aberto ? 'Esconder detalhes' : 'Ver detalhes'}
        </button>
        {aberto && onApagar && (
          <button type="button" className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={onApagar}>
            Apagar lançamentos do mês
          </button>
        )}
      </div>

      {aberto && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            <PorTipo titulo="Entradas por tipo" linhas={m.entradasPorTipo} total={m.entradas} />
            <PorTipo titulo="Saídas por categoria" linhas={categorias} total={m.saidas} />
          </div>

          <div className="sector-filter" style={{ margin: '16px 0 8px' }}>
            {(['todos', 'entradas', 'saidas'] as const).map((f) => (
              <button key={f} type="button" className={`sector-filter-btn ${filtro === f ? 'active' : ''}`} onClick={() => setFiltro(f)}>
                {f === 'todos' ? 'Todos' : f === 'entradas' ? 'Entradas' : 'Saídas'}
              </button>
            ))}
          </div>
          <div className="manage-list">
            {visiveis.map((l) => {
              const v = Number(l.valor)
              return (
                <div className="manage-row" key={l.id} style={{ alignItems: 'center', gap: 12 }}>
                  <div className="manage-row-info">
                    <strong>{l.contraparte_nome ?? l.tipo}</strong>
                    <span>
                      {horaBR(l.data_hora)} · {l.tipo}
                      {Number(l.tarifa) > 0 ? ` · tarifa ${formatBRL(Number(l.tarifa))}` : ''}
                    </span>
                  </div>
                  <strong style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: v >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                    {v >= 0 ? '+' : '−'} {formatBRL(Math.abs(v))}
                  </strong>
                </div>
              )
            })}
            {visiveis.length === 0 && <div className="empty-state">Nenhum lançamento.</div>}
          </div>
        </div>
      )}
    </section>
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

function PorTipo({ titulo, linhas, total }: { titulo: string; linhas: LinhaTipo[]; total: number }) {
  return (
    <div>
      <h4 className="section-label">{titulo}</h4>
      <div className="manage-list">
        {linhas.length === 0 && <div className="empty-state">Nenhuma.</div>}
        {linhas.map((t) => (
          <div className="manage-row" key={t.tipo} style={{ alignItems: 'center', gap: 12 }}>
            <div className="manage-row-info">
              <strong>{t.tipo}</strong>
              <span>
                {t.quantidade > 0 ? `${t.quantidade} ${t.quantidade === 1 ? 'lançamento' : 'lançamentos'} · ` : ''}
                {total > 0 ? `${Math.round((t.total / total) * 100)}%` : ''}
              </span>
            </div>
            <strong style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatBRL(t.total)}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}
