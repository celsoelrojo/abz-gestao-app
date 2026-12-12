import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { confirmar } from '../../store/confirmStore'
import { mensagemDeErro } from '../../lib/mensagemDeErro'
import { formatarWhatsapp, mascaraTelefone, normalizarWhatsapp } from '../reservas/whatsapp'
import { nomeComMarca, ordenarPorTitulo } from '../estoque/estoqueHelpers'
import { useEstoqueItens } from '../estoque/useEstoque'
import { FORNECEDORES_KEY, excluirFornecedor, salvarFornecedor, useFornecedores } from './useFornecedores'
import type { FornecedorComProdutos } from './fornecedorHelpers'
import type { EstoqueItemRow } from '../../types/database'
import { CategoriaFiltroSelect } from '../estoque/CategoriaFiltroSelect'
import { useFiltroCategoria } from '../estoque/useFiltroCategoria'

const rotuloProduto = (it: Pick<EstoqueItemRow, 'title' | 'marca' | 'categoria'>) => `${nomeComMarca(it)} (${it.categoria})`

// Cadastro de fornecedores: nome, telefone, pessoa responsável e os produtos do
// estoque que cada um vende. Só a Administração cadastra (a tela de Compras já
// restringe o acesso).
export function FornecedoresTab() {
  const queryClient = useQueryClient()
  const { data: fornecedores, isLoading, error } = useFornecedores()
  const [editando, setEditando] = useState<FornecedorComProdutos | 'novo' | null>(null)

  async function excluir(f: FornecedorComProdutos) {
    if (!(await confirmar(`Excluir o fornecedor "${f.nome}"? Cotações e pedidos já feitos continuam.`))) return
    try {
      await excluirFornecedor(f.id)
      await queryClient.invalidateQueries({ queryKey: FORNECEDORES_KEY })
    } catch (err) {
      window.alert(mensagemDeErro(err, 'Não foi possível excluir.'))
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <h3 className="page-title" style={{ margin: 0 }}>
          Fornecedores
        </h3>
        <button type="button" className="btn btn-primary" onClick={() => setEditando('novo')}>
          + Novo fornecedor
        </button>
      </div>

      {isLoading && <div className="empty-state">Carregando…</div>}
      {error && <p className="login-error">Não foi possível carregar os fornecedores.</p>}
      {!isLoading && (fornecedores ?? []).length === 0 && <div className="empty-state">Nenhum fornecedor cadastrado.</div>}

      <div className="manage-list">
        {(fornecedores ?? []).map((f) => (
          <div className="manage-row" key={f.id}>
            <div className="manage-row-info">
              <strong>{f.nome}</strong>
              <span>
                {f.responsavel ? `${f.responsavel} · ` : ''}
                {f.telefone ? formatarWhatsapp(f.telefone) : 'sem telefone'} · {f.fornecedor_produtos.length}{' '}
                {f.fornecedor_produtos.length === 1 ? 'produto' : 'produtos'}
              </span>
            </div>
            <div className="manage-row-actions">
              <button className="btn btn-ghost" onClick={() => setEditando(f)}>
                Editar
              </button>
              <button className="icon-btn" title="Excluir" onClick={() => excluir(f)}>
                🗑
              </button>
            </div>
          </div>
        ))}
      </div>

      {editando && (
        <FornecedorFormModal
          fornecedor={editando === 'novo' ? null : editando}
          existentes={fornecedores ?? []}
          onClose={() => setEditando(null)}
          onSaved={async () => {
            setEditando(null)
            await queryClient.invalidateQueries({ queryKey: FORNECEDORES_KEY })
          }}
        />
      )}
    </div>
  )
}

function FornecedorFormModal({
  fornecedor,
  existentes,
  onClose,
  onSaved,
}: {
  fornecedor: FornecedorComProdutos | null
  existentes: FornecedorComProdutos[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { data: itens } = useEstoqueItens()
  const [nome, setNome] = useState(fornecedor?.nome ?? '')
  const [telefone, setTelefone] = useState(formatarWhatsapp(fornecedor?.telefone ?? null))
  const [responsavel, setResponsavel] = useState(fornecedor?.responsavel ?? '')
  const [produtoIds, setProdutoIds] = useState<string[]>(fornecedor?.fornecedor_produtos.map((p) => p.estoque_item_id) ?? [])
  const [busca, setBusca] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const todos = useMemo(() => ordenarPorTitulo(itens ?? []), [itens])
  const porId = useMemo(() => new Map(todos.map((it) => [it.id, it])), [todos])
  const disponiveis = useMemo(() => todos.filter((it) => !produtoIds.includes(it.id)), [todos, produtoIds])

  const { filtrados: daCategoria, filtro } = useFiltroCategoria(disponiveis)

  // Texto da lista bate exato com um produto -> adiciona na hora (escolher da
  // lista ou digitar o nome inteiro dá no mesmo).
  function aoDigitar(texto: string) {
    const achado = disponiveis.find((it) => rotuloProduto(it).toLowerCase() === texto.trim().toLowerCase())
    if (achado) {
      setProdutoIds((ids) => [...ids, achado.id])
      setBusca('')
      return
    }
    setBusca(texto)
  }

  const telefoneInvalido = telefone.trim() !== '' && normalizarWhatsapp(telefone) == null
  const nomeRepetido = existentes.some((f) => f.id !== fornecedor?.id && f.nome.trim().toLowerCase() === nome.trim().toLowerCase())
  const valido = nome.trim() !== '' && !telefoneInvalido && !nomeRepetido

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!valido) return
    setErro(null)
    setSalvando(true)
    try {
      await salvarFornecedor({ id: fornecedor?.id ?? null, nome, telefone, responsavel, produtoIds })
      await onSaved()
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível salvar o fornecedor.'))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>{fornecedor ? 'Editar fornecedor' : 'Novo fornecedor'}</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="field">
            <label>Nome *</label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} autoFocus required />
            {nomeRepetido && <span className="field-hint" style={{ color: 'var(--danger)' }}>Já existe um fornecedor com esse nome.</span>}
          </div>
          <div className="field-row">
            <div className="field">
              <label>Telefone (WhatsApp)</label>
              <input value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} type="tel" inputMode="tel" placeholder="(79)99999-9999" />
              {telefoneInvalido && <span className="field-hint" style={{ color: 'var(--danger)' }}>Informe o DDD e o número.</span>}
            </div>
            <div className="field">
              <label>Pessoa responsável</label>
              <input value={responsavel} onChange={(e) => setResponsavel(e.target.value)} maxLength={80} />
            </div>
          </div>

          <CategoriaFiltroSelect {...filtro} />
          <div className="field">
            <label>Produtos vendidos ({produtoIds.length})</label>
            <input
              value={busca}
              onChange={(e) => aoDigitar(e.target.value)}
              list="fornecedor-produtos-list"
              placeholder="Digite ou escolha um produto do estoque…"
            />
            <datalist id="fornecedor-produtos-list">
              {daCategoria.map((it) => (
                <option key={it.id} value={rotuloProduto(it)} />
              ))}
            </datalist>
            {busca.trim() && !disponiveis.some((it) => rotuloProduto(it).toLowerCase().includes(busca.trim().toLowerCase())) && (
              <span className="field-hint">Nenhum produto do estoque com esse nome.</span>
            )}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {produtoIds.map((id) => {
                const it = porId.get(id)
                return (
                  <span key={id} className="badge-status badge-status-pendente" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', textTransform: 'none' }}>
                    {it ? rotuloProduto(it) : 'Produto removido'}
                    <button
                      type="button"
                      aria-label={`Remover ${it ? nomeComMarca(it) : 'produto'}`}
                      onClick={() => setProdutoIds((ids) => ids.filter((x) => x !== id))}
                      style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
                    >
                      ✕
                    </button>
                  </span>
                )
              })}
            </div>
          </div>

          {erro && <p className="login-error">{erro}</p>}
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={!valido || salvando}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
