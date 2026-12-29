import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'

export default function build() {
  const web = resolve('apps/web')
  const cache = join(web, '.web-quality')
  mkdirSync(cache, { recursive: true })
  const dir = mkdtempSync(join(cache, 'build-'))
  const clean = () => rmSync(dir, { recursive: true, force: true })
  try {
    // Keep both builds separate from production dist and from concurrent shards.
    // The synthetic page shares the app's Vite aliases and workspace dependencies.
    const feed = join(dir, 'source')
    cpSync('e2e/fixtures/feed', feed, { recursive: true })
    for (const [name, root] of [
      ['mock', web],
      ['feed', feed],
    ]) {
      execFileSync(
        'pnpm',
        [
          'exec',
          'vite',
          'build',
          root,
          '--config',
          'vite.config.ts',
          '--emptyOutDir',
          '--outDir',
          join(dir, name),
          '--logLevel',
          'warn',
        ],
        {
          cwd: web,
          stdio: 'inherit',
          env: { ...process.env, VITE_MOCK_MODE: String(name === 'mock') },
        },
      )
    }
    process.env.DAED_E2E_BUILD = dir
    return clean
  } catch (error) {
    clean()
    throw error
  }
}
