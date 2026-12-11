import { useNavigate } from 'react-router-dom'

// Volta para o hub do Financeiro (cada parte é uma rota, então o botão
// "voltar" do navegador e o recarregar da página também funcionam).
export function FinanceiroAbas() {
  const navigate = useNavigate()
  return (
    <div style={{ marginBottom: 12 }}>
      <button type="button" className="btn btn-ghost" onClick={() => navigate('/financeiro')}>
        ← Voltar
      </button>
    </div>
  )
}
