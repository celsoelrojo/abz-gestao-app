import { useState, type FormEvent } from 'react'
import { isoDate } from '../../lib/date'
import { ehMercadoria } from './cmvHelpers'
import { CATEGORIAS_COMPRA, CATEGORIAS_DESPESA, CONTA_CATEGORIAS, type TipoConta } from './financeiroConstants'
import { contaFormError, formatBRL, parseValorBR } from './contaHelpers'
import { atualizarConta, atualizarMesesSeguintes, criarContas, criarDespesaRecorrente, definirValorVariavel } from './useContasPagar'
import type { ContaPagarRow } from '../../types/database'

export function ContaFormModal({
  tipo,
  conta,
  recorrente = false,
  valorVariavelInicial = false,
  onClose,
  onSaved,
}: {
  tipo: TipoConta
  conta: ContaPagarRow | null
  // A conta editada faz parte de uma despesa de todo mês.
  recorrente?: boolean
  // A despesa de todo mês tem valor que muda (energia, água, plano de saúde).
  valorVariavelInicial?: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [descricao, setDescricao] = useState(conta?.descricao ?? '')
  const [fornecedor, setFornecedor] = useState(conta?.fornecedor ?? '')
  const [categoria, setCategoria] = useState(conta?.categoria ?? (tipo === 'compras' ? 'Mercadoria – Outros insumos' : 'Outros'))
  const [valorTexto, setValorTexto] = useState(conta ? conta.valor.toFixed(2).replace('.', ',') : '')
  const [vencimento, setVencimento] = useState(conta?.vencimento ?? isoDate(new Date()))
  const [dataCompra, setDataCompra] = useState(conta?.data_compra ?? '')
  const [repete, setRepete] = useState(false)
  const [valorVariavel, setValorVariavel] = useState(valorVariavelInicial)
  const [repeticoes, setRepeticoes] = useState('12')
  const [observacoes, setObservacoes] = useState(conta?.observacoes ?? '')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const valor = parseValorBR(valorTexto)
  // Despesa repete sem prazo; compra parcelada continua pedindo quantos meses.
  const semPrazo = repete && tipo === 'despesas'
  const variavelAtivo = valorVariavel && (conta ? recorrente : semPrazo)
  const repeticoesNum = repete && !semPrazo ? Number(repeticoes) : 1
  // Conta nova só oferece as categorias da tela. Ao editar aparecem todas, para
  // dar pra mover um lançamento errado de Compras para Despesas (e vice-versa).
  const opcoes = conta ? CONTA_CATEGORIAS : tipo === 'compras' ? CATEGORIAS_COMPRA : CATEGORIAS_DESPESA
  // Categoria antiga que saiu da lista continua selecionável.
  const categorias = opcoes.includes(categoria) ? opcoes : [categoria, ...opcoes]

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const validationError = contaFormError({ descricao, valor, vencimento, repeticoes: repeticoesNum })
    if (validationError || valor == null) {
      setError(validationError)
      return
    }
    const input = {
      descricao: descricao.trim(),
      fornecedor: fornecedor.trim() || null,
      categoria,
      valor,
      vencimento,
      observacoes: observacoes.trim() || null,
      // Só faz sentido pra mercadoria; trocar de categoria limpa a data.
      data_compra: ehMercadoria(categoria) && dataCompra ? dataCompra : null,
    }
    setSubmitting(true)
    try {
      if (conta) {
        await atualizarConta(conta.id, input)
        if (recorrente && conta.grupo_id) {
          await atualizarMesesSeguintes(conta.grupo_id, conta.vencimento, input)
          if (valorVariavel !== valorVariavelInicial) await definirValorVariavel(conta.grupo_id, valorVariavel)
        }
      } else if (semPrazo) await criarDespesaRecorrente(input, valorVariavel)
      else await criarContas(input, repeticoesNum)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar a conta.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>{conta ? 'Editar conta' : tipo === 'compras' ? 'Nova compra' : 'Nova despesa'}</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="field">
            <label>Descrição *</label>
            <input
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: Conta de energia, Fornecedor de cerveja"
              maxLength={120}
              required
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label>Fornecedor / credor</label>
              <input value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} />
            </div>
            <div className="field">
              <label>Categoria *</label>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                {categorias.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>{variavelAtivo ? 'Valor estimado (R$) *' : 'Valor (R$) *'}</label>
              <input
                inputMode="decimal"
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value)}
                placeholder="1.234,56"
                required
              />
              {valor != null && valor > 0 && <span className="field-hint">{formatBRL(valor)}</span>}
            </div>
            <div className="field">
              <label>{repete && !conta ? 'Primeiro vencimento *' : 'Vencimento *'}</label>
              <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} required />
            </div>
          </div>

          {ehMercadoria(categoria) && (
            <div className="field">
              <label>Data da compra</label>
              <input type="date" value={dataCompra} onChange={(e) => setDataCompra(e.target.value)} style={{ maxWidth: 200 }} />
              <span className="field-hint">
                Em que dia a mercadoria foi comprada (conta pro CMV do período). Em branco, vale o vencimento.
              </span>
            </div>
          )}

          {recorrente && <p className="field-hint">Despesa de todo mês: a alteração vale para este mês e os seguintes.</p>}

          {(conta ? recorrente : semPrazo) && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={valorVariavel} onChange={(e) => setValorVariavel(e.target.checked)} style={{ marginTop: 4 }} />
              <span>
                O valor muda todo mês (energia, água, plano de saúde…)
                <span className="field-hint" style={{ display: 'block' }}>
                  A conta é lembrada todo mês com o último valor como estimativa, e você informa o valor certo na hora de pagar.
                </span>
              </span>
            </label>
          )}

          {!conta && (
            <div className="field">
              <label>Repetição</label>
              <div className="sector-filter">
                <button type="button" className={`sector-filter-btn ${!repete ? 'active' : ''}`} onClick={() => setRepete(false)}>
                  Só uma vez
                </button>
                <button type="button" className={`sector-filter-btn ${repete ? 'active' : ''}`} onClick={() => setRepete(true)}>
                  Todo mês
                </button>
              </div>
              {semPrazo && (
                <span className="field-hint">
                  Essa conta entra todo mês, no mesmo dia, até você tocar em "Encerrar repetição". Ficam lançadas as deste mês e as do próximo.
                </span>
              )}
              {repete && !semPrazo && (
                <>
                  <input
                    type="number"
                    min="2"
                    max="60"
                    value={repeticoes}
                    onChange={(e) => setRepeticoes(e.target.value)}
                    style={{ marginTop: 8, maxWidth: 140 }}
                  />
                  <span className="field-hint">
                    Cria uma conta para cada um dos próximos {repeticoesNum || 0} meses, no mesmo dia. Cada uma pode ser
                    paga e editada separadamente.
                  </span>
                </>
              )}
            </div>
          )}

          <div className="field">
            <label>Observações</label>
            <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} />
          </div>

          {error && <p className="login-error">{error}</p>}

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
