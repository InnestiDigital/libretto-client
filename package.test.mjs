import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const compiler = require.resolve('typescript/bin/tsc')
const types = dirname(dirname(require.resolve('@types/node/package.json')))

function run(cwd, executable, args) {
  return execFileSync(process.execPath, [executable, ...args], { cwd, encoding: 'utf8', timeout: 60_000 })
}

test('the release archive installs offline and supports browser and Node consumers', async t => {
  const npm = process.env.npm_execpath
  assert.ok(npm, 'Run the package suite with npm test')
  const work = await mkdtemp(join(tmpdir(), 'libretto-client-'))
  t.after(() => rm(work, { recursive: true, force: true }))
  const output = run(root, npm, ['pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', work])
  const [artifact] = JSON.parse(output)
  assert.equal(artifact.name, '@librettocms/client')
  assert.equal(artifact.version, '0.2.1-rc.0')
  assert.equal(artifact.filename, 'librettocms-client-0.2.1-rc.0.tgz')
  assert.deepEqual(artifact.files.map(file => file.path).sort(), [
    'LICENSE', 'README.md', 'dist/index.d.ts', 'dist/index.js', 'package.json',
  ])
  for (const example of ['astro', 'nuxt']) {
    const manifest = JSON.parse(await readFile(join(root, 'examples', example, 'package.json'), 'utf8'))
    assert.equal(manifest.dependencies[artifact.name], 'file:./' + artifact.filename)
  }

  const consumer = join(work, 'consumer')
  await mkdir(consumer)
  await writeFile(join(consumer, 'package.json'), JSON.stringify({ type: 'module' }))
  await copyFile(join(root, 'consumer.mts'), join(consumer, 'consumer.mts'))
  run(consumer, npm, [
    'install', '--prefix', consumer, '--offline', '--ignore-scripts', '--no-fund', '--no-audit',
    join(work, artifact.filename),
  ])
  const installed = join(consumer, 'node_modules', '@librettocms', 'client')
  for (const file of ['dist/index.js', 'dist/index.d.ts', 'LICENSE']) {
    assert.deepEqual(await readFile(join(installed, file)), await readFile(join(root, file)))
  }

  const check = ['--strict', '--module', 'NodeNext', '--target', 'ES2022', 'consumer.mts']
  run(consumer, compiler, [...check, '--lib', 'ES2022,DOM', '--typeRoots', 'node_modules/@types', '--noEmit'])
  run(consumer, compiler, [...check, '--lib', 'ES2022', '--typeRoots', types, '--types', 'node'])
  run(consumer, join(consumer, 'consumer.mjs'), [])
})
