import { isFullAdmin } from '../../store/authStore'
import type { EstoqueCategoria, ProfileRow } from '../../types/database'
import { ESTOQUE_CATEGORIAS } from './estoqueConstants'

// Administrador enxerga as 5 categorias (incluindo as transversais Material
// de Limpeza/Outros, que nunca batem com o setor de ninguém); qualquer outro
// perfil só a própria — mesma regra que a RLS já aplica no banco (esta
// função é só pra montar a UI, a permissão de verdade é sempre a RLS).
export function visibleCategorias(profile: ProfileRow | null): EstoqueCategoria[] {
  if (isFullAdmin(profile)) return ESTOQUE_CATEGORIAS
  return profile?.setor ? [profile.setor] : []
}

// Gestor de Cozinha também cuida do Material de Limpeza (ajuste de estoque).
export function setoresDoEstoque(profile: ProfileRow | null): EstoqueCategoria[] {
  const base = visibleCategorias(profile)
  return profile?.role === 'gestor_cozinha' ? [...base, 'Material de Limpeza'] : base
}

// Ajuste de quantidade: Administrador/Gestor Geral e Gestor de Cozinha (nos setores acima).
export function podeAjustarEstoque(profile: ProfileRow | null): boolean {
  return isFullAdmin(profile) || profile?.role === 'gestor_cozinha'
}
