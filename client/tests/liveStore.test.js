import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test('background refresh preserves table QR data for the selected restaurant', async (t) => {
  const folder = resolve('node_modules/.cache/restro-tests')
  await mkdir(folder, { recursive: true })
  const path = resolve(folder, 'live-store-' + process.pid + '.mjs')
  t.after(() => rm(path, { force: true }))
  const result = await build({
    stdin: {
      contents: "import api from './src/services/api.js'; import { useLive } from './src/features/live.js'; export { api, useLive }",
      resolveDir: process.cwd(),
      loader: 'js',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    define: { 'import.meta.env': '{}' },
    alias: { '@services': resolve('src/services') },
  })
  await writeFile(path, result.outputFiles[0].contents)
  const { api, useLive } = await import(pathToFileURL(path).href)
  const table = { id: 'table-1', number: 1, token: 'secure-table-token', isActive: true }
  useLive.setState({ slug: 'spice-house', identity: 'owner', managerTables: [table] })
  api.defaults.adapter = async (config) => ({
    data: config.url === '/me/overview'
      ? { viewer: 'owner' }
      : { restaurant: { name: 'Spice House' }, menu: [], staff: [], tables: [], categories: [], orders: [] },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  })

  await useLive.getState().refresh()

  assert.deepEqual(useLive.getState().managerTables, [table])
})
