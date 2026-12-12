import { useMemo, useState } from 'react'
import { SEM_CATEGORIA, categoriasPresentes, filtrarPorCategoria } from './estoqueHelpers'
import type { EstoqueItemRow } from '../../types/database'

// Estado da caixa "filtrar por categoria" para qualquer lista de produtos:
// devolve os itens já filtrados e as props do <CategoriaFiltroSelect>.
export function useFiltroCategoria<T extends Pick<EstoqueItemRow, 'produto_categoria'>>(itens: T[]) {
  const [escolhida, setEscolhida] = useState('Todas')
  const categorias = useMemo(() => categoriasPresentes(itens), [itens])
  const temSemCategoria = itens.some((it) => !it.produto_categoria)
  // Trocou o setor e a categoria escolhida não existe mais: volta para "Todas".
  const existe = categorias.includes(escolhida) || (escolhida === SEM_CATEGORIA && temSemCategoria)
  const value = existe ? escolhida : 'Todas'
  const filtrados = useMemo(() => filtrarPorCategoria(itens, value), [itens, value])
  return { filtrados, filtro: { value, onChange: setEscolhida, categorias, temSemCategoria } }
}

// Num <select>, o produto já escolhido continua na lista mesmo fora do filtro.
export function comSelecionado<T extends { id: string }>(filtrados: T[], todos: T[], id: string): T[] {
  if (!id || filtrados.some((it) => it.id === id)) return filtrados
  const escolhido = todos.find((it) => it.id === id)
  return escolhido ? [escolhido, ...filtrados] : filtrados
}
