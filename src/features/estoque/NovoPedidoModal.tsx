import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isoDate } from '../../lib/date'
import { explicarErro } from '../financeiro/explicarErro'
import { CategoriaFiltroSelect } from './CategoriaFiltroSelect'
import { ESTOQUE_CATEGORIAS } from './estoqueConstants'
import { nomeComMarca, ordenarPorTitulo } from './estoqueHelpers'
import { itemNoSetor } from './setoresProduto'
import { useEstoqueItens } from './useEstoque'
import { useFiltroCategoria } from './useFiltroCategoria'
import { PEDIDOS_COMPRA_KEY, criarPedidoCompra, uploadEspelho, type NovoPedidoItem } from './usePedidosCompra'
import type { EstoqueCategoria, EstoqueItemRow } from '../../types/database'

interface LinhaForm {
  id: string
  setor: EstoqueCategoria
  produtoTexto: string
  quantidade: string
}

function novaLinha(setor: EstoqueCategoria): LinhaForm {
  return { id: crypto.randomUUID(), setor, produtoTexto: '', quantidade: '' }
}

// Pedido feito direto, sem passar por cotação. Vai para "Receber Mercadoria".
// Só Administrador e Gestor Geral. `iniciais` = itens já marcados na Lista.
export function NovoPedidoModal({
  iniciais,
  onClose,
}: {
  iniciais: { item: EstoqueItemRow; quantidade: number | null }[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { data: itens } = useEstoqueItens()

  const [fornecedor, setFornecedor] = useState('')
  const [dataEntrega, setDataEntrega] = useState(isoDate(new Date()))
  const [horaEntrega, setHoraEntrega] = useState('')
  const [espelhoFile, setEspelhoFile] = useState<File | null>(null)
  const [observacoes, setObservacoes] = useState('')
  const [linhas, setLinhas] = useState<LinhaForm[]>(() =>
    iniciais.length === 0
      ? [novaLinha('Bar')]
      : iniciais.map(({ item, quantidade }) => ({
          ...novaLinha(item.categoria),
          produtoTexto: nomeComMarca(item),
          quantidade: quantidade ? String(quantidade) : '',
        })),
  )
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const todosItens = useMemo(() => itens ?? [], [itens])
  const { filtrados: itensDaCategoria, filtro } = useFiltroCategoria(todosItens)
  const idsDaCategoria = new Set(itensDaCategoria.map((it) => it.id))

  const itensPorSetor = useMemo(() => {
    const map = new Map<EstoqueCategoria, EstoqueItemRow[]>()
    ESTOQUE_CATEGORIAS.forEach((s) => map.set(s, ordenarPorTitulo((itens ?? []).filter((it) => itemNoSetor(it, s)))))
    return map
  }, [itens])

  function resolverItem(linha: LinhaForm) {
    return (itensPorSetor.get(linha.setor) ?? []).find(
      (it) => nomeComMarca(it).toLowerCase() === linha.produtoTexto.trim().toLowerCase(),
    )
  }

  const linhasValidas: NovoPedidoItem[] = linhas
    .map((l) => {
      const item = resolverItem(l)
      const qtd = Number(l.quantidade)
      if (!item || !(qtd > 0)) return null
      return { estoqueItemId: item.id, produto: nomeComMarca(item), categoria: item.categoria, unidade: item.unidade, quantidade: qtd }
    })
    .filter((x): x is NovoPedidoItem => x !== null)

  const isValid = !!fornecedor.trim() && !!dataEntrega && linhasValidas.length > 0 && linhasValidas.length === linhas.length

  function setLinha(id: string, patch: Partial<LinhaForm>) {
    setLinhas((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!isValid) return
    setError(null)
    setSubmitting(true)
    try {
      const espelhoPath = espelhoFile ? await uploadEspelho(espelhoFile) : null
      await criarPedidoCompra({
        fornecedor,
        dataEntrega,
        horaEntrega: horaEntrega || null,
        espelhoUrl: espelhoPath,
        observacoes: observacoes.trim() || null,
        itens: linhasValidas,
      })
      await queryClient.invalidateQueries({ queryKey: PEDIDOS_COMPRA_KEY })
      onClose()
    } catch (err) {
      setError(explicarErro(err, 'Não foi possível registrar o pedido'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>Novo pedido sem cotação</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <form className="modal-body" onSubmit={handleSubmit}>
        <div className="field-row">
          <div className="field" style={{ flex: 2 }}>
            <label>Fornecedor *</label>
            <input value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} required />
          </div>
          <div className="field">
            <label>Data de entrega *</label>
            <input type="date" value={dataEntrega} onChange={(e) => setDataEntrega(e.target.value)} required />
          </div>
          <div className="field">
            <label>Hora de entrega</label>
            <input type="time" value={horaEntrega} onChange={(e) => setHoraEntrega(e.target.value)} />
          </div>
        </div>

        <label className="section-label" style={{ marginTop: 8 }}>
          Itens
        </label>
        <CategoriaFiltroSelect {...filtro} style={{ maxWidth: 260 }} />
        {linhas.map((linha) => {
          const opcoes = itensPorSetor.get(linha.setor) ?? []
          const item = resolverItem(linha)
          return (
            <div className="field-row" key={linha.id} style={{ alignItems: 'flex-end' }}>
              <div className="field" style={{ maxWidth: 150 }}>
                <label>Setor</label>
                <select
                  value={linha.setor}
                  onChange={(e) => setLinha(linha.id, { setor: e.target.value as EstoqueCategoria, produtoTexto: '' })}
                >
                  {ESTOQUE_CATEGORIAS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ flex: 2 }}>
                <label>Produto</label>
                <input
                  value={linha.produtoTexto}
                  onChange={(e) => setLinha(linha.id, { produtoTexto: e.target.value })}
                  list={`pedido-prod-${linha.id}`}
                  placeholder="Digite pra buscar..."
                />
                <datalist id={`pedido-prod-${linha.id}`}>
                  {opcoes.filter((it) => idsDaCategoria.has(it.id)).map((it) => (
                    <option key={it.id} value={nomeComMarca(it)} />
                  ))}
                </datalist>
                {linha.produtoTexto.trim() && !item && (
                  <span className="field-hint">Nenhum produto cadastrado com esse nome em {linha.setor}.</span>
                )}
              </div>
              <div className="field" style={{ maxWidth: 120 }}>
                <label>Qtd {item ? `(${item.unidade})` : ''}</label>
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  value={linha.quantidade}
                  onChange={(e) => setLinha(linha.id, { quantidade: e.target.value })}
                />
              </div>
              <button
                type="button"
                className="icon-btn danger"
                title="Remover item"
                disabled={linhas.length === 1}
                onClick={() => setLinhas((prev) => prev.filter((l) => l.id !== linha.id))}
                style={{ marginBottom: 2 }}
              >
                ✕
              </button>
            </div>
          )
        })}
        <button
          type="button"
          className="btn btn-ghost"
          style={{ marginTop: 4 }}
          onClick={() => setLinhas((prev) => [...prev, novaLinha(prev[prev.length - 1]?.setor ?? 'Bar')])}
        >
          + Adicionar item
        </button>

        <div className="field" style={{ marginTop: 12 }}>
          <label>Espelho (foto ou PDF, se já tiver)</label>
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setEspelhoFile(e.target.files?.[0] ?? null)} />
        </div>

        <div className="field">
          <label>Observações</label>
          <textarea rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
        </div>

        {error && <p className="login-error">{error}</p>}
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={!isValid || submitting}>
              {submitting ? 'Registrando...' : 'Registrar pedido'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
