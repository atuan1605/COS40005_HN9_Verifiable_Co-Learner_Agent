// The Ireland project is only ever read. The Sydney project is the only one these
// scripts are allowed to change. Both refs are public project ids, not secrets.

export const irelandProjectRef = 'nopyjjyimtmvuucsirxb'
export const sydneyProjectRef = 'itqerroaegphqacmivhv'

export const irelandHost = 'nopyjjyimtmvuucsirxb.supabase.co'
export const sydneyHost = 'itqerroaegphqacmivhv.supabase.co'

export function projectApiUrl(ref: string): string {
  if (!/^[a-z0-9]+$/.test(ref)) throw new Error('The Supabase project ref is not valid.')
  return `https://${ref}.supabase.co`
}
