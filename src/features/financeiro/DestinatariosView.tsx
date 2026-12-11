import { useMemo, useState } from 'react'
import { formatBRL } from './contaHelpers'
import { CategoriaDestinatarioSelect } from './CategoriaDestinatarioSelect'
import { CATEGORIAS_SAIDA, SEM_CATEGORIA, type Destinatario } from './destinatariosHelpers'
import { mesDoLancamento, rotuloMes } from './extratoHelpers'

const dataBR = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })

// "Para quem pagamos": ranking de destinatários das saídas, num mês ou em todos.
export function DestinatariosView({
  meses,
  porMes,
}: {
  meses: string[]
  // Destinatários de cada mês ('todos' = todos os meses juntos).
  porMes: (mes: string | 'todos') => Destinatario[]
}) {
  const [mes, setMes] = useState<string>(meses[0] ?? 'todos')
  const [categoria, setCategoria] = useState('Todas')
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)

  const todos = useMemo(() => porMes(mes), [porMes, mes])
  const termo = busca.trim().toLowerCase()
  const lista = todos.filter(
    (d) => (categoria === 'Todas' || d.categoria === categoria) && (!termo || d.nome.toLowerCase().includes(termo) || (d.documento ?? '').includes(termo)),
  )
  const total = lista.reduce((s, d) => s + d.total, 0)
  const semCategoria = todos.filter((d) => d.origemCategoria === 'nenhuma').length

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
        <div className="field" style={{ marginBottom: 0, minWidth: 180 }}>
          <label>Período</label>
          <select value={mes} onChange={(e) => setMes(e.target.value)}>
            {meses.map((m) => (
              <option key={m} value={m}>
                {rotuloMes(m)}
              </option>
            ))}
            <option value="todos">Todos os meses</option>
          </select>
        </div>
        <div className="field" style={{ marginBottom: 0, minWidth: 180 }}>
          <label>Categoria</label>
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="Todas">Todas</option>
            {[...CATEGORIAS_SAIDA, SEM_CATEGORIA].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 180 }}>
          <label>Buscar</label>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou CPF/CNPJ" />
        </div>
      </div>

      <p className="field-hint">
        {lista.length} {lista.length === 1 ? 'destinatário' : 'destinatários'} · {formatBRL(total)} pagos
        {semCategoria > 0 ? ` · ${semCategoria} sem categoria (escolha uma vez e vale para todos os pagamentos)` : ''}
      </p>

      <div className="manage-list">
        {lista.length === 0 && <div className="empty-state">Nenhum pagamento encontrado.</div>}
        {lista.map((d) => (
          <div className="manage-row" key={d.chave} style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="manage-row-info"
                style={{ flex: 1, minWidth: 200, textAlign: 'left', background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer' }}
                onClick={() => setAberto(aberto === d.chave ? null : d.chave)}
                aria-expanded={aberto === d.chave}
              >
                <strong>{d.nome}</strong>
                <span>
                  {d.documento ?? 'sem documento'} · {d.quantidade} {d.quantidade === 1 ? 'pagamento' : 'pagamentos'} · média {formatBRL(d.media)}
                  {mes === 'todos' ? ` · ${d.meses.length} ${d.meses.length === 1 ? 'mês' : 'meses'}` : ''}
                </span>
              </button>
              <CategoriaDestinatarioSelect destinatario={d} />
              <strong style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', minWidth: 110, textAlign: 'right' }}>{formatBRL(d.total)}</strong>
            </div>
            {aberto === d.chave && (
              <div style={{ marginTop: 10, paddingLeft: 8, borderLeft: '2px solid var(--border)' }}>
                {d.pagamentos.map((p) => (
                  <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.9rem', padding: '3px 0' }}>
                    <span>
                      {dataBR(p.data_hora)} · {p.tipo}
                      {mes === 'todos' ? ` · ${rotuloMes(mesDoLancamento(p.data_hora))}` : ''}
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBRL(-Number(p.valor))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
