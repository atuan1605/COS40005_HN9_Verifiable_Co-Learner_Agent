// Bundles the Co-learner worker Lambda (ADR 0025) from the server's own code into
// .output/colearner-worker.zip, the file Terraform's worker_zip names.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'
import { build } from 'esbuild'

const out = '.output/colearner-worker'
mkdirSync(out, { recursive: true })
await build({
  entryPoints: ['server/co-learner-worker/handler.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: `${out}/index.js`,
  // The Lambda runtime ships the AWS SDK. Passage search is loaded lazily and only by the Teacher,
  // never by the worker, so its native module and its embedding model stay out.
  external: ['@aws-sdk/*', '@lancedb/*', '@huggingface/*'],
  logLevel: 'info',
})

// A one-file zip, stored without compression, so the build needs no archiver.
const name = Buffer.from('index.js')
const data = readFileSync(`${out}/index.js`)
const crc = crc32(data)
const local = Buffer.alloc(30)
local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14)
local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26)
const central = Buffer.alloc(46)
central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(crc, 16)
central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28)
central.writeUInt32LE((0o100644 << 16) >>> 0, 38)
const centralSize = central.length + name.length
const centralOffset = local.length + name.length + data.length
const end = Buffer.alloc(22)
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10)
end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(centralOffset, 16)
writeFileSync('.output/colearner-worker.zip', Buffer.concat([local, name, data, central, name, end]))
console.log('Wrote .output/colearner-worker.zip')
