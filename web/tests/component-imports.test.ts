import { readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const webRoot = fileURLToPath(new URL('../', import.meta.url))
const serverRoot = resolve(webRoot, 'server')
const components = ['agents', 'co-learner', 'verify-shield'] as const
type Component = typeof components[number]

// Spec #420 names the ownership decision ADR 0019: retrieval stays in agents
// until the Standard RAG migration. The checked-in ADR 0019 covers quiz retries,
// so #420 is the ownership source while that numbering conflict is reconciled.
// This is the only exception, restricted to the named source and destination.
const retrievalException = {
  source: 'agents/retrieval.ts',
  destination: 'passage-search',
  reason: 'Spec #420 ownership decision (named ADR 0019 there), removed by the Standard RAG migration',
}

const serverConfig = ts.getParsedCommandLineOfConfigFile(
  resolve(webRoot, '.nuxt/tsconfig.server.json'),
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(diagnostic) {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
    },
  },
)
if (!serverConfig) throw new Error('Run nuxt prepare before checking component imports.')
const compilerOptions = serverConfig.options

interface Dependency {
  path: string
  runtime: boolean
}

function dependencies(source: ts.SourceFile): Dependency[] {
  const found: Dependency[] = []
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause
      const bindings = clause?.namedBindings
      const onlyTypes = clause?.isTypeOnly || (!clause?.name && bindings
        && ts.isNamedImports(bindings) && bindings.elements.length > 0
        && bindings.elements.every(element => element.isTypeOnly))
      found.push({ path: node.moduleSpecifier.text, runtime: !onlyTypes })
    }
    else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const onlyTypes = node.isTypeOnly || (node.exportClause && ts.isNamedExports(node.exportClause)
        && node.exportClause.elements.length > 0 && node.exportClause.elements.every(element => element.isTypeOnly))
      found.push({ path: node.moduleSpecifier.text, runtime: !onlyTypes })
    }
    else if (ts.isCallExpression(node)
      && (node.expression.kind === ts.SyntaxKind.ImportKeyword
        || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
      && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      found.push({ path: node.arguments[0].text, runtime: true })
    }
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)
      && node.moduleReference.expression && ts.isStringLiteral(node.moduleReference.expression)) {
      found.push({ path: node.moduleReference.expression.text, runtime: !node.isTypeOnly })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

function serverPath(file: string): string {
  return relative(serverRoot, file).replaceAll('\\', '/')
}

function ruleFor(component: Component, source: string, target: string): string | null {
  // These are component boundaries. A component may use its own implementation,
  // including the VerifyShield's own configuration interface.
  if (target.startsWith(component + '/')) return null
  const store = target.startsWith('storage/') || /(^|\/)[^/]*-store\.ts$/.test(target)
  if (component === 'agents') {
    if (store) return 'Teacher must not import stores at runtime'
    if (target.startsWith('student-model/')) return 'Teacher must not import the student model at runtime'
    if (target.startsWith('co-learner/') && target !== 'co-learner/index.ts') {
      return 'Teacher must reach the Co-learner only through its interface'
    }
    if (target.startsWith('passage-search/')
      && !(source === retrievalException.source && target === retrievalException.destination + '/index.ts')) {
      return 'Only agents/retrieval.ts may import passage search during the ADR 0019 exception'
    }
  }
  if (component === 'co-learner') {
    if (target === 'agents/prompts.ts' || target === 'agents/moves.ts') {
      return 'Co-learner must not import Teacher prompts or move contract internals at runtime'
    }
    if (target.startsWith('passage-search/')) return 'Co-learner must not import passage search at runtime'
  }
  if (component === 'verify-shield' && store) return 'VerifyShield must not import stores at runtime'
  return null
}

function violations(component: Component, file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  return dependencies(source).flatMap((dependency) => {
    if (!dependency.runtime) return []
    const target = ts.resolveModuleName(dependency.path, file, compilerOptions, ts.sys).resolvedModule?.resolvedFileName
    if (!target) return []
    const rule = ruleFor(component, serverPath(file), serverPath(target))
    return rule ? [component + ': ' + serverPath(file) + ' imports ' + dependency.path + ' — ' + rule] : []
  })
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = resolve(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(file)
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [file] : []
  })
}

describe('component import boundaries (spec #420)', () => {
  it.each(components)('%s respects its runtime import permissions', (component) => {
    const errors = sourceFiles(resolve(serverRoot, component))
      .flatMap(file => violations(component, file, readFileSync(file, 'utf8')))
    expect(errors, errors.join('\n')).toEqual([])
  })

  it.each([
    ['agents', "import { createMemoryEvidenceStore } from '../student-model'", 'student model'],
    ['agents', "import { createMemorySubmissionStore } from '../storage/submission-store'", 'stores'],
    ['agents', "import { analysisRequest } from '../co-learner/analysis-request'", 'interface'],
    ['agents', "export { createMemorySubmissionStore } from '../storage/submission-store'", 'stores'],
    ['agents', "const store = import('../storage/submission-store')", 'stores'],
    ['agents', "const store = require('../storage/submission-store')", 'stores'],
    ['agents', "import store = require('../storage/submission-store')", 'stores'],
    ['agents', "import { createMemorySubmissionStore } from '~~/server/storage/submission-store'", 'stores'],
    ['agents', "import { createMemorySubmissionStore } from '#server/storage/submission-store'", 'stores'],
    ['agents', "import { type SubmissionStore, createMemorySubmissionStore } from '../storage/submission-store'", 'stores'],
    ['co-learner', "import { teacherPrompt } from '../agents/prompts'", 'prompts'],
    ['co-learner', "import { proposalSchema } from '../agents/moves'", 'move contract'],
    ['co-learner', "import * as search from '../passage-search'", 'passage search'],
    ['verify-shield', "import '../storage/submission-store'", 'stores'],
    ['verify-shield', "export * from '../student-model/mastery-store'", 'stores'],
  ] as const)('rejects forbidden %s dependency %s', (component, text, rule) => {
    const errors = violations(component, resolve(serverRoot, component, 'boundary-probe.ts'), text)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain(component + ':')
    expect(errors[0]).toContain(text.match(/'([^']+)'/)![1])
    expect(errors[0]).toContain(rule)
  })

  it.each([
    "import type { SubmissionStore } from '../storage/submission-store'",
    "import { type SubmissionStore } from '../storage/submission-store'",
    "export type { SubmissionStore } from '../storage/submission-store'",
    "export { type SubmissionStore } from '../storage/submission-store'",
  ])('permits erased type dependencies: %s', (text) => {
    for (const component of components) {
      expect(violations(component, resolve(serverRoot, component, 'boundary-probe.ts'), text)).toEqual([])
    }
  })

  it('limits the named retrieval exception to its exact source and public interface', () => {
    const text = "import * as search from '../passage-search'"
    expect(violations('agents', resolve(serverRoot, retrievalException.source), text)).toEqual([])
    expect(violations('agents', resolve(serverRoot, 'agents/prompts.ts'), text)).toHaveLength(1)
    expect(violations('agents', resolve(serverRoot, retrievalException.source),
      "import * as search from '../passage-search/local'")).toHaveLength(1)
  })
})
