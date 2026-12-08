// Erros do Supabase (RPC/tabela) são objetos simples com `message`, não
// instâncias de Error — sem isto a mensagem do banco se perdia.
export function mensagemDeErro(err: unknown, padrao: string): string {
  const message = (err as { message?: unknown } | null | undefined)?.message
  return typeof message === 'string' && message.trim() ? message : padrao
}
