import { config } from './config.js'
import { connect, indexes } from './db.js'
import { bootstrap } from './seed.js'
import { createApp } from './app.js'
import { runDailySummaries } from './notify.js'
import { expirePendingOrders } from './stock.js'
import { migrateSubscriptionPayments } from './billing.js'

try {
  const cfg = config()
  const { db, client } = await connect(cfg.MONGODB_URI)
  await indexes(db)
  if (cfg.AUTO_SEED) await bootstrap(db, cfg, { sampleMenu: cfg.SEED_SAMPLE_MENU && !(await db.collection('restaurants').countDocuments()) })
  await migrateSubscriptionPayments(db)
  const app = createApp(db, cfg)
  const server = app.listen(cfg.PORT, () => {
    console.log(`Restro API listening on http://localhost:${cfg.PORT}  (accepting browsers from ${cfg.APP_ORIGINS.join(', ')})`)
    console.log(`Plan: Rs ${cfg.PLAN_PRICE_INR} per ${cfg.PLAN_PERIOD_DAYS} days per restaurant. Payments: ${cfg.PAYMENT_MODE}${cfg.PAYMENT_MODE === 'mock' ? ' (test mode, nobody is charged)' : ''}.`)
    console.log(`Assistant: ${cfg.ASSISTANT_MODE === 'openai' ? 'OpenAI' : 'built-in (no API key needed)'}`)
  })
  const runSweep = async () => {
    await expirePendingOrders(db, app.locals.hub).catch((e) => console.error('Order expiry check failed', e.message))
    await app.locals.notifier?.prune().catch(() => {})
    await runDailySummaries(db, app.locals.notifier).catch((e) => console.error('Daily summary check failed', e.message))
  }
  runSweep()
  const expiryTimer = setInterval(runSweep, 60000)
  expiryTimer.unref?.()
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${cfg.PORT} is already in use. Change PORT in server/.env.` : e.message)
    process.exit(1)
  })
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => {
      clearInterval(expiryTimer)
      server.close(() => client.close().finally(() => process.exit(0)))
    })
} catch (e) {
  console.error('\n' + e.message)
  process.exit(1)
}
