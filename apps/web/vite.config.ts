import path from 'node:path'
import { fileURLToPath } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { version } from './package.json'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const displayVersion = `v${version}`

const lucideIcons = /lucide-react\/dist\/esm\/icons\//

export default defineConfig(() => {
  return {
    base: './',
    server: {
      host: true,
    },
    preview: {
      host: true,
    },
    resolve: {
      alias: {
        '~': path.resolve(__dirname, 'src'),
        '@daeuniverse/dae-node-parser': path.resolve(__dirname, '../../packages/dae-node-parser/src/index.ts'),
        '@daeuniverse/dae-editor': path.resolve(__dirname, '../../packages/dae-editor/src/index.ts'),
        '@daeuniverse/dae-lang-core': path.resolve(__dirname, '../../packages/dae-lang-core/src/index.ts'),
        '@daeuniverse/dae-lsp/server/browser': path.resolve(__dirname, '../../packages/dae-lsp/src/browser-server.ts'),
      },
    },
    plugins: [react(), tailwindcss()],
    build: {
      // Keep shared Lucide icons in a single chunk.
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'icons', test: lucideIcons }],
          },
        },
      },
      chunkSizeWarningLimit: 7 * 1024,
    },
    define: {
      'import.meta.env.APP_VERSION': JSON.stringify(displayVersion),
    },
    test: { globals: true },
  }
})
