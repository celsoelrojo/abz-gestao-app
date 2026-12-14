import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  ESTOQUE_CATEGORIAS,
  ESTOQUE_CONDICOES_ARMAZENAMENTO,
  ESTOQUE_TIPOS_PRODUTO,
  ESTOQUE_UNIDADES_COM_VOLUME_PROPRIO,
  ESTOQUE_UNIDADES_EMBALAGEM,
  ESTOQUE_UNIDADES_PRODUTO,
  ESTOQUE_UNIDADE_SIGLA,
} from '../estoque/estoqueConstants'
import { ESTOQUE_ITENS_KEY, criarProdutoEstoque, taxonomiaValores, useTaxonomias } from '../estoque/useEstoque'
import { VolumeProprioFields } from '../estoque/VolumeProprioFields'
import { explicarErro } from './explicarErro'
import type {
  EstoqueCategoria,
  EstoqueCondicaoArmazenamento,
  EstoqueItemRow,
  EstoqueTipoProduto,
  EstoqueUnidade,
} from '../../types/database'

// Cadastro de um produto sem sair da conferência da nota: já vem com o nome e a
// unidade lidos, e ao salvar o item da nota fica vinculado a ele. O preço não é
// pedido: a própria nota grava o custo quando dá entrada no estoque.
export function NovoProdutoNotaModal({
  nomeInicial,
  unidadeInicial,
  onCriado,
  onClose,
}: {
  nomeInicial: string
  unidadeInicial: EstoqueUnidade
  onCriado: (produto: EstoqueItemRow) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { data: taxonomias } = useTaxonomias('estoque')
  const [nome, setNome] = useState(nomeInicial)
  const [marca, setMarca] = useState('')
  const [setor, setSetor] = useState<EstoqueCategoria>('Bar')
  const [tipo, setTipo] = useState<EstoqueTipoProduto>('Matéria Prima')
  const [categoria, setCategoria] = useState('')
  const [unidade, setUnidade] = useState<EstoqueUnidade>(unidadeInicial)
  const [volume, setVolume] = useState('')
  const [volumeUnidade, setVolumeUnidade] = useState<EstoqueUnidade | ''>('')
  const [porEmbalagem, setPorEmbalagem] = useState('')
  const [condicao, setCondicao] = useState<EstoqueCondicaoArmazenamento | ''>('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const categorias = useMemo(() => taxonomiaValores(taxonomias ?? [], setor, 'categoria'), [taxonomias, setor])
  const temVolume = ESTOQUE_UNIDADES_COM_VOLUME_PROPRIO.includes(unidade) && volume.trim() !== ''
  const valido = !!nome.trim() && !!condicao && (!temVolume || !!volumeUnidade)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!valido || !condicao) return
    setErro(null)
    setSalvando(true)
    try {
      const produto = await criarProdutoEstoque({
        categoria: setor,
        title: nome,
        tipoProduto: tipo,
        marca: marca.trim() || null,
        produtoCategoria: categoria || null,
        subcategoria: null,
        unidade,
        volumePadrao: temVolume ? Number(volume) : null,
        volumePadraoUnidade: temVolume && volumeUnidade ? volumeUnidade : null,
        unidadesPorEmbalagem: ESTOQUE_UNIDADES_EMBALAGEM.includes(unidade) && porEmbalagem.trim() !== '' ? Number(porEmbalagem) : null,
        condicaoArmazenamento: condicao,
        prazoValidade: null,
        unidadeValidade: null,
        fichaProducaoId: null,
      })
      await queryClient.invalidateQueries({ queryKey: ESTOQUE_ITENS_KEY })
      onCriado(produto)
    } catch (err) {
      setErro(explicarErro(err, 'Não foi possível cadastrar o produto'))
      setSalvando(false)
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <h3>Adicionar produto no estoque</h3>
          <button type="button" className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <form className="modal-body" onSubmit={salvar}>
          <div className="field">
            <label>Nome do produto *</label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="field">
            <label>Marca</label>
            <input value={marca} onChange={(e) => setMarca(e.target.value.toUpperCase())} style={{ textTransform: 'uppercase' }} />
          </div>
          <div className="field-row">
            <div className="field">
              <label>Setor *</label>
              <select
                value={setor}
                onChange={(e) => {
                  setSetor(e.target.value as EstoqueCategoria)
                  setCategoria('')
                }}
              >
                {ESTOQUE_CATEGORIAS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Tipo *</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as EstoqueTipoProduto)}>
                {ESTOQUE_TIPOS_PRODUTO.filter((t) => t !== 'Remanufaturado').map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Categoria</label>
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Sem categoria</option>
              {categorias.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Unidade de medida *</label>
            <select
              value={unidade}
              onChange={(e) => {
                setUnidade(e.target.value as EstoqueUnidade)
                setVolume('')
                setVolumeUnidade('')
                setPorEmbalagem('')
              }}
            >
              {ESTOQUE_UNIDADES_PRODUTO.map((u) => (
                <option key={u} value={u}>
                  {u} ({ESTOQUE_UNIDADE_SIGLA[u]})
                </option>
              ))}
            </select>
          </div>
          <VolumeProprioFields
            unidade={unidade}
            volumePadrao={volume}
            onVolumePadrao={setVolume}
            volumePadraoUnidade={volumeUnidade}
            onVolumePadraoUnidade={setVolumeUnidade}
            unidadesPorEmbalagem={porEmbalagem}
            onUnidadesPorEmbalagem={setPorEmbalagem}
          />
          <div className="field">
            <label>Condição de armazenamento *</label>
            <select value={condicao} onChange={(e) => setCondicao(e.target.value as EstoqueCondicaoArmazenamento)}>
              <option value="" disabled>
                Selecione...
              </option>
              {ESTOQUE_CONDICOES_ARMAZENAMENTO.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          {erro && <p className="login-error">{erro}</p>}
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={!valido || salvando}>
              {salvando ? 'Salvando...' : 'Adicionar e vincular'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
