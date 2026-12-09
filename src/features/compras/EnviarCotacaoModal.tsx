import { useMemo, useState } from 'react'
import { avisar } from '../../store/confirmStore'
import { formatarWhatsapp } from '../reservas/whatsapp'
import { agruparNecessidade, linkWhatsapp, mensagemDeCotacao, type FornecedorComProdutos, type NecessidadeItem } from './fornecedorHelpers'

// Manda, a cada fornecedor, a lista do que falta dos produtos que ele vende, pra
// pedir o preço. O app não envia nada sozinho: abre o WhatsApp com a mensagem
// pronta e a pessoa confirma o envio (ou copia o texto).
export function EnviarCotacaoModal({
  itens,
  fornecedores,
  onClose,
}: {
  itens: NecessidadeItem[]
  fornecedores: FornecedorComProdutos[]
  onClose: () => void
}) {
  const { porFornecedor, semFornecedor } = useMemo(() => agruparNecessidade(itens, fornecedores), [itens, fornecedores])
  const [enviados, setEnviados] = useState<Set<string>>(new Set())

  function marcarEnviado(id: string) {
    setEnviados((s) => new Set(s).add(id))
  }

  // Fila: cada toque abre o WhatsApp do próximo fornecedor com a mensagem já
  // pronta (o navegador só deixa abrir uma conversa por toque).
  const fila = porFornecedor.filter(({ fornecedor, itens: meus }) => linkWhatsapp(fornecedor.telefone, mensagemDeCotacao(fornecedor, meus)))
  const proximo = fila.find(({ fornecedor }) => !enviados.has(fornecedor.id))

  function enviarProximo() {
    if (!proximo) return
    const link = linkWhatsapp(proximo.fornecedor.telefone, mensagemDeCotacao(proximo.fornecedor, proximo.itens))
    if (!link) return
    marcarEnviado(proximo.fornecedor.id)
    window.open(link, '_blank', 'noreferrer')
  }

  async function copiar(id: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      marcarEnviado(id)
      void avisar('Mensagem copiada. Cole no WhatsApp ou no e-mail do fornecedor.')
    } catch {
      window.alert('Não foi possível copiar. Use o botão do WhatsApp.')
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>Enviar aos fornecedores</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body">
          <p className="field-hint">
            Cada fornecedor recebe só os produtos que ele vende. O WhatsApp abre com a mensagem pronta — é só conferir e enviar.
          </p>

          {fornecedores.length === 0 && <div className="empty-state">Cadastre fornecedores em Compras → Fornecedores para enviar.</div>}
          {fornecedores.length > 0 && porFornecedor.length === 0 && (
            <div className="empty-state">Nenhum fornecedor cadastrado vende estes produtos.</div>
          )}

          {fila.length > 1 && (
            <div style={{ marginBottom: 12 }}>
              {proximo ? (
                <button type="button" className="btn btn-primary" onClick={enviarProximo}>
                  Enviar pelo WhatsApp: {proximo.fornecedor.nome} ({enviados.size + 1} de {fila.length})
                </button>
              ) : (
                <span className="badge-status badge-status-ativa">Todos os WhatsApps foram abertos</span>
              )}
            </div>
          )}

          <div className="manage-list">
            {porFornecedor.map(({ fornecedor, itens: meus }) => {
              const texto = mensagemDeCotacao(fornecedor, meus)
              const link = linkWhatsapp(fornecedor.telefone, texto)
              const feito = enviados.has(fornecedor.id)
              return (
                <div className="manage-row" key={fornecedor.id} style={{ display: 'block' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <div>
                      <strong>{fornecedor.nome}</strong>
                      <div className="field-hint">
                        {fornecedor.responsavel ? `${fornecedor.responsavel} · ` : ''}
                        {fornecedor.telefone ? formatarWhatsapp(fornecedor.telefone) : 'sem telefone'} · {meus.length}{' '}
                        {meus.length === 1 ? 'produto' : 'produtos'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      {feito && <span className="badge-status badge-status-ativa">Aberto</span>}
                      {link ? (
                        <a className="btn btn-primary" href={link} target="_blank" rel="noreferrer" onClick={() => marcarEnviado(fornecedor.id)}>
                          WhatsApp
                        </a>
                      ) : (
                        <span className="field-hint">Cadastre o telefone para enviar</span>
                      )}
                      <button type="button" className="btn btn-ghost" onClick={() => copiar(fornecedor.id, texto)}>
                        Copiar
                      </button>
                    </div>
                  </div>
                  <pre className="field-hint" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: '8px 0 0' }}>
                    {texto}
                  </pre>
                </div>
              )
            })}
          </div>

          {semFornecedor.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <h4 className="section-label">Sem fornecedor cadastrado ({semFornecedor.length})</h4>
              <p className="field-hint">{semFornecedor.map((it) => it.title).join(', ')}</p>
              <p className="field-hint">Inclua estes produtos em algum fornecedor (Compras → Fornecedores) para poder enviar.</p>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
