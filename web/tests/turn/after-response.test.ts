import { once } from 'node:events'
import { createServer } from 'node:http'
import { expect, it, vi } from 'vitest'
import { afterResponse } from '../../server/turn/after-response'

it('starts deferred work only after the HTTP reply has finished sending', async () => {
  const analyse = vi.fn(async () => {})
  let finish!: () => void
  const pending = new Promise<void>(resolve => { finish = resolve })
  let background: Promise<void> | undefined
  const server = createServer((_request, response) => {
    background = afterResponse(response, analyse)
    response.write('Teacher ')
    void pending.then(() => { response.end('reply') })
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing server address')
    const reply = await fetch(`http://127.0.0.1:${address.port}`)
    expect(analyse).not.toHaveBeenCalled()
    finish()
    expect(await reply.text()).toBe('Teacher reply')
    await background
    expect(analyse).toHaveBeenCalledTimes(1)
  }
  finally {
    finish()
    server.closeAllConnections()
    await new Promise<void>(resolve => { server.close(() => resolve()) })
  }
})
