import { useNavigate } from 'react-router-dom'
import { Icon, type IconName } from '../../components/Icon'

const SUBMENU: { to: string; title: string; desc: string; icon: IconName }[] = [
  { to: '/financeiro/contas-a-pagar', title: 'Contas a pagar', desc: 'Notas, vencimentos e pagamentos', icon: 'financeiro-contas' },
  { to: '/financeiro/cmv', title: 'CMV', desc: 'Custo da mercadoria vendida', icon: 'financeiro-cmv' },
  { to: '/financeiro/entradas-saidas', title: 'Entradas e saídas', desc: 'Extrato bancário, destinatários e recorrentes', icon: 'financeiro-extrato' },
]

// Página inicial do Financeiro: mesmo formato do hub do Estoque (grade de
// botões com ícone). Cada botão abre uma rota própria.
export function FinanceiroHubPage() {
  const navigate = useNavigate()
  return (
    <div className="container">
      <div className="checklist-header">
        <div>
          <h2 className="page-title">Financeiro</h2>
          <p className="page-subtitle">Contas, custos e movimentação bancária</p>
        </div>
      </div>
      <div className="modules-grid">
        {SUBMENU.map((s) => (
          <button key={s.to} className="module-btn" onClick={() => navigate(s.to)}>
            <Icon name={s.icon} className="module-icon" />
            <span className="module-title">{s.title}</span>
            <span className="module-desc">{s.desc}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
