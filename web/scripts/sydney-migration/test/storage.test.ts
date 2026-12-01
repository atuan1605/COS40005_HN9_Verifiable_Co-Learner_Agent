import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, it } from 'vitest'
import { hashedStorageObjects } from '../src/storage.ts'

const abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
const hi = '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4'

function listen(handler: (request: IncomingMessage, respond: (status: number, body: string) => void) => void): Promise<{ server: Server, url: string }> {
  const server = createServer((request, response) => {
    handler(request, (status, body) => {
      response.writeHead(status)
      response.end(body)
    })
  })
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo
      resolve({ server, url: `http://127.0.0.1:${address.port}` })
    })
  })
}

it('lists nested storage objects with size and sha256', async () => {
  const secret = 'storage-secret-key'
  const { server, url } = await listen((request, respond) => {
    const header = request.headers.authorization
    if (header !== `Bearer ${secret}`) {
      respond(401, 'no')
      return
    }
    if (request.url === '/storage/v1/object/list/course-images') {
      let body = ''
      request.on('data', (chunk: Buffer) => { body += chunk.toString() })
      request.on('end', () => {
        const prefix = JSON.parse(body).prefix as string
        if (prefix === '') respond(200, JSON.stringify([{ name: 'nested', id: null }, { name: 'a.png', id: 'file-1' }]))
        else if (prefix === 'nested/') respond(200, JSON.stringify([{ name: 'b.txt', id: 'file-2' }]))
        else respond(200, '[]')
      })
      return
    }
    if (request.url === '/storage/v1/object/course-images/a.png') {
      respond(200, 'abc')
      return
    }
    if (request.url === '/storage/v1/object/course-images/nested/b.txt') {
      respond(200, 'hi')
      return
    }
    respond(404, 'missing')
  })
  try {
    const objects = await hashedStorageObjects(url, secret, ['course-images'], [secret])
    expect(objects).toEqual([
      { bucket: 'course-images', path: 'a.png', size: 3, sha256: abc },
      { bucket: 'course-images', path: 'nested/b.txt', size: 2, sha256: hi },
    ])
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})

it('reports a storage list failure without the secret key', async () => {
  const secret = 'storage-secret-key'
  const { server, url } = await listen((_request, respond) => respond(401, secret))
  try {
    await expect(hashedStorageObjects(url, secret, ['course-images'], [secret])).rejects.toThrow(
      'Storage list failed for bucket course-images (401).',
    )
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})
