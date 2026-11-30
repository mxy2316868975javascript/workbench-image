/**
 * 最小 SSE 解析器：兼容 chunk 边界、CRLF、多行 data、注释行与末尾未换行的字段。
 * `[DONE]` 交给调用方判断，解析层不假设协议。
 */

export interface SSEMessage {
  /** 未声明 event 字段时为 null */
  event: string | null
  data: string
  id: string | null
}

const BOM = '\uFEFF'

export async function* parseSSE(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<SSEMessage> {
  const decoder = new TextDecoder()
  let buffer = ''
  let firstChunk = true
  let dataLines: string[] = []
  let eventName: string | null = null
  let lastId: string | null = null

  function* flush(): Generator<SSEMessage> {
    if (dataLines.length > 0) {
      yield { event: eventName, data: dataLines.join('\n'), id: lastId }
      dataLines = []
    }
    eventName = null
  }

  function* handleLine(line: string): Generator<SSEMessage> {
    if (line === '') {
      yield* flush()
      return
    }
    // 以冒号开头的是注释，常被用作 keep-alive
    if (line.startsWith(':')) return

    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)

    if (field === 'data') {
      dataLines.push(value)
    } else if (field === 'event') {
      eventName = value
    } else if (field === 'id') {
      lastId = value
    }
  }

  for await (const chunk of chunks) {
    let text = decoder.decode(chunk, { stream: true })
    if (firstChunk) {
      firstChunk = false
      if (text.startsWith(BOM)) text = text.slice(1)
    }
    buffer += text

    let index = buffer.indexOf('\n')
    while (index !== -1) {
      let line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      yield* handleLine(line)
      index = buffer.indexOf('\n')
    }
  }

  buffer += decoder.decode()
  if (buffer.length > 0) {
    yield* handleLine(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer)
  }
  yield* flush()
}

/** 把整段文本包成一个 chunk 源，用于中转漏标 content-type 但正文仍是 SSE 的兜底。 */
export async function* textToChunks(text: string): AsyncGenerator<Uint8Array> {
  yield new TextEncoder().encode(text)
}
