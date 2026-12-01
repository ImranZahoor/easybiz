const PLATFORM_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', 'app.easybiz.com'])

/** Platform on the bare/public hosts; tenant on any subdomain of them. */
export function resolvePlatformMode(hostname: string): 'platform' | 'tenant' {
  return PLATFORM_HOSTS.has(hostname) ? 'platform' : 'tenant'
}
