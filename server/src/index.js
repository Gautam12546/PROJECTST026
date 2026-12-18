import { config } from './config.js'
import { connect, indexes } from './db.js'
import { bootstrap } from './seed.js'
import { createApp } from './app.js'

try {
  const cfg = config()
  const { db, client } = await connect(cfg.MONGODB_URI)
  await indexes(db)
  if (cfg.AUTO_SEED) await bootstrap(db, cfg, { sampleMenu: cfg.SEED_SAMPLE_MENU && !(await db.collection('restaurants').countDocuments()) })
  const server = createApp(db, cfg).listen(cfg.PORT, () => {
    console.log(`Restro API listening on http://localhost:${cfg.PORT}  (accepting browsers from ${cfg.APP_ORIGINS.join(', ')})`)
    console.log(`Plan: Rs ${cfg.PLAN_PRICE_INR} per ${cfg.PLAN_PERIOD_DAYS} days per restaurant. Payments: ${cfg.PAYMENT_MODE}${cfg.PAYMENT_MODE === 'mock' ? ' (test mode, nobody is charged)' : ''}.`)
    if (!cfg.OPENAI_API_KEY) console.log('Note: OPENAI_API_KEY is not set, so the AI assistant is disabled. Everything else works.')
  })
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${cfg.PORT} is already in use. Change PORT in server/.env.` : e.message)
    process.exit(1)
  })
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => server.close(() => client.close().finally(() => process.exit(0))))
} catch (e) {
  console.error('\n' + e.message)
  process.exit(1)
}
