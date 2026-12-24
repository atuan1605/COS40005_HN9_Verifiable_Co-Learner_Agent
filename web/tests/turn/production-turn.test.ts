import { afterEach, expect, it, vi } from 'vitest'
import { createProductionTurn } from '../../server/turn/production-turn'

afterEach(() => vi.unstubAllGlobals())

// The turn route and the Co-learner worker both build their turn here.
it('searches the Extra Materials index of the shared database', async () => {
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input)
    requests.push(pathname)
    return Response.json(pathname.endsWith('/embed') ? { embeddings: [Array<number>(384).fill(0)] } : [])
  })
  const { environment } = createProductionTurn({
    connection: { url: 'https://project.supabase.co', secretKey: 'sb_secret_test' },
    reader: {} as never,
    model: {} as never,
    verifyShield: 'on',
    sandbox: { functionName: '', region: '', image: '' },
    deferAfterReply: () => {},
  })

  await environment.passageSearch!.search('intro_python', 'loops', 5)

  expect(requests).toEqual(['/functions/v1/embed', '/rest/v1/rpc/match_extra_material_passages'])
})
