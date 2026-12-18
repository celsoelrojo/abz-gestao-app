import { Navigate, Route, Routes } from 'react-router-dom'
import { isFreelancer, isFullAdmin, useAuthStore } from './store/authStore'
import { useSessionSync } from './features/auth/useSession'
import { LoginPage } from './features/auth/LoginPage'
import { ConfirmModal } from './components/ConfirmModal'
import { ProtectedRoute } from './components/ProtectedRoute'
import { TopBar } from './components/TopBar'
import { ChecklistPage } from './features/checklist/ChecklistPage'
import { ContasPage } from './features/contas/ContasPage'
import { PrinterConfigPage } from './features/printing/PrinterConfigPage'
import { EstoquePage } from './features/estoque/EstoquePage'
import { ComprasPage } from './features/compras/ComprasPage'
import { ReservasPage } from './features/reservas/ReservasPage'
import { FichasTecnicasPage } from './features/fichas/FichasTecnicasPage'
import { FichasProducaoPage } from './features/fichas/FichasProducaoPage'
import { CardapioPage } from './features/cardapio/CardapioPage'
import { RequisicoesPage } from './features/requisicoes/RequisicoesPage'
import { FinanceiroPage } from './features/financeiro/FinanceiroPage'
import { FinanceiroHubPage } from './features/financeiro/FinanceiroHubPage'
import { CmvPage } from './features/financeiro/CmvPage'
import { EntradasSaidasPage } from './features/financeiro/EntradasSaidasPage'
import { VendasPage } from './features/financeiro/VendasPage'
import { MapasPage } from './features/mapas/MapasPage'
import { FreelancerPage } from './features/freelancer/FreelancerPage'
import { PopsPage } from './features/pops/PopsPage'
import { AuditoriaPage } from './features/auditoria/AuditoriaPage'
import { AutorizacoesPage } from './features/autorizacoes/AutorizacoesPage'
import { NotificacoesPage } from './features/notificacoes/NotificacoesPage'
import { useSolicitacoesRealtime } from './features/autorizacoes/useSolicitacoes'
import { SobreNosPage } from './features/sobrenos/SobreNosPage'
import { HomePage } from './features/home/HomePage'

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="view active" style={{ minHeight: '100vh' }}>
      <TopBar />
      {children}
    </div>
  )
}

export default function App() {
  useSessionSync()
  useSolicitacoesRealtime()
  const session = useAuthStore((s) => s.session)
  const profile = useAuthStore((s) => s.profile)
  const isAdmin = isFullAdmin(profile)
  // Perfil freelancer é restrito por padrão a Checklist + Sobre nós (Home
  // dedicada, ver FreelancerHomePage) — pedido do usuário foi "nada de
  // Estoque, Fichas, Mapas...". As rotas abaixo cobrem a navegação direta
  // por URL; a RLS dessas tabelas ainda enxerga pelo `setor` (não pelo
  // `role`), então isto aqui NÃO é a barreira de segurança de verdade pra
  // quem chamar a API direto — só a UI. Ver nota no resumo desta sessão.
  const freelancer = isFreelancer(profile)

  return (
    <>
    <Routes>
      {/* Login bem-sucedido só atualiza o estado (session) — sem este
          redirecionamento, quem ficasse na URL /login nunca saía de lá
          sozinho depois de autenticar. */}
      <Route path="/login" element={session ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Shell>
              <HomePage />
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/checklist"
        element={
          <ProtectedRoute>
            <Shell>
              <ChecklistPage />
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/contas"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <ContasPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/estoque"
        element={
          <ProtectedRoute>
            <Shell>{!freelancer ? <EstoquePage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/compras"
        element={
          <ProtectedRoute>
            <Shell>{!freelancer ? <ComprasPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/reservas"
        element={
          <ProtectedRoute>
            <Shell>{(isAdmin || profile?.setor === 'Salão') && !freelancer ? <ReservasPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/fichas-tecnicas"
        element={
          <ProtectedRoute>
            <Shell>
              {(isAdmin || profile?.setor === 'Bar' || profile?.setor === 'Cozinha') && !freelancer ? (
                <FichasTecnicasPage />
              ) : (
                <Navigate to="/" replace />
              )}
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/fichas-producao"
        element={
          <ProtectedRoute>
            <Shell>
              {(isAdmin || profile?.setor === 'Bar' || profile?.setor === 'Cozinha') && !freelancer ? (
                <FichasProducaoPage />
              ) : (
                <Navigate to="/" replace />
              )}
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/cardapio-raf"
        element={
          <ProtectedRoute>
            <Shell>
              {(isAdmin || profile?.setor === 'Cozinha') && !freelancer ? <CardapioPage /> : <Navigate to="/" replace />}
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/requisicao"
        element={
          <ProtectedRoute>
            <Shell>{!freelancer ? <RequisicoesPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/mapas"
        element={
          <ProtectedRoute>
            <Shell>{!freelancer ? <MapasPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/financeiro"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <FinanceiroHubPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/financeiro/compras"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <FinanceiroPage key="compras" tipo="compras" /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/financeiro/despesas"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <FinanceiroPage key="despesas" tipo="despesas" /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route path="/financeiro/contas-a-pagar" element={<Navigate to="/financeiro/compras" replace />} />
      <Route
        path="/financeiro/cmv"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <CmvPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/financeiro/vendas"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <VendasPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/financeiro/entradas-saidas"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <EntradasSaidasPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/freelancer"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <FreelancerPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/pops"
        element={
          <ProtectedRoute>
            <Shell>{!freelancer ? <PopsPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/notificacoes"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <NotificacoesPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/autorizacoes"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <AutorizacoesPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/auditoria"
        element={
          <ProtectedRoute>
            <Shell>{isAdmin ? <AuditoriaPage /> : <Navigate to="/" replace />}</Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/sobre-nos"
        element={
          <ProtectedRoute>
            <Shell>
              <SobreNosPage />
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/impressao"
        element={
          <ProtectedRoute>
            <Shell>
              <PrinterConfigPage />
            </Shell>
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    <ConfirmModal />
    </>
  )
}
