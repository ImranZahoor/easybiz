import { defineConfig } from 'orval'

// Generates typed TanStack Query hooks from the backend's OpenAPI schema.
//
// The input is a committed snapshot (./openapi.json), not a live server, so
// the frontend build never needs Django running. Re-export it with
// `bun run --filter @easybiz/api-client refresh-schema` whenever the backend
// API shape changes, then re-run `bun run --filter @easybiz/api-client generate`.
export default defineConfig({
  api: {
    input: './openapi.json',
    output: {
      target: './src/generated',
      client: 'react-query',
      mode: 'tags-split',
      clean: true,
      httpClient: 'axios',
      override: {
        mutator: {
          path: './src/mutator.ts',
          name: 'customFetch',
        },
      },
    },
  },
  // Same idea, but for the platform operator console's backend (no tenant
  // context, no refresh route). A separate output dir because both targets
  // use clean:true, which would otherwise delete each other's output.
  platformApi: {
    input: './openapi-platform.json',
    output: {
      target: './src/generated-platform',
      client: 'react-query',
      mode: 'tags-split',
      clean: true,
      httpClient: 'axios',
      override: {
        mutator: {
          path: './src/platformMutator.ts',
          name: 'platformFetch',
        },
      },
    },
  },
})
