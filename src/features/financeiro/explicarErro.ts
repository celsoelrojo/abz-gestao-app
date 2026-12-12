// Traduz um erro para o que a pessoa precisa saber: o que aconteceu e o que
// fazer. Os erros do banco (PostgrestError) não são `instanceof Error`, então
// ler só `err.message` de Error escondia o motivo.
export function explicarErro(err: unknown, acao: string): string {
  const e = (err && typeof err === 'object' ? err : {}) as { message?: string; code?: string; details?: string }
  const msg = (typeof err === 'string' ? err : (e.message ?? '')).trim()
  const texto = (motivo: string) => `${acao}: ${motivo}`

  if (/quantidade inteira/i.test(msg)) {
    return texto('um produto contado em Unidade recebeu quantidade quebrada. Ajuste a "quantidade que entra no estoque" para um número inteiro.')
  }
  if (e.code === '23505' || /duplicate key/i.test(msg)) return texto('este registro já existe no sistema (nota já lançada).')
  if (e.code === '23503') return texto('um produto vinculado não existe mais no estoque. Troque o vínculo do item.')
  if (e.code === '22003' || /out of range/i.test(msg)) return texto('um valor ou quantidade é grande demais. Confira os números lidos.')
  if (e.code === '22007' || e.code === '22008') return texto('uma das datas é inválida. Confira vencimento e pagamento.')
  if (e.code === '42501' || /row-level security|permission denied|sem permiss/i.test(msg)) return texto('seu usuário não tem permissão para isso.')
  if (/jwt|not authenticated|não autenticado/i.test(msg)) return texto('sua sessão expirou. Saia e entre de novo no app.')
  if (/failed to fetch|networkerror|load failed|failed to send a request/i.test(msg)) {
    return texto('sem conexão com o servidor. Verifique a internet e tente de novo.')
  }
  if (/payload too large|maximum allowed size/i.test(msg)) return texto('o arquivo é grande demais. Envie um arquivo menor.')
  return texto(msg ? `${msg}${e.code ? ` (código ${e.code})` : ''}` : 'erro sem descrição. Tente de novo.')
}
