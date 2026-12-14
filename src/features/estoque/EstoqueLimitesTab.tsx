import { CampoQuantidade } from './CampoQuantidade'
import { itemNoSetor, itemVisivelPara } from './setoresProduto'
import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../store/authStore'
import { SetorFiltroSelect } from '../../components/SetorFiltroSelect'
import { supabase } from '../../lib/supabaseClient'
import { visibleCategorias } from './estoqueAccess'
import { agruparPorCampo, agruparPorSetor, estoqueItemCritico, ordenarPorTitulo } from './estoqueHelpers'
import { ESTOQUE_ITENS_KEY, useEstoqueItens } from './useEstoque'
import type { EstoqueCategoria, EstoqueItemRow } from '../../types/database'
import { CategoriaFiltroSelect } from './CategoriaFiltroSelect'
import { useFiltroCategoria } from './useFiltroCategoria'

export function EstoqueLimitesTab() {
  const profile = useAuthStore((s) => s.profile)
  const setores = visibleCategorias(profile)
  const { data: itens, isLoading } = useEstoqueItens()

  const [filtroSetor, setFiltroSetor] = useState<EstoqueCategoria | 'Todos'>('Todos')
  const itensEscopo = useMemo(
    () => (itens ?? []).filter((it) => itemVisivelPara(it, setores) && (filtroSetor === 'Todos' || itemNoSetor(it, filtroSetor))),
    [itens, setores, filtroSetor],
  )
  // Pedido do usuário: separar por setor (Bar/Cozinha/Salão/Material de
  // Limpeza/Outros) — e, dentro de cada setor, seguir agrupado por categoria
  // de produto como já era. O cabeçalho de setor só aparece pra quem vê mais
  // de um setor (Administrador) — Gestor de setor só enxerga o próprio, aí
  // repetir o nível não agrega.
  const mostrarSetor = setores.length > 1 && filtroSetor === 'Todos'
  const { filtrados, filtro } = useFiltroCategoria(itensEscopo)
  const gruposSetor = useMemo(() => agruparPorSetor(filtrados), [filtrados])

  if (isLoading) return <div className="empty-state">Carregando…</div>

  return (
    <div>
      {setores.length > 1 && <SetorFiltroSelect value={filtroSetor} onChange={setFiltroSetor} setores={setores} />}
      <CategoriaFiltroSelect {...filtro} style={{ maxWidth: 260 }} />
      {gruposSetor.length === 0 && <div className="empty-state">Nenhum produto cadastrado.</div>}
      {gruposSetor.map((grupoSetor) => (
        <div key={grupoSetor.chave} style={{ marginBottom: 28 }}>
          {mostrarSetor && (
            <h3 className="section-label" style={{ fontSize: '1rem', marginBottom: 10 }}>
              {grupoSetor.chave}
            </h3>
          )}
          {agruparPorCampo(grupoSetor.itens, (it) => it.produto_categoria, 'Sem categoria').map((grupo) => (
            <div key={grupo.chave} style={{ marginBottom: 20 }}>
              <h4 className="section-label">{grupo.chave}</h4>
              <div className="manage-list">
                {ordenarPorTitulo(grupo.itens).map((item) => (
                  <LimitesRow key={item.id} item={item} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function LimitesRow({ item }: { item: EstoqueItemRow }) {
  const queryClient = useQueryClient()
  const [min, setMin] = useState(item.min?.toString() ?? '')
  const [medio, setMedio] = useState(item.medio?.toString() ?? '')
  const [max, setMax] = useState(item.max?.toString() ?? '')
  const [saving, setSaving] = useState(false)

  const dirty = min !== (item.min?.toString() ?? '') || medio !== (item.medio?.toString() ?? '') || max !== (item.max?.toString() ?? '')

  async function handleSave() {
    setSaving(true)
    try {
      const { error } = await supabase
        .from('estoque_itens')
        .update({
          min: min === '' ? null : Number(min),
          medio: medio === '' ? null : Number(medio),
          max: max === '' ? null : Number(max),
        })
        .eq('id', item.id)
      if (error) {
        window.alert(error.message)
        return
      }
      await queryClient.invalidateQueries({ queryKey: ESTOQUE_ITENS_KEY })
    } finally {
      setSaving(false)
    }
  }

  const critico = estoqueItemCritico({ min: min === '' ? null : Number(min), quantidade: item.quantidade })

  return (
    <div className={`manage-row ${critico ? 'content-row-critico' : ''}`}>
      <div className="manage-row-info">
        <strong>{item.title}</strong>
        <span>Saldo atual: {item.quantidade}</span>
        {critico && (
          <div className="account-badges">
            <span className="badge-critico">Crítico</span>
          </div>
        )}
      </div>
      <div className="field-row" style={{ flex: 2 }}>
        <div className="field">
          <label>Mínimo</label>
          <CampoQuantidade unidade={item.unidade} valor={min} onValor={setMin} min="0" step="any" />
        </div>
        <div className="field">
          <label>Médio</label>
          <CampoQuantidade unidade={item.unidade} valor={medio} onValor={setMedio} min="0" step="any" />
        </div>
        <div className="field">
          <label>Máximo</label>
          <CampoQuantidade unidade={item.unidade} valor={max} onValor={setMax} min="0" step="any" />
        </div>
        <div className="field">
          <label style={{ visibility: 'hidden' }}>Salvar</label>
          <button className="btn btn-primary" disabled={!dirty || saving} onClick={handleSave}>
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  )
}
