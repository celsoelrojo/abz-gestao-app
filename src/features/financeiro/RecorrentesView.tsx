import { formatBRL } from './contaHelpers'
import { CategoriaDestinatarioSelect } from './CategoriaDestinatarioSelect'
import { rotuloMes } from './extratoHelpers'
import type { Recorrente } from './destinatariosHelpers'

// Pagamentos recorrentes: quem recebeu em 2 ou mais meses importados, e se
// já foi pago no mês mais recente do extrato.
export function RecorrentesView({ lista, meses, mesReferencia }: { lista: Recorrente[]; meses: string[]; mesReferencia: string | null }) {
  if (meses.length < 2 || !mesReferencia) {
    return (
      <div className="empty-state">
        Para achar os pagamentos que se repetem todo mês, importe o extrato de pelo menos dois meses. Hoje há{' '}
        {meses.length === 1 ? `só ${rotuloMes(meses[0])}` : 'nenhum mês'} importado.
      </div>
    )
  }
  const mediaTotal = lista.reduce((s, r) => s + r.mediaMensal, 0)
  const pendentes = lista.filter((r) => !r.pagoNoMesReferencia)

  return (
    <div>
      <div className="fin-resumo">
        <div className="fin-resumo-card">
          <span className="fin-resumo-titulo">Compromissos recorrentes</span>
          <strong className="fin-resumo-valor" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {formatBRL(mediaTotal)}
          </strong>
          <span className="fin-resumo-qtd">por mês, em média ({lista.length} destinatários)</span>
        </div>
        <div className="fin-resumo-card">
          <span className="fin-resumo-titulo">Ainda não pagos em {rotuloMes(mesReferencia).toLowerCase()}</span>
          <strong className="fin-resumo-valor" style={{ color: pendentes.length ? 'var(--gold-bright)' : 'var(--success)' }}>
            {pendentes.length}
          </strong>
          <span className="fin-resumo-qtd">
            {pendentes.length ? `${formatBRL(pendentes.reduce((s, r) => s + r.mediaMensal, 0))} esperados` : 'todos pagos'}
          </span>
        </div>
      </div>
      <p className="field-hint">Recorrente = recebeu em 2 ou mais meses. Referência: {rotuloMes(mesReferencia)} (o mês mais recente importado).</p>

      <div className="manage-list">
        {lista.length === 0 && <div className="empty-state">Nenhum pagamento se repetiu entre os meses importados.</div>}
        {lista.map((r) => {
          const d = r.destinatario
          return (
            <div className="manage-row" key={d.chave} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="manage-row-info" style={{ flex: 1, minWidth: 200 }}>
                <strong>{d.nome}</strong>
                <span>
                  pago em {r.mesesComPagamento} de {r.mesesPossiveis} meses · costuma ser por volta do dia {r.diaTipico}
                </span>
                <span
                  className={`badge-status ${r.pagoNoMesReferencia ? 'badge-status-ativa' : 'badge-status-pendente'}`}
                  style={{ alignSelf: 'flex-start', marginTop: 4 }}
                >
                  {r.pagoNoMesReferencia ? `Pago neste mês: ${formatBRL(r.totalNoMesReferencia)}` : 'Ainda não pago neste mês'}
                </span>
              </div>
              <CategoriaDestinatarioSelect destinatario={d} />
              <div style={{ textAlign: 'right', minWidth: 110 }}>
                <strong style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatBRL(r.mediaMensal)}</strong>
                <span className="field-hint" style={{ display: 'block', margin: 0 }}>
                  por mês
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
