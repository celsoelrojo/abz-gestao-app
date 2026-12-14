import { useState, type FormEvent } from 'react'
import { isoDate, formatDateBR } from '../../lib/date'
import { useAuthStore } from '../../store/authStore'
import { CATEGORIAS_DESPESA, FORMAS_PAGAMENTO } from './financeiroConstants'
import { formatBRL, parseValorBR } from './contaHelpers'
import { contasParecidas, sanearDespesa, type DespesaLida } from './despesaHelpers'
import { PagamentosEmLoteModal } from './PagamentosEmLoteModal'
import { explicarErro } from './explicarErro'
import { baixarComDocumento, criarDespesaLida } from './useContasPagar'
import { lerArquivo, removerNotaFoto, uploadNotaFoto } from './useNotaFiscal'
import type { ContaPagarRow } from '../../types/database'

// Boleto, guia, conta de consumo ou comprovante: a IA lê valor e datas, a pessoa
// confere e a despesa é registrada com o arquivo anexado.
export function LerDespesaModal({
  contas,
  onClose,
  onSaved,
}: {
  contas: ContaPagarRow[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const userId = useAuthStore((s) => s.profile?.id)
  const [arquivo, setArquivo] = useState<Blob | null>(null)
  const [lendo, setLendo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  const [descricao, setDescricao] = useState('')
  const [fornecedor, setFornecedor] = useState('')
  const [categoria, setCategoria] = useState('Outros')
  const [valorTexto, setValorTexto] = useState('')
  const [vencimento, setVencimento] = useState('')
  const [paga, setPaga] = useState(false)
  const [pagoEm, setPagoEm] = useState('')
  const [forma, setForma] = useState('')
  // '' = despesa nova; senão, id da conta em aberto que este documento quita.
  const [baixarId, setBaixarId] = useState('')

  const [lote, setLote] = useState<DespesaLida | null>(null)

  const valor = parseValorBR(valorTexto)
  const parecidas = contasParecidas(contas, valor ?? 0, vencimento)

  async function ler(file: File | undefined) {
    if (!file) return
    setErro(null)
    setLendo(true)
    try {
      const { dados, foto } = await lerArquivo(file, 'despesa')
      const d = sanearDespesa(dados)
      if (!d.legivel) {
        setErro(d.observacoes || 'Não consegui ler este documento. Tente outra foto ou o PDF.')
        return
      }
      setArquivo(foto)
      if (d.pagamentos.length > 0) {
        setLote(d)
        return
      }
      setDescricao(d.descricao)
      setFornecedor(d.beneficiario)
      setCategoria(d.categoria)
      setValorTexto(d.valor ? d.valor.toFixed(2).replace('.', ',') : '')
      setVencimento(d.vencimento || d.dataPagamento)
      setPaga(!!d.dataPagamento)
      setPagoEm(d.dataPagamento || isoDate(new Date()))
      setAviso(d.observacoes)
      setBaixarId('')
    } catch (err) {
      setErro(explicarErro(err, 'Não foi possível ler o documento'))
    } finally {
      setLendo(false)
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!arquivo || !userId) return
    if (valor == null || valor <= 0) return setErro('Informe o valor (ex.: 1.234,56).')
    if (!baixarId && !descricao.trim()) return setErro('Informe a descrição.')
    if (!baixarId && !vencimento) return setErro('Informe o vencimento.')
    if (paga && !pagoEm) return setErro('Informe a data do pagamento.')
    setErro(null)
    setSalvando(true)
    let path: string | null = null
    try {
      path = await uploadNotaFoto(userId, arquivo)
      const pagamento = paga ? { pagoEm, valorPago: valor, formaPagamento: forma || null } : null
      if (baixarId && pagamento) await baixarComDocumento(baixarId, pagamento, path)
      else {
        await criarDespesaLida(
          {
            descricao: descricao.trim(),
            fornecedor: fornecedor.trim() || null,
            categoria,
            valor,
            vencimento,
            observacoes: null,
            data_compra: null,
            nota_foto_path: path,
          },
          pagamento,
        )
      }
      await onSaved()
    } catch (err) {
      if (path) await removerNotaFoto(path)
      setErro(explicarErro(err, 'Não foi possível salvar'))
    } finally {
      setSalvando(false)
    }
  }

  if (lote && arquivo) {
    return <PagamentosEmLoteModal lido={lote} arquivo={arquivo} contas={contas} onClose={onClose} onSaved={onSaved} />
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>Ler documento de despesa</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <form className="modal-body" onSubmit={salvar}>
          <div className="field">
            <label>Boleto, guia, conta ou comprovante (foto ou PDF)</label>
            <input type="file" accept="image/*,application/pdf" disabled={lendo || salvando} onChange={(e) => void ler(e.target.files?.[0])} />
            {lendo && <span className="field-hint">Lendo o documento…</span>}
          </div>
          {erro && <p className="login-error">{erro}</p>}

          {arquivo && !lendo && (
            <>
              {aviso && <p className="field-hint" style={{ color: 'var(--gold-bright)' }}>{aviso}</p>}
              <div className="field-row">
                <div className="field">
                  <label>Valor (R$) *</label>
                  <input inputMode="decimal" value={valorTexto} onChange={(e) => setValorTexto(e.target.value)} />
                  {valor != null && valor > 0 && <span className="field-hint">{formatBRL(valor)}</span>}
                </div>
                <div className="field">
                  <label>Vencimento *</label>
                  <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
                </div>
              </div>

              <div className="field">
                <label>Situação</label>
                <div className="sector-filter">
                  <button type="button" className={`sector-filter-btn ${!paga ? 'active' : ''}`} onClick={() => { setPaga(false); setBaixarId('') }}>
                    A pagar
                  </button>
                  <button type="button" className={`sector-filter-btn ${paga ? 'active' : ''}`} onClick={() => { setPaga(true); setPagoEm((d) => d || isoDate(new Date())) }}>
                    Já foi paga
                  </button>
                </div>
              </div>

              {paga && (
                <div className="field-row">
                  <div className="field">
                    <label>Data do pagamento *</label>
                    <input type="date" value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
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

              {paga && parecidas.abertas.length > 0 && (
                <div className="field">
                  <label>Há conta em aberto com esse valor</label>
                  <select value={baixarId} onChange={(e) => setBaixarId(e.target.value)}>
                    <option value="">Não é nenhuma delas: lançar despesa nova</option>
                    {parecidas.abertas.map((c) => (
                      <option key={c.id} value={c.id}>
                        Dar baixa em: {c.descricao} (vence {formatDateBR(c.vencimento)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!baixarId && (
                <>
                  {parecidas.jaLancada && (
                    <p className="field-hint" style={{ color: 'var(--danger)' }}>
                      Atenção: já existe "{parecidas.jaLancada.descricao}" com o mesmo valor e vencimento.
                    </p>
                  )}
                  <div className="field">
                    <label>Descrição *</label>
                    <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={120} />
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label>Fornecedor / credor</label>
                      <input value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} />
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
                  </div>
                </>
              )}
            </>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={!arquivo || lendo || salvando}>
              {salvando ? 'Salvando…' : 'Registrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
