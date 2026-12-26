export function messageFrom(caught: unknown, fallback: string): string {
  if (typeof caught === 'object' && caught !== null) {
    // The body first: over HTTP/2 the status line has no text, or only a generic one such as "Not Found".
    if ('data' in caught && typeof caught.data === 'object' && caught.data !== null && 'statusMessage' in caught.data && typeof caught.data.statusMessage === 'string' && caught.data.statusMessage) {
      return caught.data.statusMessage
    }
    if ('statusMessage' in caught && typeof caught.statusMessage === 'string' && caught.statusMessage) {
      return caught.statusMessage
    }
  }
  return fallback
}

// Whether the server refused an admin read: no session (401) or not the administrator (403). Every
// administrator page and the frame's banner treat both the same.
export function refusedRead(error: { statusCode?: number } | null | undefined): boolean {
  return error?.statusCode === 401 || error?.statusCode === 403
}
