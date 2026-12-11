import type { EstoqueCategoria } from '../../types/database'
import { SETORES_COMPARTILHAVEIS } from './setoresProduto'

// "Também aparece no estoque de": marca os outros setores que usam o produto.
export function SetoresExtrasField({
  dono,
  value,
  onChange,
}: {
  dono: EstoqueCategoria
  value: EstoqueCategoria[]
  onChange: (next: EstoqueCategoria[]) => void
}) {
  const opcoes = SETORES_COMPARTILHAVEIS.filter((s) => s !== dono)
  if (!SETORES_COMPARTILHAVEIS.includes(dono)) return null
  return (
    <div className="field">
      <label>Também aparece no estoque de</label>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {opcoes.map((s) => (
          <label key={s} style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
            <input
              type="checkbox"
              checked={value.includes(s)}
              onChange={(e) => onChange(e.target.checked ? [...value, s] : value.filter((x) => x !== s))}
            />
            {s}
          </label>
        ))}
      </div>
      <span className="field-hint">Mesmo produto e mesmo saldo nos setores marcados: entrada e retirada de qualquer um deles mexem no mesmo estoque.</span>
    </div>
  )
}
