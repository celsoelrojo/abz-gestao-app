import { useMemo, useState } from 'react'
import { isFullAdmin, useAuthStore } from '../../store/authStore'
import { SetorFiltroSelect } from '../../components/SetorFiltroSelect'
import { CotacaoEditor } from '../estoque/CotacaoEditor'
import { itemDeCotacao, novaCotacaoVazia, tituloPadrao, type CotacaoEstado } from '../estoque/cotacaoHelpers'
import { visibleCategorias } from '../estoque/estoqueAccess'
import { agruparPorCampo, estoqueQuantidadeLabel, nomeComMarca, ordenarPorTitulo, precisaComprar, sugestaoCompra } from '../estoque/estoqueHelpers'
import { useEstoqueItens } from '../estoque/useEstoque'
import { EnviarCotacaoModal } from './EnviarCotacaoModal'
import { FILTRO_SEM_FORNECEDOR, itemPassaNoFiltroFornecedor, nomesDosFornecedores, type NecessidadeItem } from './fornecedorHelpers'
import { useFornecedores } from './useFornecedores'
import type { EstoqueCategoria } from '../../types/database'

// 100% derivada do saldo médio configurado — nunca escreve no Estoque Atual,
// só reflete o saldo até uma entrada real ser registrada em "Dar Entrada no
// Estoque" (mesmo comportamento do protótipo — não existe "marcar como
// comprado" nem cadastro manual de item nesta lista). Administração marca os
// produtos e abre uma cotação com eles ("Cotar selecionados").
export function ListaComprasTab() {
  const profile = useAuthStore((s) => s.profile)
  const podeCotar = isFullAdmin(profile)
  const setores = visibleCategorias(profile)
  const { data: itens, isLoading } = useEstoqueItens()
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [cotacao, setCotacao] = useState<CotacaoEstado | null>(null)
  const [filtroSetor, setFiltroSetor] = useState<EstoqueCategoria | 'Todos'>('Todos')
  const [filtroFornecedor, setFiltroFornecedor] = useState('Todos')
  const [enviando, setEnviando] = useState(false)
  const { data: fornecedoresData } = useFornecedores()
  const fornecedores = useMemo(() => fornecedoresData ?? [], [fornecedoresData])

  const sugeridos = useMemo(
    () =>
      (itens ?? []).filter(
        (it) =>
          setores.includes(it.categoria) &&
          (filtroSetor === 'Todos' || it.categoria === filtroSetor) &&
          precisaComprar(it) &&
          itemPassaNoFiltroFornecedor(it.id, filtroFornecedor, fornecedores),
      ),
    [itens, setores, filtroSetor, filtroFornecedor, fornecedores],
  )
  const grupos = useMemo(() => agruparPorCampo(sugeridos, (it) => it.produto_categoria, 'Sem categoria'), [sugeridos])

  if (isLoading) return <div className="empty-state">Carregando…</div>

  function alternar(id: string) {
    setSelecionados((s) => {
      const novo = new Set(s)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

  function cotarSelecionados() {
    const escolhidos = sugeridos.filter((it) => selecionados.has(it.id))
    setCotacao({ ...novaCotacaoVazia(), titulo: tituloPadrao(), itens: escolhidos.map((it) => itemDeCotacao(it, sugestaoCompra(it))) })
  }

  // Mensagem de cotação: os marcados; sem marcação, tudo o que está na lista.
  const paraEnviar: NecessidadeItem[] = (selecionados.size > 0 ? sugeridos.filter((it) => selecionados.has(it.id)) : sugeridos).map((it) => ({
    id: it.id,
    title: nomeComMarca(it),
    unidade: it.unidade,
    quantidade: sugestaoCompra(it),
  }))

  const todosMarcados = sugeridos.length > 0 && sugeridos.every((it) => selecionados.has(it.id))

  return (
    <div>
      <h3 className="page-title" style={{ marginBottom: 16 }}>
        Lista de Compras
      </h3>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {setores.length > 1 && <SetorFiltroSelect value={filtroSetor} onChange={setFiltroSetor} setores={setores} />}
        {fornecedores.length > 0 && (
          <div className="field" style={{ maxWidth: 260, marginBottom: 16 }}>
            <label>Fornecedor</label>
            <select value={filtroFornecedor} onChange={(e) => setFiltroFornecedor(e.target.value)}>
              <option value="Todos">Todos</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
              <option value={FILTRO_SEM_FORNECEDOR}>Sem fornecedor</option>
            </select>
          </div>
        )}
      </div>
      {podeCotar && sugeridos.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setSelecionados(todosMarcados ? new Set() : new Set(sugeridos.map((it) => it.id)))}>
            {todosMarcados ? 'Limpar seleção' : 'Selecionar todos'}
          </button>
          <button type="button" className="btn btn-primary" disabled={selecionados.size === 0} onClick={cotarSelecionados}>
            Cotar selecionados ({selecionados.size})
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setEnviando(true)}>
            Enviar aos fornecedores ({paraEnviar.length})
          </button>
        </div>
      )}
      {grupos.length === 0 && <div className="empty-state">Nenhum produto abaixo do estoque médio configurado.</div>}
      {grupos.map((grupo) => (
        <div key={grupo.chave} style={{ marginBottom: 20 }}>
          <h4 className="section-label">{grupo.chave}</h4>
          <div className="manage-list">
            {ordenarPorTitulo(grupo.itens).map((item) => {
              const sugestao = sugestaoCompra(item)
              return (
                <div className="manage-row" key={item.id}>
                  {podeCotar && (
                    <input type="checkbox" checked={selecionados.has(item.id)} onChange={() => alternar(item.id)} aria-label={`Cotar ${nomeComMarca(item)}`} />
                  )}
                  <div className="manage-row-info">
                    <strong>{nomeComMarca(item)}</strong>
                    <span>
                      Atual: {estoqueQuantidadeLabel(item.quantidade, item.unidade)} · Médio:{' '}
                      {estoqueQuantidadeLabel(Number(item.medio), item.unidade)} · Sugestão de compra (80% do máximo):{' '}
                      {sugestao == null ? 'configure o estoque máximo' : estoqueQuantidadeLabel(sugestao, item.unidade)}
                    </span>
                    {fornecedores.length > 0 && (
                      <span style={{ display: 'block' }}>{nomesDosFornecedores(item.id, fornecedores) || 'Sem fornecedor cadastrado'}</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {cotacao && <CotacaoEditor inicial={cotacao} onClose={() => setCotacao(null)} />}
      {enviando && <EnviarCotacaoModal itens={paraEnviar} fornecedores={fornecedores} onClose={() => setEnviando(false)} />}
    </div>
  )
}
