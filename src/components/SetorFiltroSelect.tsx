// Caixa de seleção "Setor" (Todos + os setores que a pessoa enxerga), usada pra
// filtrar listas inteiras — Checklist e as telas do Estoque.
export function SetorFiltroSelect<T extends string>({
  value,
  onChange,
  setores,
  label = 'Setor',
}: {
  value: T | 'Todos'
  onChange: (v: T | 'Todos') => void
  setores: readonly T[]
  label?: string
}) {
  return (
    <div className="field" style={{ maxWidth: 240, marginBottom: 16 }}>
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value as T | 'Todos')}>
        <option value="Todos">Todos</option>
        {setores.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </div>
  )
}
