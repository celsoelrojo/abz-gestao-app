import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { mensagemDeErro } from '../../lib/mensagemDeErro'
import { CATEGORIAS_SAIDA, SEM_CATEGORIA, type Destinatario } from './destinatariosHelpers'
import { DESTINATARIOS_KEY, salvarCategoriaDestinatario } from './useExtrato'

// Escolher a categoria de um destinatário vale para todos os pagamentos dele.
export function CategoriaDestinatarioSelect({ destinatario: d }: { destinatario: Destinatario }) {
  const queryClient = useQueryClient()
  const [salvando, setSalvando] = useState(false)

  async function escolher(categoria: string) {
    if (!categoria || categoria === d.categoria && d.origemCategoria === 'manual') return
    setSalvando(true)
    try {
      await salvarCategoriaDestinatario(d, categoria)
      await queryClient.invalidateQueries({ queryKey: DESTINATARIOS_KEY })
    } catch (err) {
      window.alert(mensagemDeErro(err, 'Não foi possível salvar a categoria.'))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 170 }}>
      <select
        value={d.categoria === SEM_CATEGORIA ? '' : d.categoria}
        disabled={salvando}
        onChange={(e) => escolher(e.target.value)}
        aria-label={`Categoria de ${d.nome}`}
      >
        <option value="">Sem categoria</option>
        {CATEGORIAS_SAIDA.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      {d.origemCategoria === 'sugerida' && (
        <span className="field-hint" style={{ margin: 0 }}>
          sugerida —{' '}
          <button type="button" className="btn btn-ghost" style={{ padding: '0 4px', minHeight: 0 }} onClick={() => escolher(d.categoria)}>
            confirmar
          </button>
        </span>
      )}
    </div>
  )
}
