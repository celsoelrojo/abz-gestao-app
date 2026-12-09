import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isManager, useAuthStore } from '../../store/authStore'
import { Icon } from '../../components/Icon'
import { formatWeekdayLong, isoDate, weekdayNameForDate } from '../../lib/date'
import { RESERVA_PERIODOS, RESERVA_PERIODOS_TODOS, RESERVA_STATUS, RESERVA_STATUS_BADGE_CLASS, RESERVA_STATUS_LABELS } from './reservaConstants'
import { groupReservasByData, reservaEhConcluida } from './reservaHelpers'
import { formatarWhatsapp } from './whatsapp'
import { supabase } from '../../lib/supabaseClient'
import { mensagemDeErro } from '../../lib/mensagemDeErro'
import { RESERVAS_KEY, useReservaCapacidade, useReservas, useReservasRealtime } from './useReservas'
import { ReservaFormModal } from './ReservaFormModal'
import { ReservaCapacidadeModal } from './ReservaCapacidadeModal'
import type { ReservaPeriodo, ReservaRow, ReservaStatus } from '../../types/database'

// "No dia posterior ao da reserva, ela sai da agenda e vira reserva
// concluída" (pedido do usuário) — é só um corte por data no client, a
// reserva continua a mesma linha no banco. `data >= hoje` fica na Agenda;
// `data < hoje` vai pro histórico ("Concluídas"). Reserva cancelada também
// vai direto pra Concluídas, sem esperar o dia passar.
const hojeIso = isoDate(new Date())

export function ReservasPage() {
  const profile = useAuthStore((s) => s.profile)
  const canManage = isManager(profile, undefined)
  const queryClient = useQueryClient()

  const { data: reservas, isLoading } = useReservas()
  const { data: capacidades } = useReservaCapacidade()
  useReservasRealtime()

  const [aba, setAba] = useState<'agenda' | 'concluidas'>('agenda')
  const [busca, setBusca] = useState('')
  const [filtroData, setFiltroData] = useState('')
  const [filtroPeriodo, setFiltroPeriodo] = useState<ReservaPeriodo | 'Todos'>('Todos')
  const [filtroStatus, setFiltroStatus] = useState<ReservaStatus | 'Todos'>('Todos')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<ReservaRow | null>(null)
  const [showCapacidade, setShowCapacidade] = useState(false)

  const hasFiltros = !!(busca.trim() || filtroData || filtroPeriodo !== 'Todos' || filtroStatus !== 'Todos')

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return (reservas ?? [])
      .filter((r) => !termo || r.nome_cliente.toLowerCase().includes(termo))
      .filter((r) => !filtroData || r.data === filtroData)
      .filter((r) => filtroPeriodo === 'Todos' || r.periodo === filtroPeriodo)
      .filter((r) => filtroStatus === 'Todos' || r.status === filtroStatus)
  }, [reservas, busca, filtroData, filtroPeriodo, filtroStatus])

  const agenda = useMemo(() => filtradas.filter((r) => !reservaEhConcluida(r, hojeIso)), [filtradas])
  const concluidas = useMemo(() => filtradas.filter((r) => reservaEhConcluida(r, hojeIso)), [filtradas])

  // Período: só aparece o filtro se houver mais de uma opção (reservas antigas
  // de Almoço continuam existindo e continuam visíveis).
  const periodosDoFiltro = useMemo(
    () => RESERVA_PERIODOS_TODOS.filter((p) => RESERVA_PERIODOS.includes(p) || (reservas ?? []).some((r) => r.periodo === p)),
    [reservas],
  )

  const grupos = useMemo(() => {
    const g = groupReservasByData(aba === 'agenda' ? agenda : concluidas)
    // Concluídas: mais recentes primeiro (o oposto da agenda, que mostra o
    // próximo dia no topo).
    return aba === 'concluidas' ? [...g].reverse() : g
  }, [aba, agenda, concluidas])

  function limparFiltros() {
    setBusca('')
    setFiltroData('')
    setFiltroPeriodo('Todos')
    setFiltroStatus('Todos')
  }

  if (isLoading) return <div className="empty-state">Carregando…</div>

  return (
    <div className="container">
      <div className="checklist-header">
        <div>
          <h2 className="page-title">Reservas</h2>
          <p className="page-subtitle">Agenda do salão</p>
        </div>
      </div>

      {/* Pedido do usuário: ícones quadrados e pequenos acima, a Agenda
          continua tendo prioridade — é o primeiro ícone e o que já aparece
          selecionado por padrão. Agenda/Concluídas alternam a lista abaixo;
          Nova Reserva/Capacidade seguem restritos a quem gerencia, abrindo
          modal, igual antes. */}
      <div className="quick-actions">
        <button
          type="button"
          className={`quick-btn ${aba === 'agenda' ? 'quick-btn-active' : ''}`}
          onClick={() => setAba('agenda')}
        >
          <Icon name="reservas-agenda" className="quick-icon" />
          <span className="quick-label">Agenda ({agenda.length})</span>
        </button>
        {canManage && (
          <button type="button" className="quick-btn" onClick={() => setCreating(true)}>
            <Icon name="reservas-nova" className="quick-icon" />
            <span className="quick-label">Nova Reserva</span>
          </button>
        )}
        <button
          type="button"
          className={`quick-btn ${aba === 'concluidas' ? 'quick-btn-active' : ''}`}
          onClick={() => setAba('concluidas')}
        >
          <Icon name="reservas-concluidas" className="quick-icon" />
          <span className="quick-label">Concluídas ({concluidas.length})</span>
        </button>
        {canManage && (
          <button type="button" className="quick-btn" onClick={() => setShowCapacidade(true)}>
            <Icon name="reservas-capacidade" className="quick-icon" />
            <span className="quick-label">Capacidade</span>
          </button>
        )}
      </div>

      <div className="reserva-filters">
        <input type="text" placeholder="Buscar por nome do cliente..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        <input type="date" value={filtroData} onChange={(e) => setFiltroData(e.target.value)} />
        {periodosDoFiltro.length > 1 && (
          <select value={filtroPeriodo} onChange={(e) => setFiltroPeriodo(e.target.value as ReservaPeriodo | 'Todos')}>
            <option value="Todos">Todos os períodos</option>
            {periodosDoFiltro.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        )}
        <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as ReservaStatus | 'Todos')}>
          <option value="Todos">Todos os status</option>
          {RESERVA_STATUS.map((s) => (
            <option key={s} value={s}>
              {RESERVA_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        {hasFiltros && (
          <button type="button" className="btn btn-ghost" onClick={limparFiltros}>
            Limpar filtros
          </button>
        )}
      </div>

      <h3 className="section-label">{aba === 'concluidas' ? 'Concluídas' : 'Agenda'}</h3>

      {grupos.length === 0 && (
        <div className="empty-state">
          {aba === 'concluidas' ? 'Nenhuma reserva concluída.' : 'Nenhuma reserva na agenda.'}
        </div>
      )}

      {grupos.map((grupo) => {
        const data = new Date(`${grupo.data}T00:00:00`)
        return (
          <div className="reserva-day-card" key={grupo.data}>
            <div className="reserva-day-header">{formatWeekdayLong(data, weekdayNameForDate(data))}</div>
            <div className="reserva-day-periodos">
              {RESERVA_PERIODOS_TODOS.filter((p) => grupo.porPeriodo[p].length > 0).map((p) => (
                <div className="reserva-slot" key={p}>
                  <div className="reserva-slot-header">
                    <span className="reserva-slot-periodo">{p}</span>
                    <span className="reserva-slot-count">
                      {grupo.porPeriodo[p].length} {grupo.porPeriodo[p].length === 1 ? 'reserva' : 'reservas'}
                    </span>
                  </div>
                  <div className="reserva-slot-items">
                    {grupo.porPeriodo[p].map((r) => (
                      <ReservaSlotItem
                        key={r.id}
                        reserva={r}
                        clickable={canManage}
                        onClick={() => setEditing(r)}
                        podeSinalizarChegada={aba === 'agenda'}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}

      {(creating || editing) && (
        <ReservaFormModal
          reserva={editing}
          allReservas={reservas ?? []}
          capacidades={capacidades ?? []}
          onClose={() => {
            setCreating(false)
            setEditing(null)
          }}
          onSaved={async () => {
            setCreating(false)
            setEditing(null)
            await queryClient.invalidateQueries({ queryKey: RESERVAS_KEY, exact: false })
          }}
        />
      )}

      {showCapacidade && <ReservaCapacidadeModal onClose={() => setShowCapacidade(false)} />}
    </div>
  )
}

function ReservaSlotItem({
  reserva,
  clickable,
  onClick,
  podeSinalizarChegada,
}: {
  reserva: ReservaRow
  clickable: boolean
  onClick: () => void
  podeSinalizarChegada: boolean
}) {
  const queryClient = useQueryClient()
  const [salvando, setSalvando] = useState(false)
  const chegou = reserva.status === 'cliente_chegou'
  const podeMarcar = reserva.status === 'pendente' || reserva.status === 'confirmada'

  // Todo o Salão pode sinalizar (a função do banco confere a permissão); a
  // tabela em si só aceita escrita da Gestão.
  async function sinalizarChegada(valor: boolean) {
    setSalvando(true)
    const { error } = await supabase.rpc('sinalizar_chegada_reserva', { p_reserva_id: reserva.id, p_chegou: valor })
    setSalvando(false)
    if (error) {
      window.alert(mensagemDeErro(error, 'Erro ao sinalizar a chegada.'))
      return
    }
    await queryClient.invalidateQueries({ queryKey: RESERVAS_KEY, exact: false })
  }

  // WhatsApp (e o Instagram que reservas antigas ainda carregam) só aparecem
  // pra quem gerencia — Atendente vê o resto normalmente, mas sem o contato do
  // cliente (mesmo texto/regra do protótipo). Email nunca aparece nesta lista.
  const contatoBits: string[] = []
  if (clickable && reserva.telefone) contatoBits.push(`WhatsApp: ${formatarWhatsapp(reserva.telefone)}`)
  if (clickable && reserva.instagram) contatoBits.push(`Instagram: ${reserva.instagram}`)

  return (
    <div
      className={`reserva-slot-item ${clickable ? 'reserva-slot-item-clickable' : ''}`}
      onClick={clickable ? onClick : undefined}
    >
      <div className="reserva-slot-item-top">
        <strong>
          {reserva.horario?.slice(0, 5)} · {reserva.nome_cliente}
        </strong>
        <span className={`badge-status ${RESERVA_STATUS_BADGE_CLASS[reserva.status]}`}>
          {RESERVA_STATUS_LABELS[reserva.status]}
        </span>
      </div>
      <div className="reserva-slot-item-meta">
        {reserva.quantidade_pessoas} {reserva.quantidade_pessoas === 1 ? 'pessoa' : 'pessoas'}
        {reserva.mesa ? ` · Mesa ${reserva.mesa}` : ''}
        {reserva.primeira_vez ? ' · Primeira vez' : ''}
      </div>
      {contatoBits.length > 0 && <div className="reserva-slot-item-meta">{contatoBits.join(' · ')}</div>}
      {reserva.observacoes && <div className="reserva-slot-item-obs">{reserva.observacoes}</div>}
      {clickable && reserva.acompanhamento_obs && (
        <div className="reserva-slot-item-meta">Acompanhamento: {reserva.acompanhamento_obs}</div>
      )}
      {podeSinalizarChegada && (podeMarcar || chegou) && (
        <div className="reserva-slot-item-meta" onClick={(e) => e.stopPropagation()}>
          {chegou ? (
            <button type="button" className="btn btn-ghost" disabled={salvando} onClick={() => sinalizarChegada(false)}>
              Desfazer chegada
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={salvando} onClick={() => sinalizarChegada(true)}>
              {salvando ? 'Salvando…' : '✔ Reserva chegou'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
