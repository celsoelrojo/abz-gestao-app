import { useState } from 'react'
import { isFullAdmin, isManager, useAuthStore } from '../../store/authStore'
import { Icon, type IconName } from '../../components/Icon'
import { ReceberMercadoriaTab } from '../estoque/ReceberMercadoriaTab'
import { usePedidosCompraRealtime } from '../estoque/usePedidosCompra'
import { useEstoqueRealtime } from '../estoque/useEstoque'
import { FornecedoresTab } from './FornecedoresTab'
import { ListaComprasTab } from './ListaComprasTab'

type ComprasTab = 'hub' | 'fornecedores' | 'lista' | 'receber'

const SUBMENU: { key: Exclude<ComprasTab, 'hub'>; title: string; desc: string; icon: IconName; nivel: 'todos' | 'gestor' | 'admin' }[] = [
  { key: 'fornecedores', title: 'Cadastrar Fornecedor', desc: 'Contato e produtos que cada um vende', icon: 'estoque-cadastrar', nivel: 'admin' },
  { key: 'lista', title: 'Lista de Compras', desc: 'O que falta, cotações e onde comprar', icon: 'estoque-compras', nivel: 'gestor' },
  { key: 'receber', title: 'Receber Mercadoria', desc: 'Conferir os pedidos com o espelho', icon: 'estoque-entrada', nivel: 'todos' },
]

// Ciclo de compra num módulo só: quem vende (Fornecedor), o que falta e quanto
// custa (Lista, com as cotações) e o que chegou (Receber). Lista: Administração e
// Gestor de setor (cotações só a Administração); Receber: qualquer perfil.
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
          <p className="page-subtitle">Fornecedores, lista de compras e recebimento</p>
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
      {activeTab === 'receber' && <ReceberMercadoriaTab />}
    </div>
  )
}
