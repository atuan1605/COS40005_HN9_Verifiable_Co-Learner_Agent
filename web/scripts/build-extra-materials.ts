// Prints extra-materials/*.md to the PDFs the Extra Materials page shows, with the Swinburne
// logo on top. Needs Chrome: set CHROME_PATH if it is not in the usual Windows place.
// Run: npx tsx scripts/build-extra-materials.ts
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseChatMarkdown, type InlineNode } from '../app/workspace/chat-markdown'

const chrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const logo = 'data:image/svg+xml;base64,' + readFileSync('public/swinburne-logo.svg').toString('base64')

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function inline(nodes: InlineNode[]): string {
  return nodes.map((node) => {
    if (node.type === 'text') return escape(node.value)
    if (node.type === 'code') return `<code>${escape(node.value)}</code>`
    if (node.type === 'break') return '<br>'
    return `<${node.type}>${inline(node.children)}</${node.type}>`
  }).join('')
}

function html(markdown: string): string {
  const body = parseChatMarkdown(markdown, { headings: true }).map((block) => {
    if (block.type === 'paragraph') return `<p>${inline(block.children)}</p>`
    if (block.type === 'heading') return `<h${block.level}>${inline(block.children)}</h${block.level}>`
    if (block.type === 'codeblock') return `<pre>${escape(block.value)}</pre>`
    if (block.type === 'list') {
      const tag = block.ordered ? 'ol' : 'ul'
      return `<${tag}>${block.items.map(item => `<li>${inline(item)}</li>`).join('')}</${tag}>`
    }
    const row = (cells: InlineNode[][], tag: string) => `<tr>${cells.map(cell => `<${tag}>${inline(cell)}</${tag}>`).join('')}</tr>`
    return `<table><thead>${row(block.header, 'th')}</thead><tbody>${block.rows.map(cells => row(cells, 'td')).join('')}</tbody></table>`
  }).join('\n')
  const title = /^#\s+(.*)$/m.exec(markdown)?.[1] ?? 'Extra material'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title><style>
    @page { size: A4; margin: 18mm; }
    body { font: 11pt/1.55 Arial, Helvetica, sans-serif; color: #1f2a44; margin: 0; }
    .brand { display: flex; align-items: center; justify-content: space-between; border-bottom: 3px solid #dc2d27; padding-bottom: 10px; margin-bottom: 18px; }
    .brand img { height: 58px; }
    .brand span { font-size: 9pt; color: #6c757d; }
    /* Without pre-wrap, Chrome drops the space where a wrapped heading breaks in the outline. */
    h1, h2, h3 { white-space: pre-wrap; }
    h1 { font-size: 22pt; line-height: 1.2; margin: 0 0 12px; }
    h2 { font-size: 14pt; margin: 22px 0 6px; break-after: avoid; }
    h3 { font-size: 12pt; margin: 16px 0 4px; break-after: avoid; }
    p, ul, ol { margin: 0 0 9px; }
    pre { background: #f3f4f6; border: 1px solid #dee2e6; border-radius: 4px; padding: 8px 10px; font: 10pt/1.45 Consolas, monospace; white-space: pre-wrap; break-inside: avoid; }
    code { font: 10pt Consolas, monospace; }
    table { width: 100%; border-collapse: collapse; margin: 0 0 12px; font-size: 10pt; break-inside: avoid; }
    th, td { border: 1px solid #dee2e6; padding: 5px 8px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; }
  </style></head><body><div class="brand"><img src="${logo}" alt="Swinburne University of Technology"><span>Introduction to Programming with Python &middot; Extra material</span></div>
${body}</body></html>`
}

const scratch = mkdtempSync(join(tmpdir(), 'extra-materials-'))
const output = resolve('public/extra-materials')
mkdirSync(output, { recursive: true })
try {
  for (const file of readdirSync('extra-materials').filter(name => name.endsWith('.md'))) {
    const name = basename(file, '.md')
    const page = join(scratch, name + '.html')
    writeFileSync(page, html(readFileSync(join('extra-materials', file), 'utf8')))
    // The outline gives the passage search its section names.
    execFileSync(chrome, ['--headless=new', '--no-pdf-header-footer', '--generate-pdf-document-outline',
      `--user-data-dir=${join(scratch, 'profile')}`, `--print-to-pdf=${join(output, name + '.pdf')}`, pathToFileURL(page).href], { stdio: 'ignore' })
    console.log(`public/extra-materials/${name}.pdf`)
  }
}
finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5 })
}
