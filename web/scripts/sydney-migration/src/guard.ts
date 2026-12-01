// Sessions used by the parity check are read-only. A write is rejected before
// it reaches the database, including one hidden after a SELECT or inside WITH.

const readOnlyStart = /^(select|with|show|values)\b/i
const writeKeyword = /\b(insert|update|delete|truncate|alter|drop|create|grant|revoke|copy|call|do|vacuum|reindex|cluster|lock|comment|refresh|merge|security)\b/i
const selectInto = /\bselect\s+into\b/i
const sessionReadOnly = /^set\s+default_transaction_read_only\s*=\s*on$/i

function statement(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--.*$/gm, ' ')
    .trim()
    .replace(/;+\s*$/, '')
}

export function assertReadOnly(sql: string): void {
  const text = statement(sql)
  if (sessionReadOnly.test(text)) return
  if (!readOnlyStart.test(text) || text.includes(';') || writeKeyword.test(text) || selectInto.test(text)) {
    throw new Error('The parity check only reads.')
  }
}
