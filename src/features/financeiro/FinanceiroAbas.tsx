import { useLocation, useNavigate } from 'react-router-dom'

// Alterna entre as partes do Financeiro (cada uma é uma rota, então o
// botão "voltar" e o recarregar da página mantêm onde a pessoa estava).
export function FinanceiroAbas() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const emCmv = pathname.startsWith('/financeiro/cmv')
  const emExtrato = pathname.startsWith('/financeiro/entradas-saidas')

  return (
    <div className="sector-filter" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
      <button type="button" className={`sector-filter-btn ${!emCmv && !emExtrato ? 'active' : ''}`} onClick={() => navigate('/financeiro')}>
        Contas a pagar
      </button>
      <button type="button" className={`sector-filter-btn ${emCmv ? 'active' : ''}`} onClick={() => navigate('/financeiro/cmv')}>
        CMV
      </button>
      <button
        type="button"
        className={`sector-filter-btn ${emExtrato ? 'active' : ''}`}
        onClick={() => navigate('/financeiro/entradas-saidas')}
      >
        Entradas e saídas
      </button>
    </div>
  )
}
