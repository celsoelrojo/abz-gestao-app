import type { EstoqueCategoria, EstoqueItemRow } from '../../types/database'

// Produto usado por mais de um setor (0064): um só cadastro e um só saldo,
// que aparece no estoque de cada setor. `categoria` é o setor dono do
// cadastro; `setores_extras`, os outros setores que também usam o produto.
type ComSetores = Pick<EstoqueItemRow, 'categoria'> & { setores_extras?: EstoqueCategoria[] | null }

// Setores que podem ser marcados como "também usa" (os transversais Material
// de Limpeza/Outros já são do Administrador).
export const SETORES_COMPARTILHAVEIS: EstoqueCategoria[] = ['Bar', 'Cozinha', 'Salão']

export function setoresDoItem(item: ComSetores): EstoqueCategoria[] {
  return [item.categoria, ...(item.setores_extras ?? []).filter((s) => s !== item.categoria)]
}

export function itemNoSetor(item: ComSetores, setor: EstoqueCategoria | string): boolean {
  return item.categoria === setor || (item.setores_extras ?? []).includes(setor as EstoqueCategoria)
}

export function itemVisivelPara(item: ComSetores, setores: readonly EstoqueCategoria[]): boolean {
  return setoresDoItem(item).some((s) => setores.includes(s))
}

export function rotuloSetores(item: ComSetores): string {
  return setoresDoItem(item).join(' + ')
}
