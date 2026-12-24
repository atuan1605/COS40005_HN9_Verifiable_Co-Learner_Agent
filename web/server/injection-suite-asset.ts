// The committed injection suite, read from the server's own assets.
export async function loadInjectionSuite(): Promise<string> {
  const text = await useStorage('assets:server').getItem<string>('injection-suite.yaml')
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error('The injection suite asset is missing.')
  }
  return text
}
