import { resolve } from 'node:path'
import type { Embed } from './types'

export interface PassageTokenizer {
  encode: (text: string) => number[]
  decode: (tokens: number[]) => string
}

interface E5 {
  embed: Embed
  tokenizer: PassageTokenizer
}

const cache = new Map<string, Promise<E5>>()

export function loadE5(directory: string, download: boolean): Promise<E5> {
  const key = JSON.stringify([directory, download])
  const loaded = cache.get(key)
  if (loaded) return loaded
  const pending = createE5(directory, download).catch((error) => {
    cache.delete(key)
    throw error
  })
  cache.set(key, pending)
  return pending
}

async function createE5(directory: string, download: boolean): Promise<E5> {
  const { pipeline } = await import('@huggingface/transformers')
  const extractor = await pipeline('feature-extraction', 'Xenova/multilingual-e5-small', {
    cache_dir: resolve(directory, 'models'),
    local_files_only: !download,
    dtype: 'q8',
  })
  return {
    tokenizer: {
      encode: text => extractor.tokenizer.encode(text, { add_special_tokens: false }),
      decode: tokens => extractor.tokenizer.decode(tokens, { skip_special_tokens: true }),
    },
    async embed(texts, kind) {
      const embeddings = await extractor(texts.map(text => kind + ': ' + text), { pooling: 'mean', normalize: true })
      return embeddings.tolist() as number[][]
    },
  }
}
