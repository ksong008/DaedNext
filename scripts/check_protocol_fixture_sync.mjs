import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import process from 'node:process'

const coreRoot = process.env.RUST_WORKSPACE || process.env.DAENEXT_ROOT
if (!coreRoot) {
  throw new Error('RUST_WORKSPACE or DAENEXT_ROOT must identify the DaeNext checkout')
}

const metadata = JSON.parse(
  execFileSync('cargo', ['metadata', '--locked', '--no-deps', '--format-version', '1'], {
    cwd: coreRoot,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  }),
)
const dataplane = metadata.packages.filter(
  (pkg) => ['dataplane', 'dae-resident-dataplane'].includes(pkg.name) && metadata.workspace_members.includes(pkg.id),
)
if (dataplane.length !== 1) {
  throw new Error('Expected exactly one dataplane workspace member')
}
const coreFixture = resolve(
  dirname(dataplane[0].manifest_path),
  'tests/fixtures/resident_protocol_exact_shapes.json',
)
const productFixture = resolve(
  'apps/web/src/components/ConfigureNodeFormModal/protocols/fixtures/resident_protocol_exact_shapes.json',
)

const [core, product] = await Promise.all([
  readFile(coreFixture, 'utf8'),
  readFile(productFixture, 'utf8'),
])

if (core !== product) {
  throw new Error(
    'resident protocol exact-shape fixtures differ between DaeNext and DaedNext',
  )
}
