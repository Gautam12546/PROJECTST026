import { readFile } from 'node:fs/promises'
import { config } from './config.js'
import { connect, indexes } from './db.js'
import { bootstrap } from './seed.js'

try {
  const cfg = config()
  const { client, db } = await connect(cfg.MONGODB_URI)
  try {
    await indexes(db)
    await bootstrap(db, cfg, { sampleMenu: process.argv.includes('--sample-menu') })
    if (cfg.VECTOR_MODE === 'atlas') {
      const index = JSON.parse(await readFile(new URL('./atlas-index.json', import.meta.url), 'utf8'))
      const chunks = db.collection('chunks')
      if (!(await chunks.listSearchIndexes(index.name).toArray()).length) await chunks.createSearchIndex(index)
      console.log('Check the vector index is READY in Atlas before using chat.')
    }
    console.log('Database setup complete.')
  } finally {
    await client.close()
  }
} catch (e) {
  console.error('\n' + e.message)
  process.exit(1)
}
