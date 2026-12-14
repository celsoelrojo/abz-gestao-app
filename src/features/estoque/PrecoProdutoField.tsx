import type { usePrecoProduto } from './usePrecoProduto'
import type { EstoqueUnidade } from '../../types/database'

export function PrecoProdutoField({ preco, unidade }: { preco: ReturnType<typeof usePrecoProduto>; unidade: EstoqueUnidade }) {
  if (!preco.admin) return null
  return (
    <div className="field">
      <label>Preço por {unidade.toLowerCase()} (R$)</label>
      <input type="number" min="0" step="any" value={preco.valor} onChange={(e) => preco.onChange(e.target.value)} placeholder="ex.: 4,50" />
      <span className="field-hint">Usado nas fichas. Cada nota de compra lançada atualiza este valor.</span>
    </div>
  )
}
