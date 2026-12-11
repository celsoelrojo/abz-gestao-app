import { describe, expect, it } from 'vitest'
import { lerPlanilha, linhasDaAba } from './planilhaXlsx'

// Monta um zip simples (deflate) com os arquivos dados.
async function deflateRaw(dados: Uint8Array): Promise<Uint8Array> {
  const origem = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(dados)
      c.close()
    },
  })
  const comprimido = origem.pipeThrough(new CompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
  return new Uint8Array(await new Response(comprimido).arrayBuffer())
}

async function zip(arquivos: Record<string, string>): Promise<ArrayBuffer> {
  const enc = new TextEncoder()
  const partes: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [nome, texto] of Object.entries(arquivos)) {
    const nomeB = enc.encode(nome)
    const dados = await deflateRaw(enc.encode(texto))
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(8, 8, true)
    local.setUint32(18, dados.length, true)
    local.setUint16(26, nomeB.length, true)
    partes.push(new Uint8Array(local.buffer), nomeB, dados)
    const c = new DataView(new ArrayBuffer(46))
    c.setUint32(0, 0x02014b50, true)
    c.setUint16(10, 8, true)
    c.setUint32(20, dados.length, true)
    c.setUint16(28, nomeB.length, true)
    c.setUint32(42, offset, true)
    central.push(new Uint8Array(c.buffer), nomeB)
    offset += 30 + nomeB.length + dados.length
  }
  const tamCentral = central.reduce((s, b) => s + b.length, 0)
  const fim = new DataView(new ArrayBuffer(22))
  fim.setUint32(0, 0x06054b50, true)
  fim.setUint16(10, Object.keys(arquivos).length, true)
  fim.setUint32(12, tamCentral, true)
  fim.setUint32(16, offset, true)
  const tudo = [...partes, ...central, new Uint8Array(fim.buffer)]
  const out = new Uint8Array(tudo.reduce((s, b) => s + b.length, 0))
  let p = 0
  for (const b of tudo) {
    out.set(b, p)
    p += b.length
  }
  return out.buffer
}

const shared = '<sst><si><t>Movimentação</t></si><si><t>Valor</t></si><si><t>Crédito</t></si><si><t>P&amp;G</t></si></sst>'
const aba =
  '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
  '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2" t="s"><v>3</v></c></row>' +
  '<row r="3"><c r="B3"><v>12.5</v></c><c r="C3" t="inlineStr"><is><t>texto</t></is></c></row></sheetData></worksheet>'

describe('planilhaXlsx', () => {
  it('lê textos compartilhados, números, texto inline e respeita colunas vazias', () => {
    expect(linhasDaAba(shared, aba)).toEqual([['Movimentação', 'Valor'], ['Crédito', '', 'P&G'], ['', '12.5', 'texto']])
  })
  it('abre o zip e lê a primeira aba', async () => {
    const buf = await zip({ 'xl/sharedStrings.xml': shared, 'xl/worksheets/sheet1.xml': aba })
    expect((await lerPlanilha(buf))[1]).toEqual(['Crédito', '', 'P&G'])
  })
  it('recusa arquivo que não é planilha', async () => {
    await expect(lerPlanilha(new TextEncoder().encode('não é zip').buffer as ArrayBuffer)).rejects.toThrow('não é uma planilha')
  })
})
