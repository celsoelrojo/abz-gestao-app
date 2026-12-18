// Tipos escritos à mão pra bater com as migrations (supabase/migrations/),
// seguindo o MESMO formato que `supabase gen types typescript` gera de
// verdade (Row/Insert/Update/Relationships por tabela, + Views/Functions/
// Enums/CompositeTypes) — assim o supabase-js resolve os tipos de
// from()/rpc() corretamente. Assim que houver um projeto Supabase real,
// troque por tipos gerados de verdade:
// `npx supabase gen types typescript --project-id SEU_ID > src/types/database.ts`
// Cobre por enquanto as tabelas/funções já usadas pelos módulos de
// referência (profiles, checklist, printers/print_jobs).
//
// IMPORTANTE: use sempre `type X = {...}`, nunca `interface X {...}` aqui.
// Interfaces não recebem a "implicit index signature" que os object types
// ganham, então falham silenciosamente o constraint `Record<string, unknown>`
// do GenericTable/GenericSchema do postgrest-js — e todo o schema colapsa
// para `never`, quebrando o tipo de insert/update/rpc (mas não de select).

export type UserRole =
  | 'administrador'
  | 'gestor_geral'
  | 'gestor_bar'
  | 'gestor_cozinha'
  | 'gestor_salao'
  | 'bar'
  | 'cozinha'
  | 'salao'
  | 'freelancer'

export type Setor = 'Bar' | 'Cozinha' | 'Salão'
export type Periodicidade = 'Diária' | 'Semanal' | 'Quinzenal' | 'Mensal' | 'A cada turno' | 'Única'
export type Weekday = 'Segunda' | 'Terça' | 'Quarta' | 'Quinta' | 'Sexta' | 'Sábado' | 'Domingo'

export type ProfileRow = {
  id: string
  nome: string
  username: string
  role: UserRole
  setor: Setor | null
  status: 'ativa' | 'pendente' | 'bloqueada'
  created_at: string
  updated_at: string
}

export type ChecklistTaskRow = {
  id: number
  setor: Setor
  title: string
  description: string
  responsavel_nome: string
  responsavel_id: string | null
  turno: ReservaPeriodo | null
  periodicidade: Periodicidade
  dias: Weekday[]
  data_unica: string | null
  semanas_do_mes: string[]
  vinculo_tipo: string | null
  vinculo_id: string | null
  envolve_producao: boolean
  producao_vinculada_id: string | null
  foto_obrigatoria: boolean
  freelancer_pagamento: boolean
  freelancer_escala_id: string | null
  // Tarefa "Produzir RAF" gerada pelo Cardápio RAF (migration 0046).
  cardapio_id: string | null
  // Tarefa "Acompanhar reserva" gerada por reservas.acompanhamento_obs (0047).
  reserva_id: string | null
  active: boolean
  posicao: number
  created_at: string
  updated_at: string
}

export type ChecklistConclusaoRow = {
  id: string
  task_id: number
  data_referencia: string
  completed_by: string
  completed_at: string
  foto_url: string | null
  justificativa_atraso: string | null
  justificativa_atraso_missed_date: string | null
  justificativa_atraso_days_late: number | null
  justificativa_atraso_dismissed: boolean
  antecipacao_data_programada: string | null
  antecipacao_justificativa: string | null
  lote_id: string | null
  movimento_estoque_id: string | null
  created_at: string
}

// Override do responsável de uma tarefa só pra um dia — sem linha aqui,
// vale checklist_tasks.responsavel_nome (o padrão da tarefa).
// Financeiro > Entradas e saídas (0065): linha do extrato do banco.
export type ExtratoLancamentoRow = {
  id: string
  conta: string
  conta_documento: string | null
  data_hora: string
  movimentacao: 'Crédito' | 'Débito'
  tipo: string
  valor: number
  tarifa: number
  saldo_antes: number | null
  saldo_depois: number | null
  situacao: string | null
  contraparte_nome: string | null
  contraparte_documento: string | null
  contraparte_instituicao: string | null
  nosso_numero: string | null
  chave: string
  importado_por: string | null
  importado_em: string
}

// Categoria de um destinatário dos pagamentos do extrato (0066).
export type ExtratoDestinatarioRow = {
  id: string
  chave: string
  nome: string
  documento: string | null
  categoria: string
  atualizado_por: string | null
  atualizado_em: string
}

// Aviso para o Administrador (0062), ex.: gestor desativou uma tarefa.
export type AvisoAdministradorRow = {
  id: string
  tipo: string
  titulo: string
  detalhe: string | null
  setor: Setor | null
  autor_id: string | null
  autor_nome: string | null
  criado_em: string
  lido_em: string | null
  lido_por_nome: string | null
}

// Pendência do Checklist (dia programado e não feito) apagada pelo Administrador (0061).
export type ChecklistPendenciaDescartadaRow = {
  id: string
  task_id: number
  data_referencia: string
  descartada_por: string | null
  descartada_por_nome: string | null
  descartada_em: string
}

export type ChecklistResponsavelDiaRow = {
  task_id: number
  data_referencia: string
  responsavel_id: string
  responsavel_nome: string
  alterado_por: string | null
  alterado_em: string
}

// Recorte mínimo de checklist_tasks (só campos de agenda, sem título/
// descrição/responsável) devolvido por checklist_agenda_todos_setores() —
// usado pra montar a barra "tarefas gerais do estabelecimento" na Home, que
// precisa somar todos os setores mesmo a RLS de checklist_tasks só deixando
// cada perfil ver o próprio.
export type ChecklistAgendaRow = {
  id: number
  setor: Setor
  periodicidade: Periodicidade
  dias: Weekday[]
  data_unica: string | null
  semanas_do_mes: string[]
}

export type ChecklistConcluidaRow = {
  task_id: number
  setor: Setor
}

export type PrinterRow = {
  id: string
  nome: string
  modelo: string
  conexao: 'Bluetooth' | 'USB' | 'Rede'
  endereco: string | null
  linguagem: 'TSPL' | 'ZPL' | 'Outro'
  largura_mm: number
  altura_mm: number
  espacamento_mm: number
  densidade: number | null
  velocidade: number | null
  protocolo_confirmado: boolean
  ativa: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export type PrintJobRow = {
  id: string
  printer_id: string | null
  lote_id: string | null
  quantidade_etiquetas: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  conteudo: any
  status: 'Pendente' | 'Enviando' | 'Impressa' | 'Falhou' | 'Reimprimir'
  tentativas: number
  erro: string | null
  responsavel_id: string
  responsavel_nome: string
  created_at: string
  updated_at: string
  impressa_em: string | null
}

export type MapaBlockTipo = 'text' | 'image'

export type MapaBlockRow = {
  id: string
  mapa_id: string
  type: MapaBlockTipo
  title: string
  content: string | null
  image_url: string | null
  ordem: number
  created_at: string
}

export type MapaFluxogramaRow = {
  id: string
  kind: 'mapa' | 'fluxograma'
  setor: Setor
  title: string
  ordem: number
  created_at: string
  updated_at: string
}

export type PopStatus = 'rascunho' | 'publicada' | 'inativa'

export type PopCategoryRow = {
  id: string
  name: string
  ordem: number
}

export type PopResponsabilidade = { cargo: string; responsabilidade: string }
export type PopMaterial = { descricao: string }
export type PopEtapa = {
  titulo: string
  descricao: string
  tempo: string | null
  temperatura: string | null
  frequencia: string | null
  observacao: string | null
  foto_url: string | null
}
export type PopAcaoCorretiva = { descricao: string }
export type PopAnexo = { nome: string; url: string }
export type PopHistoricoTipo = 'criacao' | 'revisao' | 'publicacao'
export type PopHistoricoEntry = { data: string; tipo: PopHistoricoTipo; autor: string }
export type PopVinculoTipo = 'Mapa' | 'POP'
export type PopVinculo = { tipo: PopVinculoTipo; id: string }

export type PopRow = {
  id: string
  titulo: string
  codigo: string | null
  setor: 'Bar' | 'Cozinha' | 'Salão' | 'Geral'
  category_id: string | null
  subcategoria: string | null
  estabelecimento: string
  elaborado_por: string | null
  aprovado_por: string | null
  data_emissao: string
  versao: number
  ultima_revisao_em: string
  proxima_revisao: string | null
  status: PopStatus
  publicado_por: string | null
  publicado_em: string | null
  objetivo: string
  aplicacao: string
  setores_aplicaveis: string[]
  aplica_a_todos: boolean
  responsabilidades: PopResponsabilidade[]
  materiais: PopMaterial[]
  etapas: PopEtapa[]
  seguranca: string
  alerta_importante: string | null
  frequencia: string
  situacoes_especificas: string | null
  monitoramento: string
  responsavel_monitoramento: string | null
  checklist_vinculado_id: number | null
  local_registro: string | null
  acoes_corretivas: PopAcaoCorretiva[]
  referencias: string | null
  anexos: PopAnexo[]
  vinculos: PopVinculo[]
  historico: PopHistoricoEntry[]
  ordem: number
  created_at: string
  updated_at: string
}

export type FreelancerRow = {
  id: string
  nome: string
  setor: Setor
  funcao: string
  telefone: string
  email: string | null
  observacoes: string | null
  status: 'ativo' | 'inativo'
  profile_id: string | null
  created_at: string
  updated_at: string
}

export type FichaStatus = 'rascunho' | 'publicada' | 'inativa'

// Pedido do usuário: o ingrediente passa a ser sempre um produto já
// cadastrado no estoque (nome/unidade vêm de lá), igual ao que já foi feito
// em ProducaoIngrediente — nome/unidade livres saem daqui.
export type FichaIngredienteTecnica = {
  id: string
  estoqueItemId: string
  qtdBruta: number | null
  qtdLiquida: number | null
  fatorCorrecao: number | null
  qtdBase: number | null
  precoBase: number | null
}

export type FichaEtapa = {
  id: string
  titulo: string
  descricao: string
  imagens: string[]
}

export type FichaVinculoTipo = 'Mapa' | 'POP' | 'Ficha Técnica'

export type FichaVinculo = {
  tipo: FichaVinculoTipo
  id: string
}

export type FichaTecnicaRow = {
  id: string
  nome: string
  setor: string
  codigo: string | null
  categoria: string | null
  subcategoria: string | null
  foto_principal_url: string | null
  ingredientes: FichaIngredienteTecnica[]
  embalagem: number | null
  preco_sugerido: number | null
  etapas: FichaEtapa[]
  utensilios: string | null
  equipamentos: string | null
  padrao_apresentacao: string | null
  boas_praticas: string | null
  epis: string | null
  tempo_preparo: string | null
  alergenicos: string | null
  info_nutricional: string | null
  observacoes_gerais: string | null
  padrao_qualidade: string | null
  criterios_reprovacao: string | null
  vinculos: FichaVinculo[]
  criado_por: string | null
  criado_em: string
  ultima_revisao_em: string | null
  publicado_por: string | null
  publicado_em: string | null
  versao: number
  status: FichaStatus
  created_at: string
  updated_at: string
}

// Mesma forma da tabela base, sem embalagem/preco_sugerido e sem
// qtdBase/precoBase dentro de cada ingrediente — o que a view
// fichas_tecnicas_sem_custo devolve.
export type FichaTecnicaSemCustoRow = Omit<FichaTecnicaRow, 'embalagem' | 'preco_sugerido' | 'ingredientes'> & {
  ingredientes: Omit<FichaIngredienteTecnica, 'qtdBase' | 'precoBase'>[]
}

// Ingrediente da Ficha de Produção — reformulado a pedido do usuário: o
// produto agora É um item real do estoque (não texto livre), então nome/
// unidade vêm de lá; custo unitário é sempre "por unidade do produto
// vinculado" (kg/L/un, o que o estoque_itens.unidade daquele item disser).
export type ProducaoIngrediente = {
  id: string
  estoqueItemId: string
  quantidade: number | null
  custoUnitario: number | null
  percentualPerda: number | null
}

// Etapa do modo de preparo — reformulada a pedido do usuário: só título,
// descrição, equipamento usado e foto(s). Tempo/temperatura/utensílios/ponto
// de controle saíram do formulário (existiam antes, sem pedido explícito).
export type ProducaoEtapa = {
  id: string
  titulo: string
  descricao: string
  equipamento: string | null
  imagens: string[]
}

export type ProducaoCondicaoArmazenamento = 'Ambiente' | 'Resfriado' | 'Congelado'
export type ProducaoRendimentoUnidade = 'Litros' | 'Quilos' | 'Unidade' | 'Porção'

// Vínculo próprio da Ficha de Produção — pedido do usuário: "Mapa/POP/Ficha
// de produção" (não "Ficha Técnica" como em FichaVinculoTipo, usado só por
// fichas_tecnicas). "Ficha de Produção" como rótulo busca em Fichas Técnicas
// E Fichas de Produção publicadas — mesma semântica do vínculo do Checklist,
// ver src/lib/vinculo.ts.
export type ProducaoVinculoTipo = 'Mapa' | 'POP' | 'Ficha de Produção'
export type ProducaoVinculo = { tipo: ProducaoVinculoTipo; id: string }

export type FichaProducaoHistoricoTipo = 'criacao' | 'revisao' | 'publicacao'

export type FichaProducaoHistoricoEntry = {
  data: string
  tipo: FichaProducaoHistoricoTipo
  autor: string
}

export type UnidadeValidade = 'Horas' | 'Dias' | 'Semanas' | 'Meses'

export type FichaProducaoRow = {
  id: string
  nome: string
  setor: string
  codigo: string | null
  categoria: string | null
  foto_principal_url: string | null
  fichas_tecnicas_vinculadas: string[]
  ingredientes: ProducaoIngrediente[]
  etapas: ProducaoEtapa[]
  prazo_validade: number | null
  unidade_validade: UnidadeValidade | null
  condicao_armazenamento: ProducaoCondicaoArmazenamento | null
  temp_min: number | null
  temp_max: number | null
  tipo_recipiente: string | null
  qtd_recipientes: string | null
  validade_apos_aberto: string | null
  validade_apos_descongelamento: string | null
  instrucoes_etiqueta: string | null
  instrucoes_descarte: string | null
  qtd_lote_padrao: number | null
  unidade_rendimento: ProducaoRendimentoUnidade | null
  qtd_porcoes_unidades: number | null
  tempo_pre_preparo: string | null
  tempo_preparo: string | null
  tempo_descanso: string | null
  tempo_resfriamento: string | null
  tempo_total: string | null
  pode_ser_fracionada: boolean
  higienizacao: string | null
  epis: string | null
  cuidados_manipulacao: string | null
  padrao_esperado: string | null
  criterios_aprovacao: string | null
  acoes_corretivas: string | null
  alergenicos: string | null
  observacoes_gerais: string | null
  vinculos: ProducaoVinculo[]
  historico: FichaProducaoHistoricoEntry[]
  status: FichaStatus
  versao: number
  criado_por: string | null
  criado_em: string
  ultima_revisao_em: string | null
  publicado_por: string | null
  publicado_em: string | null
  created_at: string
  updated_at: string
}

export type FichaProducaoLoteRow = {
  id: string
  ficha_id: string
  numero_lote: string
  data_hora_producao: string
  responsavel: string
  quantidade_produzida: string
  data_hora_validade: string | null
  justificativa_alteracao: string | null
  observacao: string | null
  foto_url: string | null
  created_at: string
}

export type EstoqueCategoria = 'Bar' | 'Cozinha' | 'Salão' | 'Material de Limpeza' | 'Outros'
export type EstoqueUnidade = 'Caixa' | 'Unidade' | 'Quilo' | 'Litro' | 'Grama' | 'Mililitro' | 'Pacote' | 'Fardo'
export type MotivoRetirada = 'Produção' | 'Uso interno' | 'Perda' | 'Vencimento' | 'Quebra' | 'Transferência' | 'Outro'
export type EstoqueMovimentoTipo =
  | 'Entrada Manual'
  | 'Entrada por Produção'
  | 'Saída de Estoque'
  | 'Estorno de Retirada'
  | 'Ajuste de Estoque'
  | 'Entrada por Recebimento'
export type EstoqueTipoProduto = 'Matéria Prima' | 'Remanufaturado' | 'Pronto para Venda' | 'Consumível'
export type EstoqueCondicaoArmazenamento = 'Ambiente' | 'Refrigerado' | 'Congelado'

export type EstoqueItemRow = {
  id: string
  categoria: EstoqueCategoria
  // Outros setores que também usam o produto (mesmo saldo), 0064.
  setores_extras: EstoqueCategoria[]
  title: string
  quantidade: number
  unidade: EstoqueUnidade
  produto_categoria: string | null
  subcategoria: string | null
  min: number | null
  medio: number | null
  max: number | null
  validade: string | null
  tipo_produto: EstoqueTipoProduto
  marca: string | null
  volume_padrao: number | null
  volume_padrao_unidade: EstoqueUnidade | null
  unidades_por_embalagem: number | null
  // Mínimo/médio/máximo digitados em unidades (só pacote, caixa e fardo); guardados em embalagens.
  limites_em_unidades: boolean
  condicao_armazenamento: EstoqueCondicaoArmazenamento | null
  prazo_validade: number | null
  unidade_validade: UnidadeValidade | null
  ficha_producao_id: string | null
  created_at: string
  updated_at: string
}

export type PedidoCompraStatus = 'aberto' | 'recebido'

export type PedidoCompraRow = {
  id: string
  fornecedor: string
  data_entrega: string
  hora_entrega: string | null
  espelho_url: string | null
  observacoes: string | null
  status: PedidoCompraStatus
  criado_por: string | null
  criado_em: string
  recebido_por: string | null
  recebido_em: string | null
  cotacao_id: string | null
}

export type CotacaoStatus = 'aberta' | 'finalizada'

export type CotacaoRow = {
  id: string
  titulo: string | null
  observacoes: string | null
  status: CotacaoStatus
  criado_por: string | null
  criado_em: string
  atualizado_em: string
  finalizada_em: string | null
}

export type CotacaoFornecedorRow = {
  id: string
  cotacao_id: string
  nome: string
  observacoes: string | null
  ordem: number
}

export type CotacaoItemRow = {
  id: string
  cotacao_id: string
  estoque_item_id: string | null
  produto: string
  categoria: EstoqueCategoria
  unidade: EstoqueUnidade
  quantidade: number
  ordem: number
  fornecedor_escolhido_id: string | null
}

export type CotacaoPrecoRow = {
  item_id: string
  fornecedor_id: string
  preco_unitario: number
}

export type PedidoCompraItemRow = {
  id: string
  pedido_id: string
  estoque_item_id: string | null
  produto: string
  categoria: EstoqueCategoria
  unidade: EstoqueUnidade
  quantidade: number
  ordem: number
  recebido: boolean
  quantidade_recebida: number | null
  observacao: string | null
  // Conferência de qualidade no recebimento (null = ainda não avaliado).
  qualidade: 'ok' | 'problema' | null
  created_at: string
}

export type FornecedorRow = {
  id: string
  nome: string
  telefone: string | null
  responsavel: string | null
  criado_por: string | null
  criado_em: string
  atualizado_em: string
}

export type FornecedorProdutoRow = { fornecedor_id: string; estoque_item_id: string }

export type EstoqueMovimentoRow = {
  id: string
  // Null quando o produto de estoque original foi excluído (ver migration
  // 0030) — o movimento sobrevive como histórico, só perde o vínculo. Nome/
  // categoria/unidade continuam legíveis via os campos snapshot abaixo.
  item_id: string | null
  tipo: EstoqueMovimentoTipo
  categoria: EstoqueCategoria
  produto: string
  produto_categoria: string | null
  quantidade: number
  unidade: EstoqueUnidade
  data_hora: string
  numero_lote: string | null
  validade: string | null
  motivo: MotivoRetirada | null
  responsavel_id: string | null
  responsavel_nome: string
  observacao: string | null
  tarefa_origem_id: number | null
  lote_id: string | null
  estornada: boolean
  estorno_de_id: string | null
  created_at: string
}

// Cardápio RAF semanal (migrations 0044/0045): uma linha por semana
// (semana_inicio = segunda-feira); só os dias com prato ficam em `dias`.
// `nome` é a cópia do nome da Ficha Técnica na hora de salvar.
export type CardapioDia = {
  data: string
  fichaTecnicaId: string
  nome: string
}

export type CardapioRow = {
  id: string
  semana_inicio: string
  observacoes: string | null
  dias: CardapioDia[]
  criado_por: string | null
  created_at: string
  updated_at: string
}

export type RequisicaoTipo = 'compra' | 'conserto'
export type RequisicaoUrgencia = 'baixa' | 'media' | 'alta'
export type RequisicaoStatus = 'pendente' | 'aprovada' | 'concluida' | 'recusada'

export type RequisicaoRow = {
  id: string
  tipo: RequisicaoTipo
  titulo: string
  descricao: string | null
  urgencia: RequisicaoUrgencia
  foto_path: string | null
  status: RequisicaoStatus
  motivo_recusa: string | null
  solicitante_id: string | null
  solicitante_nome: string
  setor: Setor | null
  decidido_por_nome: string | null
  decidido_em: string | null
  created_at: string
  updated_at: string
}

// Linha de item da nota guardada na conta (histórico do que foi comprado).
export type ItemNotaSalvo = {
  descricao: string
  quantidade: number
  unidade: string
  valor_unitario: number
  valor_total: number
  estoque_item_id: string | null
}

export type NotaMapeamentoRow = {
  id: string
  fornecedor_chave: string
  descricao_norm: string
  estoque_item_id: string
  // Unidades do estoque por 1 unidade da nota (1 CX = 12 UN → 12).
  fator: number
  updated_at: string
}

export type NotificacaoDestinoRow = {
  id: string
  nome: string
  setor: Setor | null
  chat_id: number | null
  chat_nome: string | null
  avisar_conclusoes: boolean
  avisar_pendencias: boolean
  avisar_requisicoes: boolean
  avisar_pagamentos: boolean
  ativo: boolean
  codigo_ativacao: string | null
  codigo_expira_em: string | null
  created_at: string
  updated_at: string
}

export type SolicitacaoExclusaoStatus = 'pendente' | 'aprovada' | 'recusada'

export type SolicitacaoExclusaoRow = {
  id: string
  tabela: string
  registro_id: string
  descricao: string
  dados: Record<string, unknown>
  solicitante_id: string | null
  solicitante_nome: string
  status: SolicitacaoExclusaoStatus
  resolvido_por: string | null
  resolvido_por_nome: string | null
  resolvido_em: string | null
  resposta: string | null
  created_at: string
}

export type ContaPagarRow = {
  id: string
  descricao: string
  fornecedor: string | null
  categoria: string
  valor: number
  vencimento: string
  observacoes: string | null
  numero_nota: string | null
  chave_acesso: string | null
  fornecedor_cnpj: string | null
  nota_foto_path: string | null
  itens_nota: ItemNotaSalvo[] | null
  grupo_id: string | null
  parcela: number | null
  parcelas: number | null
  pago_em: string | null
  valor_pago: number | null
  forma_pagamento: string | null
  // Despesa de valor variável: o valor é estimativa até o pagamento.
  valor_estimado: boolean
  // Data da compra (competência do CMV); vazia = vale o vencimento.
  data_compra: string | null
  criado_por: string | null
  created_at: string
  updated_at: string
}

// CMV (migration 0050). Custo em R$ por unidade do estoque; só o Administrador lê.
export type EstoqueCustoRow = {
  id: string
  item_id: string
  custo_unitario: number
  origem: 'manual' | 'nota' | 'ficha'
  updated_at: string
}

export type FaturamentoDiaRow = {
  id: string
  data: string
  valor: number
  observacoes: string | null
  atualizado_por: string | null
  updated_at: string
}

export type TaxonomiaRow = {
  id: string
  modulo: 'ficha_tecnica' | 'ficha_producao' | 'estoque' | 'pop'
  setor: string
  tipo: 'categoria' | 'subcategoria'
  valor: string
  // Só pra tipo='subcategoria' (modulo estoque): valor da categoria mãe. null
  // = subcategoria ainda não vinculada a nenhuma categoria.
  categoria_pai: string | null
}

export type MensagemDestino = 'Bar' | 'Cozinha' | 'Salão' | 'Todos'

export type MensagemRow = {
  id: string
  content: string
  destino: MensagemDestino
  author_id: string
  author_nome: string
  created_at: string
}

export type ReservaStatus =
  | 'pendente'
  | 'confirmada'
  | 'cancelada'
  | 'cliente_chegou'
  | 'em_atendimento'
  | 'concluida'
  | 'nao_compareceu'
export type ReservaPeriodo = 'Almoço' | 'Noite'

export type ReservaHistoricoEntry = {
  data: string
  tipo: 'criacao' | 'confirmacao' | 'cancelamento' | 'mudanca_mesa' | 'chegada' | 'chegada_desfeita'
  autor: string
  detalhe?: string | null
}

export type ReservaRow = {
  id: string
  nome_cliente: string
  telefone: string | null
  email: string | null
  instagram: string | null
  origem: string | null
  data: string
  horario: string | null
  periodo: ReservaPeriodo
  quantidade_pessoas: number
  mesa: string | null
  ocasiao: string | null
  observacoes: string | null
  restricoes: string | null
  responsavel: string | null
  status: ReservaStatus
  sinal: string | null
  criado_por: string | null
  motivo_cancelamento: string | null
  cancelada_por: string | null
  cancelada_em: string | null
  historico: ReservaHistoricoEntry[]
  // 0047: telefone passa a ser o WhatsApp (identificador do cliente).
  cliente_id: string | null
  primeira_vez: boolean | null
  // Observação pós-reserva — gera a tarefa de acompanhamento no Checklist.
  acompanhamento_obs: string | null
  created_at: string
  updated_at: string
}

// A view do Atendente não traz contato, nem o cliente, nem o acompanhamento
// (internos da gestão).
export type ReservaSemContatoRow = Omit<
  ReservaRow,
  'telefone' | 'email' | 'instagram' | 'cliente_id' | 'acompanhamento_obs'
>

export type ClienteRow = {
  id: string
  whatsapp: string
  nome: string
  created_at: string
  updated_at: string
}

export type ReservaCapacidadeRow = {
  periodo: ReservaPeriodo
  capacidade: number
}

export type FreelancerEscalaRow = {
  id: string
  freelancer_id: string
  data: string
  setor: Setor
  periodo: ReservaPeriodo
  hora_inicio: string | null
  hora_fim: string | null
  valor_pagamento: number | null
  funcao_turno: string | null
  observacoes: string | null
  tarefa_pagamento_id: number | null
  created_at: string
  updated_at: string
}

export type AuditLogRow = {
  id: number
  table_name: string
  record_id: string
  action: 'INSERT' | 'UPDATE' | 'DELETE'
  actor_id: string | null
  actor_nome: string | null
  changed_at: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  old_data: any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new_data: any
}

export type SobreNosSecaoChave = 'historia' | 'time' | 'cargos'

export type SobreNosSecaoRow = {
  chave: SobreNosSecaoChave
  titulo: string
  conteudo_html: string
  atualizado_por: string | null
  atualizado_em: string
}

export type VendaPeriodoRow = {
  id: string
  inicio: string
  fim: string
  total_produtos: number
  importado_por: string | null
  importado_em: string
}

export type VendaItemRow = {
  id: string
  periodo_id: string
  codigo: string | null
  produto: string
  preco_unitario: number
  quantidade: number
  total: number
}

type TableDef<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] }
type ViewDef<Row> = { Row: Row; Relationships: [] }

export type Database = {
  public: {
    Tables: {
      profiles: TableDef<ProfileRow>
      checklist_tasks: TableDef<ChecklistTaskRow>
      checklist_conclusoes: TableDef<ChecklistConclusaoRow>
      checklist_responsavel_dia: TableDef<ChecklistResponsavelDiaRow>
      checklist_pendencias_descartadas: TableDef<ChecklistPendenciaDescartadaRow>
      avisos_administrador: TableDef<AvisoAdministradorRow>
      extrato_lancamentos: TableDef<ExtratoLancamentoRow>
      vendas_periodos: TableDef<VendaPeriodoRow>
      vendas_itens: TableDef<VendaItemRow>
      extrato_destinatarios: TableDef<ExtratoDestinatarioRow>
      printers: TableDef<PrinterRow>
      print_jobs: TableDef<PrintJobRow>
      audit_log: TableDef<AuditLogRow>
      mapas_fluxogramas: TableDef<MapaFluxogramaRow>
      mapa_blocks: TableDef<MapaBlockRow>
      pop_categories: TableDef<PopCategoryRow>
      pops: TableDef<PopRow>
      freelancers: TableDef<FreelancerRow>
      fichas_tecnicas: TableDef<FichaTecnicaRow>
      fichas_producao: TableDef<FichaProducaoRow>
      fichas_producao_lotes: TableDef<FichaProducaoLoteRow>
      estoque_itens: TableDef<EstoqueItemRow>
      estoque_movimentos: TableDef<EstoqueMovimentoRow>
      pedidos_compra: TableDef<PedidoCompraRow>
      cotacoes: TableDef<CotacaoRow>
      cotacao_fornecedores: TableDef<CotacaoFornecedorRow>
      cotacao_itens: TableDef<CotacaoItemRow>
      cotacao_precos: TableDef<CotacaoPrecoRow>
      pedidos_compra_itens: TableDef<PedidoCompraItemRow>
      fornecedores: TableDef<FornecedorRow>
      fornecedor_produtos: TableDef<FornecedorProdutoRow>
      taxonomias: TableDef<TaxonomiaRow>
      mensagens: TableDef<MensagemRow>
      reservas: TableDef<ReservaRow>
      reserva_capacidade: TableDef<ReservaCapacidadeRow>
      freelancer_escalas: TableDef<FreelancerEscalaRow>
      cardapios: TableDef<CardapioRow>
      clientes: TableDef<ClienteRow>
      requisicoes: TableDef<RequisicaoRow>
      contas_pagar: TableDef<ContaPagarRow>
      contas_recorrencias: TableDef<{ grupo_id: string; dia: number; gerado_ate: string; created_at: string; valor_variavel: boolean }>
      nota_mapeamentos: TableDef<NotaMapeamentoRow>
      solicitacoes_exclusao: TableDef<SolicitacaoExclusaoRow>
      notificacao_destinos: TableDef<NotificacaoDestinoRow>
      estoque_custos: TableDef<EstoqueCustoRow>
      faturamento_diario: TableDef<FaturamentoDiaRow>
      sobre_nos_secoes: TableDef<SobreNosSecaoRow>
    }
    Views: {
      reservas_sem_contato: ViewDef<ReservaSemContatoRow>
      fichas_tecnicas_sem_custo: ViewDef<FichaTecnicaSemCustoRow>
    }
    Functions: {
      email_for_username: { Args: { p_username: string }; Returns: string }
      resolve_justificativa_atraso: { Args: { p_conclusao_id: string }; Returns: undefined }
      salvar_cotacao: { Args: { p_id: string | null; p_dados: Record<string, unknown> }; Returns: string }
      gerar_pedidos_cotacao: { Args: { p_cotacao_id: string; p_data_entrega: string }; Returns: number }
      resolver_exclusao: {
        Args: { p_id: string; p_aprovar: boolean; p_resposta?: string | null }
        Returns: Record<string, unknown>
      }
      registrar_entrada_estoque: {
        Args: {
          p_item_id: string
          p_quantidade: number
          p_tipo: string
          p_data_hora: string
          p_numero_lote?: string | null
          p_validade?: string | null
          p_observacao?: string | null
          p_tarefa_origem_id?: number | null
          p_lote_id?: string | null
        }
        Returns: EstoqueMovimentoRow
      }
      registrar_saida_estoque: {
        Args: {
          p_item_id: string
          p_quantidade: number
          p_motivo: string
          p_data_hora: string
          p_observacao?: string | null
        }
        Returns: EstoqueMovimentoRow
      }
      estornar_retirada_estoque: { Args: { p_movimento_id: string }; Returns: EstoqueMovimentoRow }
      registrar_ajuste_estoque: {
        Args: { p_item_id: string; p_nova_quantidade: number; p_observacao?: string | null }
        Returns: EstoqueMovimentoRow
      }
      estoque_saldos_em: {
        Args: { p_momento: string }
        Returns: { item_id: string; quantidade: number }[]
      }
      registrar_nota_compra: {
        Args: { p_conta: Record<string, unknown>; p_itens: Record<string, unknown>[]; p_fornecedor_chave: string }
        Returns: string
      }
      criar_produtos_outros: { Args: { p_itens: Record<string, unknown>[] }; Returns: undefined }
      anexar_espelho: { Args: { p_pedido_id: string; p_path: string }; Returns: undefined }
      criar_despesa_recorrente: { Args: { p_conta: Record<string, unknown> }; Returns: undefined }
      definir_valor_variavel: { Args: { p_grupo: string; p_variavel: boolean }; Returns: undefined }
      vincular_produto_outros: {
        Args: { p_outros_id: string; p_destino_id: string; p_quantidade: number; p_fator: number }
        Returns: undefined
      }
      finalizar_recebimento: { Args: { p_pedido_id: string }; Returns: undefined }
      renomear_taxonomia: { Args: { p_id: string; p_novo: string }; Returns: undefined }
      sinalizar_chegada_reserva: { Args: { p_reserva_id: string; p_chegou: boolean }; Returns: undefined }
      reservas_hoje_resumo: {
        Args: Record<string, never>
        Returns: { periodo: ReservaPeriodo; total_pessoas: number }[]
      }
      registrar_producao_checklist: {
        Args: { p_producao_id: string; p_quantidade: number; p_ingredientes: { estoqueItemId: string; quantidade: number }[] }
        Returns: { lote_id: string; movimento_id: string }[]
      }
      reverter_producao_checklist: {
        Args: { p_lote_id: string | null }
        Returns: undefined
      }
      checklist_agenda_todos_setores: {
        Args: Record<string, never>
        Returns: ChecklistAgendaRow[]
      }
      checklist_responsaveis_disponiveis: {
        Args: { p_setor: Setor }
        Returns: { id: string; nome: string }[]
      }
      checklist_concluidas_em: {
        Args: { p_data: string }
        Returns: ChecklistConcluidaRow[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
