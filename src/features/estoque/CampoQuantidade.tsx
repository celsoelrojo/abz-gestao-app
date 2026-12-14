import { useState, type InputHTMLAttributes } from 'react'
import { daBase, opcoesDeQuantidade, paraBase, usaConteudo, type ProdutoMedido } from './subUnidade'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  /** Só a unidade (telas de estoque) ou o produto inteiro (fichas, que usam o conteúdo da garrafa). */
  unidade?: string | null
  produto?: ProdutoMedido | null
  valor: string
  onValor: (v: string) => void
}

export function CampoQuantidade({ unidade, produto, valor, onValor, min, step, ...input }: Props) {
  // null = automático: menor que 1 abre em ml/g (0,45 L aparece como 450 ml);
  // campo vazio de produto em garrafa também começa em ml/g.
  const [escolha, setEscolha] = useState<number | null>(null)
  // Guarda o que foi digitado, para "1." não virar "1" no meio da digitação.
  const [texto, setTexto] = useState<{ t: string; base: string } | null>(null)
  const medido = produto ?? ({ unidade } as ProdutoMedido)
  const opcoes = opcoesDeQuantidade(medido)
  const automatica = valor === '' ? (usaConteudo(medido) ? 1 : 0) : Number(valor) > 0 && Number(valor) < 1 ? 1 : 0
  const indice = opcoes.length === 0 ? 0 : Math.min(escolha ?? automatica, opcoes.length - 1)
  const fator = opcoes[indice]?.fator ?? 1
  const convertido = fator !== 1
  const exibido = texto && texto.base === valor ? texto.t : daBase(valor, fator)

  const campo = (
    <input
      {...input}
      type="number"
      min={convertido ? 0 : min}
      step={convertido ? 'any' : step}
      value={exibido}
      onChange={(e) => {
        const base = paraBase(e.target.value, fator)
        // Fixa a unidade, para ela não mudar enquanto a pessoa digita.
        setEscolha(indice)
        setTexto({ t: e.target.value, base })
        onValor(base)
      }}
    />
  )
  if (opcoes.length === 0) return campo
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'grid' }}>{campo}</div>
      <select
        aria-label="Unidade da quantidade"
        value={indice}
        onChange={(e) => {
          setTexto(null)
          setEscolha(Number(e.target.value))
        }}
        style={{ width: 'auto' }}
      >
        {opcoes.map((o, i) => (
          <option key={o.rotulo} value={i}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </div>
  )
}
