import { CampoQuantidade } from './CampoQuantidade'
import { itemNoSetor } from './setoresProduto'
import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isFullAdmin, useAuthStore } from '../../store/authStore'
import { confirmar } from '../../store/confirmStore'
import { isoDate } from '../../lib/date'
import { supabase } from '../../lib/supabaseClient'
import { visibleCategorias } from './estoqueAccess'
import { MOTIVOS_RETIRADA } from './estoqueConstants'
import {
  estoqueQuantidadeLabel,
  ordenarPorTitulo,
  aceitaSomenteInteiro,
  podeMexerEmUnidadesSoltas,
  embalagensPorUnidadesSoltas,
  rotuloSaldoEmbalagem,
  saldoEmbalagemESoltas,
} from './estoqueHelpers'
import { ModoQuantidadeEmbalagem, type ModoQuantidade } from './ModoQuantidadeEmbalagem'
import { ESTOQUE_ITENS_KEY, ESTOQUE_MOVIMENTOS_KEY, useEstoqueItens, useEstoqueMovimentos } from './useEstoque'
import { EstoqueItemList } from './EstoqueItemList'
import type { EstoqueCategoria, EstoqueMovimentoRow, MotivoRetirada } from '../../types/database'
import { CategoriaFiltroSelect } from './CategoriaFiltroSelect'
import { useFiltroCategoria } from './useFiltroCategoria'

export function EstoqueRetiradaTab() {
  const profile = useAuthStore((s) => s.profile)
  const queryClient = useQueryClient()
  const admin = isFullAdmin(profile)
  const setores = visibleCategorias(profile)
  const locked = admin ? null : (profile?.setor ?? null)

  const [setor, setSetor] = useState<EstoqueCategoria>(locked ?? setores[0] ?? 'Bar')
  // Um campo só: lista do setor e texto preditivo (igual à Entrada).
  const [produtoTexto, setProdutoTexto] = useState('')
  const [quantidade, setQuantidade] = useState('')
  // Na retirada a prioridade é tirar unidade solta; fardo/pacote inteiro é a exceção.
  const [modo, setModo] = useState<ModoQuantidade>('soltas')
  const [motivo, setMotivo] = useState<MotivoRetirada>('Uso interno')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const { data: itens } = useEstoqueItens()
  const { data: movimentos } = useEstoqueMovimentos()

  const itensDoSetor = useMemo(() => ordenarPorTitulo((itens ?? []).filter((it) => itemNoSetor(it, setor))), [itens, setor])
  const { filtrados: itensDaCategoria, filtro: filtroCategoria } = useFiltroCategoria(itensDoSetor)
  // Produtos com o mesmo nome (subcategorias diferentes) se distinguem pelo texto.
  const rotuloDoItem = (it: (typeof itensDoSetor)[number]) => (it.subcategoria ? `${it.title} (${it.subcategoria})` : it.title)
  const item = itensDoSetor.find((it) => rotuloDoItem(it).toLowerCase() === produtoTexto.trim().toLowerCase())
  // Fardo/pacote/caixa: dá pra tirar unidades soltas (convertidas em fração de embalagem).
  const soltasAtivo = !!item && podeMexerEmUnidadesSoltas(item) && modo === 'soltas'
  const soltasNum = Number(quantidade)
  const inteiro = aceitaSomenteInteiro(item?.unidade)
  const quantidadeNum = soltasAtivo ? (embalagensPorUnidadesSoltas(item, soltasNum, -1) ?? 0) : soltasNum
  const saldoPrevisto = (item?.quantidade ?? 0) - (quantidadeNum || 0)
  const excedeSaldo = soltasAtivo ? soltasNum > (saldoEmbalagemESoltas(item)?.totalUnidades ?? 0) : !!item && saldoPrevisto < 0
  const isValid = !!item && quantidadeNum > 0 && (!inteiro || Number.isInteger(quantidadeNum)) && !!motivo && !excedeSaldo

  const historico = useMemo(
    () =>
      (movimentos ?? []).filter(
        (m) =>
          m.categoria === setor &&
          m.tipo !== 'Entrada Manual' &&
          m.tipo !== 'Entrada por Produção' &&
          m.tipo !== 'Entrada por Recebimento',
      ),
    [movimentos, setor],
  )

  async function refetch() {
    await queryClient.invalidateQueries({ queryKey: ESTOQUE_ITENS_KEY })
    await queryClient.invalidateQueries({ queryKey: ESTOQUE_MOVIMENTOS_KEY })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!isValid || !item) return
    setError(null)
    setSubmitting(true)
    try {
      if (quantidadeNum > item.quantidade) {
        setError('A quantidade retirada não pode ser maior que o saldo disponível.')
        return
      }
      const { error: rpcError } = await supabase.rpc('registrar_saida_estoque', {
        p_item_id: item.id,
        p_quantidade: quantidadeNum,
        p_motivo: motivo,
        p_data_hora: new Date().toISOString(),
      })
      if (rpcError) {
        setError(rpcError.message)
        return
      }
      await refetch()
      setProdutoTexto('')
      setQuantidade('')
      setModo('soltas')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleEstornar(movimentoId: string) {
    const mov = historico.find((m) => m.id === movimentoId)
    if (!mov) return
    if (
      !(await confirmar(
        `Estornar a retirada de "${mov.produto}" (${estoqueQuantidadeLabel(mov.quantidade, mov.unidade)})? A quantidade volta ao Estoque e o histórico da correção fica registrado.`,
      ))
    )
      return
    const { error: rpcError } = await supabase.rpc('estornar_retirada_estoque', { p_movimento_id: movimentoId })
    if (rpcError) {
      window.alert(rpcError.message)
      return
    }
    await refetch()
  }

  return (
    <div>
      <h3 className="page-title" style={{ marginBottom: 16 }}>
        Retirada do Estoque
      </h3>

      <form className="modal-body" onSubmit={handleSubmit} style={{ maxWidth: 520, marginBottom: 28 }}>
        {!locked && (
          <div className="field">
            <label>Setor *</label>
            <select
              value={setor}
              onChange={(e) => {
                setSetor(e.target.value as EstoqueCategoria)
                setProdutoTexto('')
              }}
            >
              {setores.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        )}
        <CategoriaFiltroSelect {...filtroCategoria} />
        <div className="field">
          <label>Nome do produto *</label>
          <input
            value={produtoTexto}
            onChange={(e) => {
              setProdutoTexto(e.target.value)
              setModo('soltas')
            }}
            list="retirada-produto-list"
            placeholder="Digite pra buscar..."
            required
          />
          <datalist id="retirada-produto-list">
            {itensDaCategoria.map((it) => (
              <option key={it.id} value={rotuloDoItem(it)} />
            ))}
          </datalist>
          {produtoTexto.trim() && !item && <span className="field-hint">Nenhum produto cadastrado com esse nome em {setor}.</span>}
        </div>
        {item && podeMexerEmUnidadesSoltas(item) && <ModoQuantidadeEmbalagem item={item} modo={modo} onChange={setModo} />}
        <div className="field">
          <label>{soltasAtivo ? 'Unidades soltas retiradas *' : `Quantidade retirada * ${item ? `(${item.unidade})` : ''}`}</label>
          <CampoQuantidade unidade={soltasAtivo ? 'Unidade' : item?.unidade} valor={quantidade} onValor={setQuantidade}
            min={soltasAtivo || inteiro ? 1 : 0.001}
            step={soltasAtivo || inteiro ? 1 : 'any'}

            required
          />
          {item && quantidade && (
            <span className="field-hint" style={excedeSaldo ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>
              {excedeSaldo
                ? 'Excede o saldo disponível.'
                : soltasAtivo && quantidadeNum === 0
                  ? 'Informe unidades inteiras.'
                  : `Saldo atual: ${rotuloSaldoEmbalagem(item) ?? estoqueQuantidadeLabel(item.quantidade, item.unidade)} · Saldo previsto após a retirada: ${rotuloSaldoEmbalagem({ ...item, quantidade: saldoPrevisto }) ?? estoqueQuantidadeLabel(saldoPrevisto, item.unidade)}`}
            </span>
          )}
        </div>
        <div className="field">
          <label>Motivo da retirada *</label>
          <select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoRetirada)}>
            {MOTIVOS_RETIRADA.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        {error && <p className="login-error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={!isValid || submitting}>
          {submitting ? 'Registrando...' : 'Registrar retirada'}
        </button>
      </form>

      <h4 className="section-label">Itens do setor</h4>
      <EstoqueItemList itens={itensDaCategoria} showSetor={false} search={produtoTexto} />

      <RetiradaHistorico historico={historico} admin={admin} onEstornar={handleEstornar} />
    </div>
  )
}

function RetiradaHistorico({
  historico,
  admin,
  onEstornar,
}: {
  historico: EstoqueMovimentoRow[]
  admin: boolean
  onEstornar: (movimentoId: string) => void
}) {
  const [filtroProduto, setFiltroProduto] = useState('')
  const [filtroMotivo, setFiltroMotivo] = useState<MotivoRetirada | 'Todos'>('Todos')
  const [filtroInicio, setFiltroInicio] = useState('')
  const [filtroFim, setFiltroFim] = useState('')

  const filtrado = useMemo(() => {
    return historico
      .filter((m) => !filtroProduto.trim() || m.produto.toLowerCase().includes(filtroProduto.trim().toLowerCase()))
      .filter((m) => filtroMotivo === 'Todos' || m.motivo === filtroMotivo)
      .filter((m) => !filtroInicio || isoDate(new Date(m.data_hora)) >= filtroInicio)
      .filter((m) => !filtroFim || isoDate(new Date(m.data_hora)) <= filtroFim)
      .sort((a, b) => new Date(b.data_hora).getTime() - new Date(a.data_hora).getTime())
  }, [historico, filtroProduto, filtroMotivo, filtroInicio, filtroFim])

  return (
    <div style={{ marginTop: 28 }}>
      <h4 className="section-label">Histórico de retiradas</h4>
      <div className="field-row" style={{ marginBottom: 16 }}>
        <div className="field">
          <label>Produto</label>
          <input value={filtroProduto} onChange={(e) => setFiltroProduto(e.target.value)} />
        </div>
        <div className="field">
          <label>Motivo</label>
          <select value={filtroMotivo} onChange={(e) => setFiltroMotivo(e.target.value as MotivoRetirada | 'Todos')}>
            <option value="Todos">Todos</option>
            {MOTIVOS_RETIRADA.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>De</label>
          <input type="date" value={filtroInicio} onChange={(e) => setFiltroInicio(e.target.value)} />
        </div>
        <div className="field">
          <label>Até</label>
          <input type="date" value={filtroFim} onChange={(e) => setFiltroFim(e.target.value)} />
        </div>
      </div>

      <div className="manage-list">
        {filtrado.length === 0 && <div className="empty-state">Nenhuma retirada encontrada.</div>}
        {filtrado.map((m) => (
          <div className="manage-row" key={m.id}>
            <div className="manage-row-info">
              <strong>{m.produto}</strong>
              <span>
                {estoqueQuantidadeLabel(m.quantidade, m.unidade)} · {m.motivo ?? '—'} · {m.responsavel_nome} ·{' '}
                {new Date(m.data_hora).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
              </span>
              {m.observacao && <span>{m.observacao}</span>}
              <div className="account-badges">
                {m.tipo === 'Estorno de Retirada' && <span className="badge-status badge-status-pendente">Estorno</span>}
                {m.tipo !== 'Estorno de Retirada' && m.estornada && (
                  <span className="badge-status badge-status-bloqueada">Estornada</span>
                )}
              </div>
            </div>
            {admin && m.tipo === 'Saída de Estoque' && !m.estornada && (
              <div className="manage-row-actions">
                <button className="icon-btn danger" title="Estornar" onClick={() => onEstornar(m.id)}>
                  ↺
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
