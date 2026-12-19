// Makes one tiny real call to OpenAI with the settings in server/.env and says what is wrong, if anything.
// Run: npm run check:ai
import { generateText } from 'ai'
import { config } from '../src/config.js'
import { providers } from '../src/ai/agent.js'
import { explain } from '../src/ai/routes.js'

let cfg
try {
  cfg = config()
} catch (e) {
  console.error('server/.env has a problem:', e.message)
  process.exit(1)
}
if (cfg.ASSISTANT_MODE !== 'openai') {
  console.log('The built-in assistant is on (ASSISTANT_MODE=local). It needs no API key and nothing to check.')
  process.exit(0)
}
const key = cfg.OPENAI_API_KEY
if (!key) {
  console.error('FAIL: OPENAI_API_KEY is empty. Put it in server/.env (same folder as package.json), then run this again.')
  process.exit(1)
}
console.log(`Key found (${key.slice(0, 7)}…${key.slice(-4)}, ${key.length} characters). Model: ${cfg.OPENAI_MODEL}`)
if (/\s|["']/.test(key)) console.log('WARNING: the key contains a space or quote. Remove it from server/.env.')
try {
  const { model, embed } = providers(cfg)
  const { text } = await generateText({ model, prompt: 'Reply with the single word: ok', maxOutputTokens: 16, maxRetries: 0, abortSignal: AbortSignal.timeout(30000) })
  console.log(`Chat model OK: "${text.trim()}"`)
  const [vector] = await embed(['hello'])
  console.log(`Embeddings OK (${vector.length} numbers). The assistant should work.`)
} catch (e) {
  const cause = e?.lastError || e
  console.error('FAIL:', explain(cause, cfg))
  console.error('Details from OpenAI:', cause?.statusCode ?? '', String(cause?.message || '').slice(0, 400))
  process.exit(1)
}
