import { useState } from 'react'
import { isFullAdmin, isManager, useAuthStore } from '../../store/authStore'
import { Icon, type IconName } from '../../components/Icon'
import { CotacoesTab } from '../estoque/CotacoesTab'
import { PedidosCompraTab } from '../estoque/PedidosCompraTab'
import { ReceberMercadoriaTab } from '../estoque/ReceberMercadoriaTab'
import { usePedidosCompraRealtime } from '../estoque/usePedidosCompra'
import { useEstoqueRealtime } from '../estoque/useEstoque'
import { FornecedoresTab } from './FornecedoresTab'
import { ListaComprasTab } from './ListaComprasTab'

type ComprasTab = 'hub' | 'fornecedores' | 'lista' | 'cotacao' | 'pedidos' | 'receber'

const SUBMENU: { key: Exclude<ComprasTab, 'hub'>; title: string; desc: string; icon: IconName; nivel: 'todos' | 'gestor' | 'admin' }[] = [
  { key: 'fornecedores', title: 'Cadastrar Fornecedor', desc: 'Contato e produtos que cada um vende', icon: 'estoque-cadastrar', nivel: 'admin' },
  { key: 'lista', title: 'Lista de Compras', desc: 'O que está abaixo do estoque médio', icon: 'estoque-compras', nivel: 'gestor' },
  { key: 'cotacao', title: 'Cotação', desc: 'Preços por fornecedor e escolha da compra', icon: 'estoque-limites', nivel: 'admin' },
  { key: 'pedidos', title: 'Pedidos de Compra', desc: 'Pedidos feitos e entregas marcadas', icon: 'estoque-retirada', nivel: 'admin' },
  { key: 'receber', title: 'Receber Mercadoria', desc: 'Conferir quantidade e qualidade dos pedidos', icon: 'estoque-entrada', nivel: 'todos' },
]

// Ciclo de compra num módulo só: quem vende (Fornecedor), o que falta (Lista),
// quanto custa (Cotação), o que foi pedido (Pedidos) e o que chegou (Receber).
// Lista: Administração e Gestor de setor; Fornecedor/Cotação/Pedidos: só a
// Administração; Receber: qualquer perfil (como era no Estoque).
export function ComprasPage() {
  const profile = useAuthStore((s) => s.profile)
  const admin = isFullAdmin(profile)
  const gestor = isManager(profile, undefined)
  useEstoqueRealtime()
  usePedidosCompraRealtime()

  const [tab, setTab] = useState<ComprasTab>('hub')

  const podeVer = (n: (typeof SUBMENU)[number]['nivel']) => n === 'todos' || (n === 'gestor' && gestor) || (n === 'admin' && admin)
  const visiveis = SUBMENU.filter((s) => podeVer(s.nivel))
  const ativo = SUBMENU.find((s) => s.key === tab)
  // Guarda: se perdeu o papel numa tela restrita, volta pro menu.
  const activeTab: ComprasTab = ativo && !podeVer(ativo.nivel) ? 'hub' : tab

  return (
    <div className="container">
      <div className="checklist-header">
        <div>
          <h2 className="page-title">Compras</h2>
          <p className="page-subtitle">Fornecedores, cotações, pedidos e recebimento</p>
        </div>
        {activeTab !== 'hub' && (
          <button className="btn btn-ghost" onClick={() => setTab('hub')}>
            ← Voltar
          </button>
        )}
      </div>

      {activeTab === 'hub' && (
        <div className="modules-grid">
          {visiveis.map((s) => (
            <button key={s.key} className="module-btn" onClick={() => setTab(s.key)}>
              <Icon name={s.icon} className="module-icon" />
              <span className="module-title">{s.title}</span>
              <span className="module-desc">{s.desc}</span>
            </button>
          ))}
        </div>
      )}

      {activeTab === 'fornecedores' && <FornecedoresTab />}
      {activeTab === 'lista' && <ListaComprasTab />}
      {activeTab === 'cotacao' && <CotacoesTab />}
      {activeTab === 'pedidos' && <PedidosCompraTab />}
      {activeTab === 'receber' && <ReceberMercadoriaTab />}
    </div>
  )
}
