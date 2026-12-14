import { useState, type FormEvent } from 'react'
import { isoDate } from '../../lib/date'
import { useAuthStore } from '../../store/authStore'
import { CATEGORIAS_DESPESA, FORMAS_PAGAMENTO } from './financeiroConstants'
import { formatBRL, parseValorBR } from './contaHelpers'
import { contaDoRecebedor, type DespesaLida } from './despesaHelpers'
import { explicarErro } from './explicarErro'
import { baixarComDocumento, criarDespesasLidas } from './useContasPagar'
import { removerNotaFoto, uploadNotaFoto } from './useNotaFiscal'
import type { ContaPagarRow } from '../../types/database'

const paraTexto = (v: number) => (v > 0 ? v.toFixed(2).replace('.', ',') : '')

// Documento com vários recebedores (folha, 13º, vales): uma conta por pessoa,
// conferida linha a linha antes de gravar.
export function PagamentosEmLoteModal({
  lido,
  arquivo,
  contas,
  onClose,
  onSaved,
}: {
  lido: DespesaLida
  arquivo: Blob
  contas: ContaPagarRow[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const userId = useAuthStore((s) => s.profile?.id)
  const dataComum = lido.dataPagamento || lido.pagamentos.find((p) => p.dataPagamento)?.dataPagamento || ''
  const [titulo, setTitulo] = useState(lido.descricao || 'Folha de pagamento')
  const [categoria, setCategoria] = useState(lido.categoria === 'Outros' ? 'Folha e pessoal' : lido.categoria)
  const [vencimento, setVencimento] = useState(lido.vencimento || dataComum)
  const [paga, setPaga] = useState(!!dataComum)
  const [pagoEm, setPagoEm] = useState(dataComum || isoDate(new Date()))
  const [forma, setForma] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [linhas, setLinhas] = useState(() =>
    lido.pagamentos.map((p) => {
      const achadas = contaDoRecebedor(contas, p.nome, p.valor)
      // Já paga com o mesmo vencimento = provavelmente este documento já foi lançado.
      const repetida = achadas.some((c) => !!c.pago_em && c.vencimento === (lido.vencimento || dataComum))
      return { nome: p.nome, valorTexto: paraTexto(p.valor), dataPagamento: p.dataPagamento, incluir: !repetida, repetida }
    }),
  )

  const mudar = (i: number, patch: Partial<(typeof linhas)[number]>) =>
    setLinhas((atual) => atual.map((l, n) => (n === i ? { ...l, ...patch } : l)))

  // Para cada linha, a conta já lançada dessa pessoa (cada conta casa uma vez só).
  const usadas = new Set<string>()
  const casadas = linhas.map((l) => {
    const achada = contaDoRecebedor(contas, l.nome, parseValorBR(l.valorTexto) ?? 0).find(
      (c) => !usadas.has(c.id) && (!c.pago_em || c.vencimento === vencimento),
    )
    if (achada) usadas.add(achada.id)
    return achada ?? null
  })

  const marcadas = linhas.filter((l) => l.incluir)
  const total = marcadas.reduce((s, l) => s + (parseValorBR(l.valorTexto) ?? 0), 0)
  const diferenca = lido.valor > 0 && Math.abs(total - lido.valor) >= 0.01

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!userId || marcadas.length === 0) return
    if (marcadas.some((l) => !l.nome.trim() || !((parseValorBR(l.valorTexto) ?? 0) > 0))) {
      return setErro('Todos os marcados precisam de nome e valor.')
    }
    if (!vencimento) return setErro('Informe o vencimento.')
    if (paga && !pagoEm) return setErro('Informe a data do pagamento.')
    setErro(null)
    setSalvando(true)
    let path: string | null = null
    let gravou = false
    try {
      path = await uploadNotaFoto(userId, arquivo)
      const novas: Parameters<typeof criarDespesasLidas>[0] = []
      const baixas: { id: string; valor: number; data: string }[] = []
      linhas.forEach((l, i) => {
        if (!l.incluir) return
        const valor = parseValorBR(l.valorTexto) as number
        const data = l.dataPagamento || pagoEm
        const existente = casadas[i]
        // Conta em aberto dessa pessoa + comprovante = dar baixa, sem duplicar.
        if (existente && !existente.pago_em && paga) return baixas.push({ id: existente.id, valor, data })
        if (existente) return
        novas.push({
          descricao: `${titulo.trim() || 'Pagamento'} – ${l.nome.trim()}`.slice(0, 120),
          fornecedor: l.nome.trim(),
          categoria,
          valor,
          vencimento,
          observacoes: null,
          data_compra: null,
          nota_foto_path: path as string,
          pago_em: paga ? data : null,
          valor_pago: paga ? valor : null,
          forma_pagamento: paga ? forma || null : null,
        })
      })
      if (novas.length === 0 && baixas.length === 0) {
        await removerNotaFoto(path)
        return setErro('Esses pagamentos já estão lançados. Nada foi alterado.')
      }
      await criarDespesasLidas(novas)
      gravou = novas.length > 0
      for (const b of baixas) {
        await baixarComDocumento(b.id, { pagoEm: b.data, valorPago: b.valor, formaPagamento: forma || null }, path)
        gravou = true
      }
      await onSaved()
    } catch (err) {
      if (path && !gravou) await removerNotaFoto(path)
      setErro(explicarErro(err, gravou ? 'Só parte dos pagamentos foi salva. Confira a lista e leia o documento de novo' : 'Não foi possível salvar'))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>{linhas.length} pagamentos no documento</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <form className="modal-body" onSubmit={salvar}>
          {lido.observacoes && <p className="field-hint" style={{ color: 'var(--gold-bright)' }}>{lido.observacoes}</p>}
          <div className="field-row">
            <div className="field">
              <label>Título</label>
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={60} />
            </div>
            <div className="field">
              <label>Categoria *</label>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                {CATEGORIAS_DESPESA.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Vencimento *</label>
              <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label>Situação</label>
            <div className="sector-filter">
              <button type="button" className={`sector-filter-btn ${!paga ? 'active' : ''}`} onClick={() => setPaga(false)}>
                A pagar
              </button>
              <button type="button" className={`sector-filter-btn ${paga ? 'active' : ''}`} onClick={() => setPaga(true)}>
                Já foram pagos
              </button>
            </div>
          </div>
          {paga && (
            <div className="field-row">
              <div className="field">
                <label>Data do pagamento *</label>
                <input
                  type="date"
                  value={pagoEm}
                  onChange={(e) => {
                    setPagoEm(e.target.value)
                    setLinhas((atual) => atual.map((l) => ({ ...l, dataPagamento: '' })))
                  }}
                />
              </div>
              <div className="field">
                <label>Forma de pagamento</label>
                <select value={forma} onChange={(e) => setForma(e.target.value)}>
                  <option value="">Selecione...</option>
                  {FORMAS_PAGAMENTO.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="manage-list">
            {linhas.map((l, i) => {
              const existente = casadas[i]
              return (
                <div className="manage-row" key={i} style={{ flexWrap: 'wrap', gap: 8 }}>
                  <input type="checkbox" checked={l.incluir} onChange={(e) => mudar(i, { incluir: e.target.checked })} aria-label={`Incluir ${l.nome}`} />
                  <input value={l.nome} onChange={(e) => mudar(i, { nome: e.target.value })} aria-label="Nome" style={{ flex: 2, minWidth: 160 }} />
                  <input inputMode="decimal" value={l.valorTexto} onChange={(e) => mudar(i, { valorTexto: e.target.value })} aria-label={`Valor de ${l.nome}`} placeholder="Valor" style={{ width: 120 }} />
                  {existente && (
                    <span className="field-hint" style={{ width: '100%' }}>
                      {!existente.pago_em && paga
                        ? `Vai dar baixa na conta em aberto "${existente.descricao}".`
                        : `Já lançado em "${existente.descricao}": não será lançado de novo.`}
                    </span>
                  )}
                </div>
              )
            })}
          </div>

          <p className="field-hint" style={diferenca ? { color: 'var(--danger)' } : undefined}>
            {marcadas.length} marcados · total {formatBRL(total)}
            {diferenca ? ` · o documento mostra ${formatBRL(lido.valor)}: confira os valores` : ''}
          </p>
          {erro && <p className="login-error">{erro}</p>}
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={salvando || marcadas.length === 0}>
              {salvando ? 'Salvando…' : `Registrar ${marcadas.length} pagamentos`}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
