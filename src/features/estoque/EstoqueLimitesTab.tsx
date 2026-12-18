import { CampoQuantidade } from './CampoQuantidade'
import { itemNoSetor, itemVisivelPara } from './setoresProduto'
import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../store/authStore'
import { SetorFiltroSelect } from '../../components/SetorFiltroSelect'
import { supabase } from '../../lib/supabaseClient'
import { visibleCategorias } from './estoqueAccess'
import { agruparPorCampo, agruparPorSetor, estoqueItemCritico, ordenarPorTitulo, podeMexerEmUnidadesSoltas, saldoLegivel } from './estoqueHelpers'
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

const arred3 = (n: number) => Math.round(n * 1000) / 1000

function LimitesRow({ item }: { item: EstoqueItemRow }) {
  const queryClient = useQueryClient()
  // Pacote, caixa e fardo com "unidades por embalagem": os limites podem ser digitados em unidades.
  const upe = podeMexerEmUnidadesSoltas(item) ? Number(item.unidades_por_embalagem) : 0
  const [emUnidades, setEmUnidades] = useState(upe > 0 && item.limites_em_unidades)
  const texto = (v: number | null, un: boolean) => (v == null ? '' : un ? String(Math.round(v * upe)) : String(v))
  const [min, setMin] = useState(texto(item.min, upe > 0 && item.limites_em_unidades))
  const [medio, setMedio] = useState(texto(item.medio, upe > 0 && item.limites_em_unidades))
  const [max, setMax] = useState(texto(item.max, upe > 0 && item.limites_em_unidades))
  const [saving, setSaving] = useState(false)

  // O que vai para o banco: sempre em embalagens (como o saldo).
  const guardado = (t: string): number | null => (t === '' ? null : emUnidades ? arred3(Number(t) / upe) : Number(t))
  const dirty =
    guardado(min) !== (item.min ?? null) ||
    guardado(medio) !== (item.medio ?? null) ||
    guardado(max) !== (item.max ?? null) ||
    (upe > 0 && emUnidades !== item.limites_em_unidades)

  function trocarMedida(un: boolean) {
    if (un === emUnidades) return
    const converte = (t: string) => (t === '' ? '' : un ? String(Math.round(Number(t) * upe)) : String(arred3(Number(t) / upe)))
    setMin(converte(min))
    setMedio(converte(medio))
    setMax(converte(max))
    setEmUnidades(un)
  }

  async function handleSave() {
    setSaving(true)
    try {
      const { error } = await supabase
        .from('estoque_itens')
        .update({ min: guardado(min), medio: guardado(medio), max: guardado(max), ...(upe > 0 ? { limites_em_unidades: emUnidades } : {}) })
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

  const critico = estoqueItemCritico({ min: guardado(min), quantidade: item.quantidade })
  const sufixo = emUnidades ? ' (un)' : ''

  return (
    <div className={`manage-row ${critico ? 'content-row-critico' : ''}`}>
      <div className="manage-row-info">
        <strong>{item.title}</strong>
        <span>Saldo atual: {saldoLegivel(item)}</span>
        {critico && (
          <div className="account-badges">
            <span className="badge-critico">Crítico</span>
          </div>
        )}
        {upe > 0 && (
          <div className="sector-filter" style={{ marginTop: 6 }}>
            <button type="button" className={`sector-filter-btn ${!emUnidades ? 'active' : ''}`} onClick={() => trocarMedida(false)}>
              Por {item.unidade.toLowerCase()}
            </button>
            <button type="button" className={`sector-filter-btn ${emUnidades ? 'active' : ''}`} onClick={() => trocarMedida(true)}>
              Por unidade ({upe} por {item.unidade.toLowerCase()})
            </button>
          </div>
        )}
      </div>
      <div className="field-row" style={{ flex: 2 }}>
        <div className="field">
          <label>Mínimo{sufixo}</label>
          <CampoQuantidade unidade={emUnidades ? 'Unidade' : item.unidade} valor={min} onValor={setMin} min="0" step={emUnidades ? '1' : 'any'} />
        </div>
        <div className="field">
          <label>Médio{sufixo}</label>
          <CampoQuantidade unidade={emUnidades ? 'Unidade' : item.unidade} valor={medio} onValor={setMedio} min="0" step={emUnidades ? '1' : 'any'} />
        </div>
        <div className="field">
          <label>Máximo{sufixo}</label>
          <CampoQuantidade unidade={emUnidades ? 'Unidade' : item.unidade} valor={max} onValor={setMax} min="0" step={emUnidades ? '1' : 'any'} />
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
