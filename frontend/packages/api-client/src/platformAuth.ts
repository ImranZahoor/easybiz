// In-memory platform token store read by platformMutator. The platform
// console sets the token after login; nothing here persists to storage.
// The platform API has no refresh route, so unlike auth.ts there is no
// refresh/dedupe machinery here.

let platformToken: string | null = null

export function getPlatformToken(): string | null {
  return platformToken
}

export function setPlatformToken(token: string | null): void {
  platformToken = token
}
