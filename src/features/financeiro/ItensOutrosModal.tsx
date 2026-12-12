import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { confirmar } from '../../store/confirmStore'
import { ESTOQUE_ITENS_KEY, ESTOQUE_MOVIMENTOS_KEY } from '../estoque/useEstoque'
import { formatQuantidade } from './cmvHelpers'
import { explicarErro } from './explicarErro'
import { itensSemVinculo } from './itensOutros'
import { fatorDeConversao, fatorPorUnidades, normalizarTexto, quantidadeNoEstoque, unidadeDoProdutoNovo } from './notaHelpers'
import { criarProdutosOutros, NOTA_MAPEAMENTOS_KEY, vincularProdutoOutros } from './useNotaFiscal'
import { ProdutoNotaPicker } from './ProdutoNotaPicker'
import type { ContaPagarRow, EstoqueItemRow } from '../../types/database'

// Produtos criados em "Outros" a partir das notas, para vincular aos de verdade.
export function ItensOutrosModal({
  contas,
  estoque,
  onClose,
  onVinculado,
}: {
  contas: ContaPagarRow[]
  estoque: EstoqueItemRow[]
  onClose: () => void
  onVinculado: () => Promise<void>
}) {
  const queryClient = useQueryClient()
  const outros = useMemo(() => estoque.filter((e) => e.categoria === 'Outros').sort((a, b) => a.title.localeCompare(b.title)), [estoque])
  const destinos = useMemo(() => estoque.filter((e) => e.categoria !== 'Outros'), [estoque])
  const antigos = useMemo(() => itensSemVinculo(contas, new Set(estoque.map((e) => e.id))), [contas, estoque])

  const [escolhendo, setEscolhendo] = useState<EstoqueItemRow | null>(null)
  const [escolha, setEscolha] = useState<{ origem: EstoqueItemRow; destino: EstoqueItemRow } | null>(null)
  const [qtd, setQtd] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  function escolher(origem: EstoqueItemRow, destino: EstoqueItemRow | null) {
    setEscolhendo(null)
    if (!destino) return
    const fator = fatorPorUnidades(origem.unidade, destino) ?? 1
    setEscolha({ origem, destino })
    setQtd(String(quantidadeNoEstoque(origem.quantidade, fator)).replace('.', ','))
    setErro(null)
  }

  async function executar(acao: () => Promise<void>, mensagem: string) {
    setSalvando(true)
    setErro(null)
    try {
      await acao()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ESTOQUE_ITENS_KEY }),
        queryClient.invalidateQueries({ queryKey: ESTOQUE_MOVIMENTOS_KEY }),
        queryClient.invalidateQueries({ queryKey: NOTA_MAPEAMENTOS_KEY }),
        onVinculado(),
      ])
      setEscolha(null)
    } catch (err) {
      setErro(explicarErro(err, mensagem))
    } finally {
      setSalvando(false)
    }
  }

  async function vincular() {
    if (!escolha) return
    const { origem, destino } = escolha
    const quantidade = Number(qtd.replace(',', '.')) || 0
    if (origem.quantidade > 0 && !(quantidade > 0)) return setErro('Informe a quantidade que passa para o produto.')
    if (destino.unidade === 'Unidade' && !Number.isInteger(quantidade)) {
      return setErro(`"${destino.title}" é contado em unidades: informe um número inteiro.`)
    }
    const fator = fatorDeConversao(origem.quantidade, quantidade) ?? fatorPorUnidades(origem.unidade, destino) ?? 1
    await executar(() => vincularProdutoOutros(origem.id, destino.id, quantidade, fator), 'Não foi possível vincular')
  }

  async function criarAntigos() {
    if (!(await confirmar(`Criar ${antigos.length} produto(s) em "Outros" a partir das notas antigas? Eles entram com saldo zero.`))) return
    await executar(
      () =>
        criarProdutosOutros(
          antigos.map((g) => ({
            titulo: g.descricao,
            unidade: unidadeDoProdutoNovo(g.unidade, g.quantidade),
            fornecedor_chave: g.fornecedorChave,
            descricao_norm: normalizarTexto(g.descricao),
            linhas: g.linhas,
          })),
        ),
      'Não foi possível criar os produtos',
    )
  }

  return (
    <>
      <div className="modal-overlay">
        <div className="modal modal-wide">
          <div className="modal-header">
            <h3>Outros (a vincular)</h3>
            <button className="modal-close" onClick={onClose}>
              ✕
            </button>
          </div>
          <div className="modal-body">
            <p className="page-subtitle" style={{ marginBottom: 12 }}>
              Produtos criados em "Outros" no estoque a partir das notas. Ao vincular a um produto, o saldo passa para ele e as próximas notas já
              vêm vinculadas.
            </p>
            {antigos.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={criarAntigos} disabled={salvando}>
                Criar no estoque {antigos.length} item(ns) de notas antigas
              </button>
            )}
            {erro && !escolha && <p className="login-error">{erro}</p>}
            {outros.length === 0 && antigos.length === 0 && <div className="empty-state">Nenhum produto em Outros.</div>}
            <div className="manage-list" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              {outros.map((o) => (
                <div className="manage-row" key={o.id} style={{ display: 'block' }}>
                  <strong>{o.title}</strong>
                  <span className="field-hint">
                    Saldo: {formatQuantidade(o.quantidade)} {o.unidade.toLowerCase()}
                  </span>
                  {escolha?.origem.id !== o.id ? (
                    <button type="button" className="btn btn-ghost" style={{ marginTop: 6 }} onClick={() => setEscolhendo(o)}>
                      Vincular a um produto
                    </button>
                  ) : (
                    <div style={{ marginTop: 8 }}>
                      <p>
                        Vincular a <strong>{escolha.destino.title}</strong>
                        {escolha.destino.marca ? ` · ${escolha.destino.marca}` : ''}
                      </p>
                      {o.quantidade > 0 && (
                        <div className="field">
                          <label>Quantidade que passa ({escolha.destino.unidade.toLowerCase()})</label>
                          <input inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} style={{ maxWidth: 120 }} />
                        </div>
                      )}
                      {erro && <p className="login-error">{erro}</p>}
                      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <button type="button" className="btn btn-primary" onClick={vincular} disabled={salvando}>
                          {salvando ? 'Salvando...' : 'Confirmar vínculo'}
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => setEscolha(null)} disabled={salvando}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {escolhendo && (
        <ProdutoNotaPicker
          descricaoNota={escolhendo.title}
          produtos={destinos}
          selecionadoId={null}
          onEscolher={(p) => escolher(escolhendo, p)}
          onClose={() => setEscolhendo(null)}
        />
      )}
    </>
  )
}
