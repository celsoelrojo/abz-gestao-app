import { useMemo, useState } from 'react'
import { confirmar } from '../../store/confirmStore'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isFullAdmin, useAuthStore } from '../../store/authStore'
import { explicarErro } from '../financeiro/explicarErro'
import { ESTOQUE_ITENS_KEY, ESTOQUE_MOVIMENTOS_KEY } from './useEstoque'
import {
  PEDIDOS_COMPRA_KEY,
  PEDIDO_COMPRA_ITENS_KEY,
  anexarEspelho,
  conferirItem,
  espelhoUrl,
  excluirPedidoCompra,
  finalizarRecebimento,
  usePedidoCompraItens,
  usePedidosCompra,
} from './usePedidosCompra'
import type { PedidoCompraItemRow, PedidoCompraRow } from '../../types/database'

export function ReceberMercadoriaTab() {
  const queryClient = useQueryClient()
  const admin = isFullAdmin(useAuthStore((s) => s.profile))
  const { data: pedidos, isLoading } = usePedidosCompra()
  const [conferindo, setConferindo] = useState<PedidoCompraRow | null>(null)

  const abertos = useMemo(
    () =>
      (pedidos ?? [])
        .filter((p) => p.status === 'aberto')
        .sort((a, b) => a.data_entrega.localeCompare(b.data_entrega)),
    [pedidos],
  )

  // Os últimos recebidos, para rever o espelho.
  const recebidos = (pedidos ?? []).filter((p) => p.status === 'recebido').slice(0, 20)

  async function excluir(p: PedidoCompraRow) {
    if (!(await confirmar(`Cancelar o pedido de "${p.fornecedor}"? Ele sai da lista sem entrar no estoque.`))) return
    try {
      await excluirPedidoCompra(p.id)
      await queryClient.invalidateQueries({ queryKey: PEDIDOS_COMPRA_KEY })
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Não foi possível cancelar o pedido.')
    }
  }

  if (conferindo) {
    return <ConferenciaView pedido={conferindo} onVoltar={() => setConferindo(null)} />
  }

  return (
    <div>
      <h3 className="page-title" style={{ marginBottom: 16 }}>
        Receber Mercadoria
      </h3>
      <p className="page-subtitle" style={{ marginBottom: 16 }}>
        Pedidos que ainda não foram recebidos. Clique para conferir item a item.
      </p>
      {isLoading && <div className="empty-state">Carregando…</div>}
      <div className="manage-list">
        {abertos.length === 0 && <div className="empty-state">Nenhum pedido aguardando recebimento.</div>}
        {abertos.map((p) => (
          <div key={p.id} className="manage-row">
            <div className="manage-row-info">
              <strong>{p.fornecedor}</strong>
              <span>
                Entrega {new Date(`${p.data_entrega}T00:00:00`).toLocaleDateString('pt-BR')}
                {p.hora_entrega ? ` às ${p.hora_entrega.slice(0, 5)}` : ''}
                {p.espelho_url ? ' · espelho anexado' : ''}
              </span>
            </div>
            <div className="manage-row-actions">
              <button type="button" className="btn btn-primary" onClick={() => setConferindo(p)}>
                Conferir
              </button>
              {admin && (
                <button type="button" className="icon-btn danger" title="Cancelar pedido" onClick={() => excluir(p)}>
                  🗑
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {recebidos.length > 0 && (
        <>
          <h4 className="section-label" style={{ marginTop: 24 }}>
            Já recebidos
          </h4>
          <div className="manage-list">
            {recebidos.map((p) => (
              <div key={p.id} className="manage-row">
                <div className="manage-row-info">
                  <strong>{p.fornecedor}</strong>
                  <span>Entrega {new Date(`${p.data_entrega}T00:00:00`).toLocaleDateString('pt-BR')}</span>
                </div>
                {p.espelho_url && (
                  <div className="manage-row-actions">
                    <button type="button" className="btn btn-ghost" onClick={() => void abrirEspelho(p.espelho_url!)}>
                      Ver espelho
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function ConferenciaView({ pedido, onVoltar }: { pedido: PedidoCompraRow; onVoltar: () => void }) {
  const queryClient = useQueryClient()
  const { data: itens, isLoading } = usePedidoCompraItens(pedido.id)
  const [finalizando, setFinalizando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [espelho, setEspelho] = useState(pedido.espelho_url)
  const [enviando, setEnviando] = useState(false)
  const { data: urlEspelho } = useQuery({
    queryKey: ['espelho', espelho],
    enabled: !!espelho,
    staleTime: 4 * 60 * 1000,
    queryFn: () => espelhoUrl(espelho as string),
  })

  async function anexar(file: File | undefined) {
    if (!file) return
    setError(null)
    setEnviando(true)
    try {
      setEspelho(await anexarEspelho(pedido.id, file))
      await queryClient.invalidateQueries({ queryKey: PEDIDOS_COMPRA_KEY })
    } catch (err) {
      setError(explicarErro(err, 'Não foi possível anexar o espelho'))
    } finally {
      setEnviando(false)
    }
  }

  async function handleFinalizar() {
    setError(null)
    const semQualidade = (itens ?? []).filter((it) => it.recebido && !it.qualidade).length
    if (semQualidade > 0 && !(await confirmar(`${semQualidade} ${semQualidade === 1 ? 'item recebido está' : 'itens recebidos estão'} sem a qualidade conferida. Finalizar mesmo assim?`))) return
    setFinalizando(true)
    try {
      await finalizarRecebimento(pedido.id)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PEDIDOS_COMPRA_KEY }),
        queryClient.invalidateQueries({ queryKey: PEDIDO_COMPRA_ITENS_KEY(pedido.id) }),
        queryClient.invalidateQueries({ queryKey: ESTOQUE_ITENS_KEY }),
        queryClient.invalidateQueries({ queryKey: ESTOQUE_MOVIMENTOS_KEY }),
      ])
      onVoltar()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao finalizar recebimento.')
    } finally {
      setFinalizando(false)
    }
  }

  return (
    <div>
      <div className="checklist-header" style={{ marginBottom: 12 }}>
        <div>
          <h3 className="page-title" style={{ marginBottom: 4 }}>
            {pedido.fornecedor}
          </h3>
          <p className="page-subtitle">
            Entrega {new Date(`${pedido.data_entrega}T00:00:00`).toLocaleDateString('pt-BR')}
            {pedido.hora_entrega ? ` às ${pedido.hora_entrega.slice(0, 5)}` : ''}
          </p>
        </div>
        <button className="btn btn-ghost" onClick={onVoltar}>
          ← Pedidos
        </button>
      </div>

      <div className="field">
        <label>{espelho ? 'Trocar o espelho (foto ou PDF)' : 'Anexar o espelho (foto ou PDF)'}</label>
        <input type="file" accept="image/*,application/pdf" disabled={enviando} onChange={(e) => void anexar(e.target.files?.[0])} />
        {enviando && <span className="field-hint">Enviando…</span>}
      </div>
      {/* Aparece na própria tela para conferir item a item contra ele. */}
      {urlEspelho &&
        (espelho?.toLowerCase().endsWith('.pdf') ? (
          <a className="btn btn-ghost" href={urlEspelho} target="_blank" rel="noreferrer" style={{ marginBottom: 12 }}>
            Abrir espelho (PDF)
          </a>
        ) : (
          <a href={urlEspelho} target="_blank" rel="noreferrer">
            <img src={urlEspelho} alt="Espelho do pedido" style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 8, display: 'block', marginBottom: 12 }} />
          </a>
        ))}
      {pedido.observacoes && <p className="field-hint" style={{ marginBottom: 12 }}>Obs. do pedido: {pedido.observacoes}</p>}

      {isLoading && <div className="empty-state">Carregando…</div>}
      <div className="manage-list">
        {(itens ?? []).map((it) => (
          <ItemConferencia key={it.id} item={it} />
        ))}
      </div>

      {error && <p className="login-error" style={{ marginTop: 12 }}>{error}</p>}
      <div className="modal-footer" style={{ paddingLeft: 0, paddingRight: 0 }}>
        <button className="btn btn-primary" disabled={finalizando} onClick={handleFinalizar}>
          {finalizando ? 'Finalizando...' : 'Finalizar recebimento'}
        </button>
      </div>
      <p className="field-hint">
        Ao finalizar, os itens marcados como recebidos entram no estoque e o pedido sai desta lista.
      </p>
    </div>
  )
}

async function abrirEspelho(path: string) {
  try {
    window.open(await espelhoUrl(path), '_blank', 'noreferrer')
  } catch {
    window.alert('Não foi possível abrir o espelho.')
  }
}

function ItemConferencia({ item }: { item: PedidoCompraItemRow }) {
  const [recebido, setRecebido] = useState(item.recebido)
  const [quantidade, setQuantidade] = useState(
    item.quantidade_recebida != null ? String(item.quantidade_recebida) : String(item.quantidade),
  )
  const [observacao, setObservacao] = useState(item.observacao ?? '')
  const [qualidade, setQualidade] = useState(item.qualidade)
  const [erro, setErro] = useState(false)

  const qtdNum = Number(quantidade)
  const divergente = recebido && qtdNum > 0 && qtdNum !== item.quantidade

  async function salvar(patch: Parameters<typeof conferirItem>[1]) {
    try {
      setErro(false)
      await conferirItem(item.id, patch)
    } catch {
      setErro(true)
    }
  }

  return (
    <div className={`manage-row ${divergente ? 'content-row-critico' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="checkbox"
          checked={recebido}
          onChange={(e) => {
            setRecebido(e.target.checked)
            void salvar({ recebido: e.target.checked })
          }}
        />
        <strong>{item.produto}</strong>
        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
          · {item.categoria} · pedido: {item.quantidade} {item.unidade}
        </span>
      </label>

      {recebido && (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>Qualidade</strong>
          {(
            [
              ['ok', '✔ Conforme'],
              ['problema', '⚠ Com problema'],
            ] as const
          ).map(([valor, rotulo]) => (
            <label key={valor} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="radio"
                name={`qualidade-${item.id}`}
                checked={qualidade === valor}
                onChange={() => {
                  setQualidade(valor)
                  void salvar({ qualidade: valor })
                }}
              />
              {rotulo}
            </label>
          ))}
        </div>
      )}
      {recebido && qualidade === 'problema' && !observacao.trim() && (
        <span className="field-hint" style={{ color: 'var(--danger)' }}>Descreva o problema (validade, embalagem, temperatura…) em Observação.</span>
      )}

      {recebido && (
        <div className="field-row" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ maxWidth: 160 }}>
            <label>Quantidade recebida ({item.unidade})</label>
            <input
              type="number"
              min="0"
              step="any"
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              onBlur={() => void salvar({ quantidade_recebida: quantidade === '' ? null : Number(quantidade) })}
            />
            {divergente && <span className="field-hint" style={{ color: 'var(--danger)' }}>Diferente do pedido ({item.quantidade}).</span>}
          </div>
          <div className="field" style={{ flex: 1, minWidth: 180 }}>
            <label>Observação {qualidade === 'problema' ? '(descreva o problema)' : '(se veio fora do padrão)'}</label>
            <input value={observacao} onChange={(e) => setObservacao(e.target.value)} onBlur={() => void salvar({ observacao: observacao.trim() || null })} />
          </div>
        </div>
      )}
      {erro && <span className="field-hint" style={{ color: 'var(--danger)' }}>Não salvou — verifique a conexão.</span>}
    </div>
  )
}
