import { itemNoSetor, itemVisivelPara } from '../estoque/setoresProduto'
import { useMemo, useState } from 'react'
import { isFullAdmin, useAuthStore } from '../../store/authStore'
import { SetorFiltroSelect } from '../../components/SetorFiltroSelect'
import { CotacaoEditor } from '../estoque/CotacaoEditor'
import { itemDeCotacao, novaCotacaoVazia, tituloPadrao, type CotacaoEstado } from '../estoque/cotacaoHelpers'
import { visibleCategorias } from '../estoque/estoqueAccess'
import { agruparPorCampo, estoqueQuantidadeLabel, nomeComMarca, ordenarPorTitulo } from '../estoque/estoqueHelpers'
import { useFichasProducao } from '../fichas/useFichasProducao'
import { calcularNecessidade } from './necessidadeCompra'
import { useEstoqueItens } from '../estoque/useEstoque'
import { EnviarCotacaoModal } from './EnviarCotacaoModal'
import { FILTRO_SEM_FORNECEDOR, itemPassaNoFiltroFornecedor, nomesDosFornecedores, type NecessidadeItem } from './fornecedorHelpers'
import { useFornecedores } from './useFornecedores'
import type { EstoqueCategoria } from '../../types/database'
import { CotacoesTab } from '../estoque/CotacoesTab'
import { NovoPedidoModal } from '../estoque/NovoPedidoModal'
import { CategoriaFiltroSelect } from '../estoque/CategoriaFiltroSelect'
import { useFiltroCategoria } from '../estoque/useFiltroCategoria'

// Produto feito na casa (Remanufaturado com ficha de produção) não entra para
// compra: entram os ingredientes da ficha, na quantidade que leva o produto ao
// estoque ideal (ver necessidadeCompra.ts); o produto aparece em "Produzir".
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
  const [pedindo, setPedindo] = useState(false)
  const { data: fornecedoresData } = useFornecedores()
  const fornecedores = useMemo(() => fornecedoresData ?? [], [fornecedoresData])

  const { data: fichas } = useFichasProducao()
  const necessidade = useMemo(() => calcularNecessidade(itens ?? [], fichas ?? []), [itens, fichas])
  const noSetor = (it: Parameters<typeof itemNoSetor>[0]) => itemVisivelPara(it, setores) && (filtroSetor === 'Todos' || itemNoSetor(it, filtroSetor))
  const compraPorId = useMemo(() => new Map(necessidade.comprar.map((c) => [c.item.id, c])), [necessidade])
  const motivoSemFicha = useMemo(() => new Map(necessidade.semFicha.map((s) => [s.item.id, s.motivo])), [necessidade])
  const quantidadeDe = (id: string) => compraPorId.get(id)?.quantidade ?? null

  const doFiltro = (itens ?? []).filter(
    (it) => compraPorId.has(it.id) && noSetor(it) && itemPassaNoFiltroFornecedor(it.id, filtroFornecedor, fornecedores),
  )
  // A categoria só filtra o que aparece: o que já foi marcado em outra continua marcado.
  const { filtrados: sugeridos, filtro } = useFiltroCategoria(doFiltro)
  const marcados = doFiltro.filter((it) => selecionados.has(it.id))
  const aProduzir = necessidade.produzir.filter((p) => noSetor(p.item))
  const grupos = agruparPorCampo(sugeridos, (it) => it.produto_categoria, 'Sem categoria')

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
    setCotacao({ ...novaCotacaoVazia(), titulo: tituloPadrao(), itens: marcados.map((it) => itemDeCotacao(it, quantidadeDe(it.id))) })
  }

  // Mensagem de cotação: os marcados; sem marcação, tudo o que está na lista.
  const paraEnviar: NecessidadeItem[] = (marcados.length > 0 ? marcados : sugeridos).map((it) => ({
    id: it.id,
    title: nomeComMarca(it),
    unidade: it.unidade,
    quantidade: quantidadeDe(it.id),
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
        <CategoriaFiltroSelect {...filtro} style={{ maxWidth: 260, marginBottom: 16 }} />
      </div>
      {podeCotar && (sugeridos.length > 0 || marcados.length > 0) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() =>
              setSelecionados((s) => {
                const novo = new Set(s)
                sugeridos.forEach((it) => (todosMarcados ? novo.delete(it.id) : novo.add(it.id)))
                return novo
              })
            }>
            {todosMarcados ? 'Limpar seleção' : 'Selecionar todos'}
          </button>
          <button type="button" className="btn btn-primary" disabled={marcados.length === 0} onClick={cotarSelecionados}>
            Cotar selecionados ({marcados.length})
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setEnviando(true)}>
            Enviar aos fornecedores ({paraEnviar.length})
          </button>
        </div>
      )}
      {podeCotar && (
        <button type="button" className="btn btn-primary" style={{ marginBottom: 16 }} onClick={() => setPedindo(true)}>
          {marcados.length > 0 ? `Pedir os marcados sem cotação (${marcados.length})` : 'Novo pedido sem cotação'}
        </button>
      )}
      {aProduzir.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <h4 className="section-label">Produzir na casa ({aProduzir.length})</h4>
          <p className="field-hint">Estes produtos não se compram: os ingredientes de cada ficha já estão somados na lista abaixo.</p>
          <div className="manage-list">
            {aProduzir.map((p) => (
              <div className="manage-row" key={p.item.id}>
                <div className="manage-row-info">
                  <strong>{nomeComMarca(p.item)}</strong>
                  <span>
                    Atual: {estoqueQuantidadeLabel(Number(p.item.quantidade), p.item.unidade)} · Produzir:{' '}
                    {estoqueQuantidadeLabel(p.quantidade, p.item.unidade)} ({String(Number((p.quantidade / Number(p.ficha.qtd_lote_padrao)).toFixed(2))).replace('.', ',')}{' '}
                    receita) · Ficha: {p.ficha.nome}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {grupos.length === 0 && <div className="empty-state">Nada a comprar: nenhum produto abaixo do estoque médio configurado.</div>}
      {grupos.map((grupo) => (
        <div key={grupo.chave} style={{ marginBottom: 20 }}>
          <h4 className="section-label">{grupo.chave}</h4>
          <div className="manage-list">
            {ordenarPorTitulo(grupo.itens).map((item) => {
              const compra = compraPorId.get(item.id)!
              const semFicha = motivoSemFicha.get(item.id)
              return (
                <div className="manage-row" key={item.id}>
                  {podeCotar && (
                    <input type="checkbox" checked={selecionados.has(item.id)} onChange={() => alternar(item.id)} aria-label={`Cotar ${nomeComMarca(item)}`} />
                  )}
                  <div className="manage-row-info">
                    <strong>{nomeComMarca(item)}</strong>
                    <span>
                      Atual: {estoqueQuantidadeLabel(Number(item.quantidade), item.unidade)}
                      {item.medio != null ? ` · Médio: ${estoqueQuantidadeLabel(Number(item.medio), item.unidade)}` : ''} · Comprar:{' '}
                      <strong>{estoqueQuantidadeLabel(compra.quantidade, item.unidade)}</strong>
                    </span>
                    {compra.origens.length > 0 && (
                      <span style={{ display: 'block' }}>
                        Para produzir: {compra.origens.map((o) => `${o.produto} (${estoqueQuantidadeLabel(o.quantidade, item.unidade)})`).join(', ')}
                        {compra.proprio ? ' + reposição do próprio estoque' : ''}
                      </span>
                    )}
                    {semFicha && (
                      <span style={{ display: 'block', color: 'var(--danger)' }}>
                        Feito na casa, mas {semFicha} — por isso aparece para compra. Ligue a ficha em Fichas de Produção.
                      </span>
                    )}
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

      {podeCotar && (
        <div style={{ marginTop: 32 }}>
          <CotacoesTab />
        </div>
      )}

      {pedindo && (
        <NovoPedidoModal iniciais={marcados.map((item) => ({ item, quantidade: quantidadeDe(item.id) }))} onClose={() => setPedindo(false)} />
      )}
      {cotacao && <CotacaoEditor inicial={cotacao} onClose={() => setCotacao(null)} />}
      {enviando && <EnviarCotacaoModal itens={paraEnviar} fornecedores={fornecedores} onClose={() => setEnviando(false)} />}
    </div>
  )
}
