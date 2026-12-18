// Texto de um PDF, uma linha por linha visual da página. Carrega o leitor de
// PDF só quando alguém importa um (não pesa no resto do app).
export async function lerPdfLinhas(buffer: ArrayBuffer): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise
  const linhas: string[] = []
  for (let p = 1; p <= pdf.numPages; p++) {
    const pagina = await pdf.getPage(p)
    const { items } = await pagina.getTextContent()
    const porY = new Map<number, { x: number; s: string }[]>()
    for (const it of items) {
      if (!('str' in it) || !it.str) continue
      const y = Math.round(it.transform[5] / 2) // tolera pequenas diferenças de altura
      porY.set(y, [...(porY.get(y) ?? []), { x: it.transform[4], s: it.str }])
    }
    for (const y of [...porY.keys()].sort((a, b) => b - a)) {
      linhas.push(
        porY
          .get(y)!
          .sort((a, b) => a.x - b.x)
          .map((t) => t.s)
          .join(' '),
      )
    }
  }
  return linhas
}
