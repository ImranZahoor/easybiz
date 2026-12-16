export * from './generated'
// The generated barrel (src/generated/index.ts) only re-exports the hooks/fetchers
// (default/default.ts); orval leaves the request/response types in a separate
// schemas file that nothing re-exports. Do it here, in the hand-written barrel,
// so it survives `bun run generate` regenerating src/generated/index.ts.
export * from './generated/easybizTenantAPI.schemas'
export * from './generated-platform'
export * from './generated-platform/easybizPlatformAPI.schemas'
// `AcceptInviteIn` and `InviteOut` are generated identically into both the tenant and
// platform schemas; re-export one explicitly so the two `export *` above don't collide.
export type { AcceptInviteIn, InviteOut } from './generated/easybizTenantAPI.schemas'
export * from './mutator'
export { getAccessToken } from './auth'
export * from './queryClient'
export * from './auth'
export { setPlatformToken } from './platformAuth'
export * from './envelope'
