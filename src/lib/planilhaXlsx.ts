// Leitor mínimo de planilha Excel (.xlsx — o "extrato.xls" da Stone também é
// .xlsx por dentro). Lê só a primeira aba, como texto. Sem dependência: o
// .xlsx é um zip; o descompactador é o do próprio navegador.

async function inflar(dados: Uint8Array): Promise<Uint8Array> {
  const origem = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(dados)
      c.close()
    },
  })
  const stream = origem.pipeThrough(new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

// Arquivos do zip (nome -> conteúdo), pelo diretório central.
export async function lerZip(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  let fim = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      fim = i
      break
    }
  }
  if (fim < 0) throw new Error('O arquivo não é uma planilha Excel (.xlsx).')
  const total = view.getUint16(fim + 10, true)
  let p = view.getUint32(fim + 16, true)
  const arquivos = new Map<string, Uint8Array>()
  const decoder = new TextDecoder()
  for (let n = 0; n < total; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('Planilha corrompida.')
    const metodo = view.getUint16(p + 10, true)
    const tamanhoComprimido = view.getUint32(p + 20, true)
    const tamNome = view.getUint16(p + 28, true)
    const tamExtra = view.getUint16(p + 30, true)
    const tamComentario = view.getUint16(p + 32, true)
    const local = view.getUint32(p + 42, true)
    const nome = decoder.decode(bytes.subarray(p + 46, p + 46 + tamNome))
    const inicio = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
    const dados = bytes.subarray(inicio, inicio + tamanhoComprimido)
    if (metodo === 0) arquivos.set(nome, dados)
    else if (metodo === 8) arquivos.set(nome, await inflar(dados))
    p += 46 + tamNome + tamExtra + tamComentario
  }
  return arquivos
}

const entidades = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')

function colunaParaIndice(ref: string): number {
  const letras = ref.replace(/\d+/g, '')
  let n = 0
  for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64)
  return n - 1
}

// Linhas da aba como matriz de textos (células vazias = '').
export function linhasDaAba(sharedStringsXml: string, abaXml: string): string[][] {
  const textos = [...sharedStringsXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    entidades([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
  )
  return [...abaXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((linha) => {
    const celulas: string[] = []
    for (const c of linha[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+\d*)"/)?.[1]
      const idx = ref ? colunaParaIndice(ref) : celulas.length
      const corpo = c[2] ?? ''
      const v = corpo.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      const tipo = c[1].match(/\bt="([^"]+)"/)?.[1]
      let valor = ''
      if (tipo === 's' && v != null) valor = textos[Number(v)] ?? ''
      else if (tipo === 'inlineStr') valor = entidades([...corpo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''))
      else if (v != null) valor = entidades(v)
      while (celulas.length < idx) celulas.push('')
      celulas[idx] = valor
    }
    return celulas
  })
}

export async function lerPlanilha(buffer: ArrayBuffer): Promise<string[][]> {
  const arquivos = await lerZip(buffer)
  const nomeAba = [...arquivos.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0]
  if (!nomeAba) throw new Error('A planilha não tem nenhuma aba.')
  const decoder = new TextDecoder()
  const shared = arquivos.get('xl/sharedStrings.xml')
  return linhasDaAba(shared ? decoder.decode(shared) : '', decoder.decode(arquivos.get(nomeAba)!))
}
