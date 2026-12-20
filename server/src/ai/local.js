import { randomUUID } from 'node:crypto'
import { isManager } from '../tenant.js'
import { retrieveKeywords, words, meaningful, stem } from '../knowledge/keyword.js'

/**
 * The built-in assistant. It needs no API key and never leaves the server: it reads the restaurant's own
 * menu, orders, details and uploaded documents, and answers with plain rules. Same output shape as the
 * OpenAI agent: { answer, sources, action }.
 */
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN')
const short = (id) => String(id).slice(-4).toUpperCase()
const STATUS_TEXT = {
  pending_payment: 'waiting for payment',
  placed: 'received by the kitchen',
  preparing: 'being prepared',
  ready: 'ready to serve',
  served: 'served',
  cancelled: 'cancelled',
}
const ROUTES = (shop, guestSessionId, tableId) => ({
  menu: shop ? (guestSessionId ? `/r/${shop.slug}/table/${tableId}` : `/r/${shop.slug}/menu`) : null,
  orders: '/customer/orders',
  cart: '/customer/cart',
  profile: '/customer/profile',
  kitchen: '/owner/orders',
  analytics: '/owner/analytics',
  billing: '/owner/billing',
  admin: '/admin',
  restaurants: '/restaurants',
})
const STAFF_PAGES = ['kitchen', 'analytics', 'billing']

const SUGGEST = {
  guest: ['Which vegetarian dishes cost under ₹300?', 'When is the restaurant open?', 'Show my recent orders'],
  staff: ['Summarize the active kitchen queue', 'How many orders today?', 'How do I print table QR codes?'],
}
const has = (m, re) => re.test(m)

// ---------- menu ----------
const DIET = [
  { key: 'vegan', re: /\bvegan\b/, test: (i) => i.tags.includes('vegan'), label: 'vegan' },
  { key: 'jain', re: /\bjain\b/, test: (i) => i.tags.includes('jain'), label: 'Jain' },
  { key: 'gluten', re: /\bgluten[\s-]*free\b|\bgluten\b/, test: (i) => i.tags.includes('gluten-free'), label: 'gluten-free' },
  { key: 'nonveg', re: /\bnon[\s-]*veg(?:etarian)?\b|\bchicken\b|\bmutton\b|\bmeat\b|\blamb\b|\bfish\b|\bprawn\b|\begg\b/, test: (i) => !i.tags.includes('vegetarian') && !i.tags.includes('vegan') && !i.tags.includes('jain'), label: 'non-vegetarian' },
  { key: 'veg', re: /\bveg(?:etarian)?\b/, test: (i) => i.tags.includes('vegetarian') || i.tags.includes('vegan'), label: 'vegetarian' },
  { key: 'spicy', re: /\bspicy\b|\bspice\b|\bhot\b|\bchilli?\b/, test: (i) => i.tags.includes('spicy'), label: 'spicy' },
  { key: 'mild', re: /\bmild\b|\bnot spicy\b|\bno spice\b/, test: (i) => !i.tags.includes('spicy'), label: 'mild' },
]
const CATEGORY_WORDS = {
  starter: ['starter', 'appetizer', 'snack', 'small plate'],
  main: ['main', 'curry', 'entree', 'course'],
  dessert: ['dessert', 'sweet', 'ice cream', 'cake'],
  drink: ['drink', 'beverage', 'juice', 'coffee', 'tea', 'lassi', 'shake', 'mocktail', 'soda', 'water'],
  bread: ['bread', 'roti', 'naan', 'paratha'],
  rice: ['rice', 'biryani', 'pulao'],
  pizza: ['pizza'],
  pasta: ['pasta'],
  side: ['side'],
  salad: ['salad'],
  soup: ['soup'],
}
const FILTER_WORDS = new Set(
  'veg vegetarian vegan jain gluten free spicy spice hot chilli mild non under below less than within upto up to over above more least budget max min cheap cheaper cheapest costly expensive priciest price cost costs rupee rupees rs inr dish item food menu suggest recommend recommendation compare comparison cost something eat order serve serving try best popular famous favourite favorite between around approx anything everything something whatever stuff thing things allergic allergy allergies intolerant intolerance nut nuts peanut peanuts dairy lactose shellfish celiac coeliac available today now here good nice tasty delicious kind type sort option options hungry craving'.split(' '),
)

function priceRange(m) {
  const num = '(?:₹|rs\\.?\\s*|inr\\s*)?\\s*(\\d{2,5})'
  let min = null,
    max = null
  const between = m.match(new RegExp(`between\\s*${num}\\s*(?:and|to|-)\\s*${num}`))
  if (between) return { min: +between[1], max: +between[2] }
  const upper = m.match(new RegExp(`(?:under|below|less than|within|upto|up to|max(?:imum)?|cheaper than|not more than|at most|budget(?: of| is)?|i have|only have|with|for)\\s*${num}`))
  if (upper) max = +upper[1]
  const lower = m.match(new RegExp(`(?:above|over|more than|at least|min(?:imum)?|costlier than|starting at)\\s*${num}`))
  if (lower) min = +lower[1]
  if (max === null && min === null) {
    const sym = m.match(/(?:₹|rs\.?\s*)\s*(\d{2,5})/)
    if (sym) max = +sym[1]
  }
  return { min, max }
}

async function loadMenu(db, shop) {
  const rows = await db
    .collection('menu')
    .find({ restaurantId: shop._id, available: true }, { projection: { _id: 0, id: 1, name: 1, price: 1, desc: 1, category: 1, tags: 1, prep: 1 } })
    .limit(400)
    .toArray()
  return rows.map((r) => ({ ...r, tags: r.tags || [], desc: r.desc || '', category: r.category || 'Menu' }))
}

function understandMenu(message, menu) {
  const m = message.toLowerCase().replace(/[’']/g, "'")
  const diets = DIET.filter((d) => d.re.test(m))
  // "non-veg" also matches the plain "veg" pattern; keep the more specific one.
  const diet = diets.some((d) => d.key === 'nonveg') ? diets.filter((d) => d.key !== 'veg') : diets
  const { min, max } = priceRange(m)
  const categories = [...new Set(menu.map((i) => i.category))]
  const stems = new Set(words(m))
  const wanted = new Set()
  for (const c of categories) {
    const cw = meaningful(c)
    if (cw.some((w) => stems.has(w))) wanted.add(c)
    for (const [key, syns] of Object.entries(CATEGORY_WORDS)) {
      if (!cw.includes(key) && !cw.some((w) => syns.map(stem).includes(w))) continue
      if (syns.some((s) => (s.includes(' ') ? m.includes(s) : stems.has(stem(s))))) wanted.add(c)
    }
  }
  const known = new Set([...words(categories.join(' ')), ...DIET.flatMap((d) => words(d.label)), ...[...FILTER_WORDS].map(stem), ...Object.values(CATEGORY_WORDS).flat().flatMap(words)])
  const dishTerms = meaningful(m).filter((w) => !known.has(w) && !/^\d+$/.test(w))
  return { diet, min, max, categories: [...wanted], dishTerms }
}

function matchMenu(menu, q) {
  let items = menu.filter((i) => q.diet.every((d) => d.test(i)))
  if (q.categories.length) items = items.filter((i) => q.categories.includes(i.category))
  if (q.max !== null) items = items.filter((i) => i.price <= q.max)
  if (q.min !== null) items = items.filter((i) => i.price >= q.min)
  if (q.dishTerms.length) {
    const scored = items
      .map((i) => {
        const name = words(i.name),
          rest = words(`${i.desc} ${i.category} ${i.tags.join(' ')}`)
        const s = q.dishTerms.reduce((n, t) => n + (name.includes(t) ? 3 : rest.includes(t) ? 1 : 0), 0)
        return { i, s }
      })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
    items = scored.map((x) => x.i)
  }
  return items
}
const line = (i) => `- **${i.name}** — ${inr(i.price)}${i.tags.length ? ' · ' + i.tags.join(', ') : ''}${i.prep ? ' · about ' + i.prep + ' min' : ''}`
const describeFilters = (q) =>
  [...q.diet.map((d) => d.label), ...(q.categories.length ? [q.categories.join(' / ').toLowerCase()] : []), q.max !== null ? `under ${inr(q.max)}` : '', q.min !== null ? `above ${inr(q.min)}` : ''].filter(Boolean).join(', ')
const dishes = (n) => `${n} dish${n === 1 ? '' : 'es'}`

// ---------- answers ----------
export async function runLocal({ db, user, guestSessionId, tableId, message, page, send, signal, shop = null, history = [] }) {
  const state = { sources: [], action: null }
  const m = message.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()
  const manager = Boolean(shop) && isManager(user, shop)
  const staff = manager || user.role === 'admin'
  const add = (title, text, extra = {}) => {
    const s = { id: state.sources.length + 1, title, excerpt: text.slice(0, 2600), source: 'Restaurant database', ...extra }
    state.sources.push(s)
    return s.id
  }
  const nav = (dest) => {
    const route = ROUTES(shop, guestSessionId, tableId)[dest]
    state.action = { kind: 'navigate', route, label: 'Open ' + (dest === 'restaurants' ? 'restaurants' : dest) }
  }
  const out = async (answer) => {
    send('status', { message: 'Writing…' })
    // Stream in small pieces so it reads like a reply being typed.
    for (let i = 0; i < answer.length; i += 14) {
      signal?.throwIfAborted?.()
      send('delta', { text: answer.slice(i, i + 14) })
      await new Promise((r) => setTimeout(r, 6))
    }
    return { answer, sources: state.sources, action: state.action }
  }
  send('status', { message: 'Thinking…' })

  // 1. Support ticket: drafted only, sent after the person confirms.
  if (has(m, /\b(ticket|complain(?:t)?|report (?:a |an )?(?:problem|issue|bug)|raise (?:an )?issue|contact support|talk to (?:a )?(?:human|person)|speak to (?:a )?(?:human|person|manager))\b/)) {
    if (guestSessionId) return out('Please ask the restaurant team for help with this issue.')
    state.action = { kind: 'supportTicket', id: randomUUID(), summary: message.trim().slice(0, 500), expiresAt: new Date(Date.now() + 10 * 60000) }
    return out('I have drafted a support ticket from your message. Review it below. It is only sent if you confirm.')
  }

  // 2. Open a page.
  const go = m.match(/^(?:please |can you |could you )?(open|go to|take me to|navigate to|visit|show me the|bring up)\b(.*)$/)
  if (go && !(go[1] === 'show me the' && /^\s*(menu|full menu)\s*\??$/.test(go[2]))) {
    const t = go[2]
    const dest = has(t, /kitchen|order board|orders board|live orders/) ? 'kitchen'
      : has(t, /\bcart\b|basket/) ? 'cart'
      : has(t, /analytic|report|insight|sales/) ? 'analytics'
      : has(t, /billing|plan|subscription/) ? 'billing'
      : has(t, /profile|account/) ? 'profile'
      : has(t, /\badmin\b/) ? 'admin'
      : has(t, /\bmenu\b/) ? 'menu'
      : has(t, /\borders?\b/) ? (staff && /work/.test(page) ? 'kitchen' : 'orders')
      : has(t, /restaurant|directory|home/) ? 'restaurants'
      : null
    if (dest) {
      if ((STAFF_PAGES.includes(dest) && !staff) || (dest === 'admin' && user.role !== 'admin')) return out('That page is only available to the restaurant owner.')
      if (guestSessionId && !['menu', 'cart', 'orders', 'restaurants'].includes(dest))
        return out('I can help with this restaurant’s menu, your cart, and your orders.')
      if (dest === 'menu' && !shop) {
        nav('restaurants')
        return out('Open a restaurant first, then I can take you to its menu. Use the link below to see the restaurants.')
      }
      nav(guestSessionId && dest === 'restaurants' ? 'menu' : dest)
      return out('Use the link below to open that page.')
    }
  }

  // 3. Greetings and thanks.
  if (has(m, /^(hi|hello|hey|hii+|namaste|good (morning|afternoon|evening)|thanks?|thank you|ok(ay)?|great|cool)\b[\s!.?]*$/)) {
    const thanks = has(m, /thank|^ok|great|cool/)
    return out(thanks ? 'You are welcome. Ask me anything else about the menu, your orders or the restaurant.' : `Hello! I can answer questions about ${shop ? shop.name + '’s' : 'the'} menu, opening hours and ${manager ? 'your orders and kitchen queue' : 'your orders'}. For example: “${SUGGEST[manager ? 'staff' : 'guest'][0]}”`)
  }

  // 4. Kitchen queue and today's numbers: owners only.
  const asksKitchen = has(m, /\b(kitchen|queue|active orders?|pending orders?|incoming|current orders?|orders? (?:right now|in progress|waiting)|live orders?)\b/)
  const asksNumbers = has(m, /\b(today|sales|revenue|earn(?:ed|ings)?|how many orders|total orders|takings|business)\b/) && has(m, /\border|sales|revenue|earn|takings|business/)
  if (((asksKitchen && (manager || has(m, /\b(kitchen|queue)\b/))) || (manager && asksNumbers)) && !has(m, /\bmy\b.*\border/)) {
    if (!manager) return out(shop ? 'The kitchen queue and sales numbers are only visible to the restaurant owner.' : 'Open a restaurant you manage first, then ask me about its kitchen queue.')
    return out(await kitchenSummary(db, shop, add, asksNumbers && !asksKitchen))
  }
  if (manager && has(m, /\b(best.?sell\w*|top (?:dish|item|seller)s?|most (?:ordered|popular)|popular dish(?:es)?)\b/)) return out((await popular(db, shop, add, true)) || 'There are no completed orders yet, so I have no popularity data.')

  // 5. The person's own orders.
  const orderId = message.match(/#?\b(ord-[\w-]+|[a-f0-9-]{36})\b/i)?.[1]
  if (has(m, /\b(my (?:last |latest |recent |current |previous |past )?orders?|last order|latest order|recent orders?|order status|status of|where is my|track|order history|past orders?)\b/) || orderId) {
    return out(await myOrders(db, user, shop, add, orderId, guestSessionId))
  }

  // 6. Built-in help for owners about using the platform.
  if (manager || (user.role === 'owner' && !shop)) {
    const help = ownerHelp(m, shop)
    if (help) return out(help)
  }

  // 7. Everything below needs a restaurant.
  if (!shop) {
    nav('restaurants')
    return out('Menus, prices and opening hours are different for each restaurant, so please open a restaurant page first, or scan its table QR code. Use the link below to see the restaurants. I can still help with your orders from here.')
  }

  // 8. Restaurant details.
  const info = restaurantInfo(m, shop, add)
  if (info) return out(info)

  // Guests asking what is popular get the most ordered dishes, without any private details.
  if (has(m, /\b(popular|best.?sell\w*|most ordered|crowd favou?rite|what do people (?:order|like))\b/)) {
    const top = await popular(db, shop, add, false)
    if (top) return out(top)
  }

  // 9. Paying, cancelling.
  if (has(m, /\b(pay|paying|payment|upi|card|cash|bill|refund|razorpay|netbanking)\b/)) {
    const online = shop.payments?.keyId
    add('Restaurant details', `Online payment: ${online ? 'available' : 'not available'}. Other options: pay at the counter, or ask for the bill at the table.`)
    return out(
      `At ${shop.name} you can ${online ? 'pay online (UPI, cards, netbanking) when you place the order, or ' : ''}pay at the counter, or ask for the bill at your table. [1]` +
        `${online ? ' Online payments go straight to this restaurant.' : ''}` +
        `${has(m, /refund/) ? ' For a refund on a paid order, please ask the restaurant directly. They handle refunds from their own payment account.' : ''}`,
    )
  }

  // 10. Menu questions and the restaurant's own documents.
  const menu = await loadMenu(db, shop)
  const q = understandMenu(message, menu)
  const menuWords = has(m, /\b(menu|dish|dishes|item|items|food|eat|order|serve|serving|price|cost|costs|how much|cheap|cheapest|expensive|recommend|suggest|popular|best|compare|veg|vegetarian|vegan|jain|gluten|spicy|dessert|drink|starter|main|prep|ready|how long|calorie)\b/)
  const strongMenu = q.diet.length || q.categories.length || q.max !== null || q.min !== null || q.dishTerms.some((t) => menu.some((i) => words(`${i.name} ${i.desc}`).includes(t)))
  const policy = has(m, /\b(polic|rule|guideline|faq|allerg|wifi|wi-fi|parking|reserv|book(?:ing)?|delivery|deliver|service charge|gst|tax|tip|hygien|dress|kid|child|pet|birthday|party|event|cancel|cancellation|terms|safety|complain)\w*/)

  if ((menuWords || strongMenu) && menu.length && !(policy && !strongMenu)) {
    const reply = menuAnswer(m, q, menu, add, shop)
    if (reply) return out(reply)
  }

  // Documents the restaurant uploaded (policies, FAQs, guidelines).
  const hits = await retrieveKeywords(db, user, { query: message }, { shopId: shop._id, staff: manager })
  if (hits.length) {
    const ids = hits.map((h) => add(h.title, h.excerpt, { source: h.source, chunk: h.ordinal + 1, docId: h.docId, visibility: h.visibility }))
    const [first, ...more] = hits
    return out(
      `From **${first.title}**:\n\n${first.excerpt} [${ids[0]}]` +
        (more.length ? `\n\nAlso relevant: ${more.map((h, i) => `**${h.title}** [${ids[i + 1]}]`).join(', ')}.` : ''),
    )
  }

  if (has(m, /\bcancel/)) {
    return out('You can cancel an order from its page in **My orders** while it is waiting for payment or has just been placed. Once the kitchen has started it, or after paying online, please ask the restaurant. They can also tell you their own refund policy.')
  }
  if (menu.length && !policy) {
    const reply = menuAnswer(m, q, menu, add, shop, true)
    if (reply) return out(reply)
  }
  const hint = manager
    ? 'If you expect an answer from your own guidelines, upload the document in AI studio, and I will search it.'
    : 'You could ask the restaurant staff, or try rephrasing. I can help with the menu, prices, dietary needs, opening hours and your orders.'
  return out(`I couldn’t find that in ${shop.name}’s menu, details or documents. ${hint}`)
}

// ---------- pieces ----------
function restaurantInfo(m, shop, add) {
  const facts = []
  const parts = (label, value) => value && facts.push(`${label}: ${value}`)
  const asked = {
    hours: has(m, /\b(open|opens|opening|close|closes|closing|hours?|timings?|timing|what time|till when|until when)\b/) && !has(m, /\b(ready|prep|cook|take|order)\b.*\btime|how long\b/),
    address: has(m, /\b(address|location|located|where (?:are|is) (?:you|the restaurant|it)|directions?|find you|map)\b/),
    phone: has(m, /\b(phone|call|contact|number|reach|whatsapp)\b/),
    about: has(m, /\b(cuisine|speciali[sz]e|speciality|who are you|about (?:the )?(?:restaurant|place|you|us|cafe))\b/),
  }
  if (!Object.values(asked).some(Boolean)) return null
  if (asked.hours) parts('Hours', shop.hours)
  if (asked.address) parts('Address', shop.address)
  if (asked.phone) parts('Phone', shop.phone)
  if (asked.about) {
    parts('Cuisine', Array.isArray(shop.cuisine) ? shop.cuisine.join(', ') : shop.cuisine)
    parts('About', shop.tagline || shop.about)
  }
  if (!facts.length) return `${shop.name} has not added that detail yet. You can ask the staff.`
  const id = add('Restaurant details', facts.join('\n'))
  const closed = shop.acceptingOrders === false ? '\n\nThis restaurant is not taking new orders right now.' : ''
  return `**${shop.name}**\n\n${facts.map((f) => '- ' + f).join('\n')} [${id}]${closed}`
}

function menuAnswer(m, q, menu, add, shop, loose = false) {
  const priceOnly = has(m, /\b(price|cost|costs|how much|rate)\b/) && q.dishTerms.length
  const prepAsked = has(m, /\b(how long|prep|preparation|ready|cook|wait(?:ing)?|time to)\b/)
  const wantCheapest = has(m, /\b(cheap|cheapest|lowest|budget friendly|affordable|inexpensive)\b/)
  const wantPriciest = has(m, /\b(expensive|priciest|costliest|most costly|premium|highest)\b/)
  const compare = has(m, /\bcompar(?:e|ing|ison)\b|\bdifference\b|\bvs\b/)
  const recommend = has(m, /\b(recommend|suggest|something|popular|best|famous|favou?rite|try|what should|surprise)\b/)
  const allergy = has(m, /\b(allerg|allergic|intoleran|nut|peanut|dairy|lactose|shellfish|celiac|coeliac)\w*/)

  let items = matchMenu(menu, q)
  const scope0 = describeFilters(q)
  // If a "dish" word matched nothing, the question is probably not about a dish.
  if (!items.length && q.dishTerms.length && !loose && !q.diet.length && !q.categories.length && q.max === null && q.min === null) return null
  if (wantCheapest) items = [...items].sort((a, b) => a.price - b.price)
  else if (wantPriciest) items = [...items].sort((a, b) => b.price - a.price)
  const note = allergy || q.diet.some((d) => ['gluten', 'jain', 'vegan'].includes(d.key))
    ? '\n\nDietary tags are a guide only. If you have an allergy, please confirm with the staff before ordering.'
    : ''

  if (!items.length) {
    if (loose) return null
    const scope = describeFilters(q)
    if (!scope && !q.dishTerms.length) return null
    // Offer the nearest alternative: same filters without the price limit.
    const noPrice = matchMenu(menu, { ...q, max: null, min: null })
    if ((q.max !== null || q.min !== null) && noPrice.length) {
      const near = [...noPrice].sort((a, b) => (q.max !== null ? a.price - b.price : b.price - a.price))[0]
      const id = add('Current menu', line(near).replace(/^- /, '').replace(/\*\*/g, ''), {
        items: [{ id: near.id, name: near.name, price: near.price, prep: near.prep }],
      })
      return `Nothing on the menu matches ${scope}. The closest is **${near.name}** at ${inr(near.price)}. [${id}]${note}`
    }
    return `I couldn’t find a dish matching ${scope || q.dishTerms.join(' ')} on ${shop.name}’s menu. Try asking for the full menu or another category.`
  }

  // The whole menu: a short overview per category.
  if (!scope0 && !q.dishTerms.length && !recommend && !wantCheapest && !wantPriciest && !compare && has(m, /\b(menu|everything|all)\b/)) {
    const by = new Map()
    for (const i of menu) by.set(i.category, [...(by.get(i.category) || []), i])
    const lines = [...by].map(([c, list]) => `- **${c}** (${list.length}): ${list.slice(0, 4).map((i) => `${i.name} ${inr(i.price)}`).join(', ')}${list.length > 4 ? ', …' : ''}`)
    const id = add('Current menu', [...by].map(([c, list]) => `${c}: ${list.map((i) => `${i.name} ${inr(i.price)}`).join(', ')}`).join('\n'), {
      items: menu.slice(0, 5).map(({ id: itemId, name, price, prep }) => ({ id: itemId, name, price, prep })),
    })
    return `${shop.name} serves ${menu.length} dishes. Ask for a category, a diet (vegetarian, Jain, vegan) or a budget to narrow it down:\n\n${lines.join('\n')} [${id}]`
  }

  // Specific dish questions: price or preparation time.
  if (q.dishTerms.length && (priceOnly || prepAsked) && !compare) {
    // "paneer tikka" should not also list "paneer tikka masala": prefer the dish whose whole name was asked for.
    const asked = new Set(words(m))
    const exact = items.filter((i) => words(i.name).every((w) => asked.has(w)))
    if (exact.length) {
      const longest = Math.max(...exact.map((i) => words(i.name).length))
      items = exact.filter((i) => words(i.name).length === longest)
    }
    const top = items.slice(0, 4)
    const id = add('Current menu', top.map((i) => `${i.name} — ${inr(i.price)}${i.prep ? ', about ' + i.prep + ' min' : ''}`).join('\n'), {
      items: top.map(({ id: itemId, name, price, prep }) => ({ id: itemId, name, price, prep })),
    })
    const text = top.map((i) => `- **${i.name}** — ${inr(i.price)}${i.prep ? ' · about ' + i.prep + ' min to prepare' : ''}`).join('\n')
    return `${text} [${id}]${note}`
  }

  const shown = items.slice(0, compare ? 6 : recommend && !scope0 ? 5 : 8)
  const id = add('Current menu', shown.map((i) => `${i.name} — ${inr(i.price)} (${i.category}${i.tags.length ? ', ' + i.tags.join(', ') : ''})`).join('\n'), {
    items: shown.map(({ id: itemId, name, price, prep }) => ({ id: itemId, name, price, prep })),
  })
  const more = items.length - shown.length
  const scope = describeFilters(q)
  if (compare && shown.length > 1) {
    const rows = shown.map((i) => `| ${i.name} | ${inr(i.price)} | ${i.prep ? i.prep + ' min' : '-'} | ${i.tags.join(', ') || '-'} |`)
    return `Here is how ${scope ? scope + ' dishes' : 'they'} compare: [${id}]\n\n| Dish | Price | Prep | Notes |\n| --- | --- | --- | --- |\n${rows.join('\n')}${note}`
  }
  const intro = recommend && !scope
    ? 'Here are some dishes to try:'
    : scope
      ? `I found ${dishes(items.length)} (${scope}):`
      : wantCheapest ? 'Lowest priced first:' : wantPriciest ? 'Highest priced first:' : 'Here is what I found:'
  return `${intro}\n\n${shown.map(line).join('\n')} [${id}]${more > 0 ? `\n\n…and ${more} more. Ask me to narrow it down.` : ''}${note}`
}

async function popular(db, shop, add, withCounts) {
  const rows = await db
    .collection('orders')
    .find({ restaurantId: shop._id, status: { $in: ['placed', 'preparing', 'ready', 'served'] } }, { projection: { _id: 0, items: 1 } })
    .sort({ createdAt: -1 })
    .limit(500)
    .toArray()
  const count = new Map()
  for (const o of rows) for (const it of o.items || []) count.set(it.name, (count.get(it.name) || 0) + (it.qty || 1))
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  if (!top.length) return null
  const id = add('Order history', top.map(([n, c]) => `${n}: ${c} ordered`).join('\n'))
  return `Most ordered recently:\n\n${top.map(([n, c], i) => `${i + 1}. **${n}**${withCounts ? ` — ${c} ordered` : ''}`).join('\n')} [${id}]`
}

async function kitchenSummary(db, shop, add, numbersOnly) {
  const orders = await db
    .collection('orders')
    .find({ restaurantId: shop._id, status: { $ne: 'pending_payment' } }, { projection: { _id: 0, id: 1, status: 1, total: 1, createdAt: 1, tableId: 1, type: 1, items: 1, paymentStatus: 1 } })
    .sort({ createdAt: -1 })
    .limit(500)
    .toArray()
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todays = orders.filter((o) => new Date(o.createdAt) >= today && o.status !== 'cancelled')
  const active = orders.filter((o) => ['placed', 'preparing', 'ready'].includes(o.status))
  const revenue = todays.reduce((s, o) => s + (o.total || 0), 0)
  const todayText = `Today: ${todays.length} order${todays.length === 1 ? '' : 's'}, ${inr(revenue)} in sales.`
  if (numbersOnly) {
    const id = add('Orders today', todayText)
    return `${todayText} [${id}]`
  }
  if (!active.length) {
    const id = add('Kitchen board', 'No active orders.')
    return `The kitchen queue is empty. [${id}]\n\n${todayText}`
  }
  const by = (s) => active.filter((o) => o.status === s)
  const oldest = active.reduce((a, b) => (new Date(b.createdAt) < new Date(a.createdAt) ? b : a))
  const waitMin = Math.max(0, Math.round((Date.now() - new Date(oldest.createdAt)) / 60000))
  const rows = active
    .slice(0, 10)
    .map((o) => `#${short(o.id)} · ${o.type === 'takeaway' || !o.tableId ? 'takeaway' : 'table ' + o.tableId} · ${(o.items || []).map((i) => `${i.qty}× ${i.name}`).join(', ')} · ${STATUS_TEXT[o.status]}`)
  const id = add('Kitchen board', rows.join('\n'))
  return (
    `**${active.length} active order${active.length === 1 ? '' : 's'}**: ${by('placed').length} new, ${by('preparing').length} being prepared, ${by('ready').length} ready to serve. ` +
    `The oldest has waited ${waitMin} min (#${short(oldest.id)}). [${id}]\n\n` +
    rows.map((r) => '- ' + r).join('\n') +
    `\n\n${todayText}`
  )
}

async function myOrders(db, user, shop, add, orderId, guestSessionId) {
  const where = guestSessionId
    ? { guestSessionId, ...(shop ? { restaurantId: shop._id } : {}) }
    : { userId: user._id, ...(shop ? { restaurantId: shop._id } : {}) }
  if (orderId) where.id = orderId
  const orders = await db
    .collection('orders')
    .find(where, { projection: { _id: 0, id: 1, status: 1, total: 1, createdAt: 1, tableId: 1, restaurantName: 1, paymentStatus: 1, items: 1 } })
    .sort({ createdAt: -1 })
    .limit(5)
    .toArray()
  if (!orders.length) return orderId ? 'I couldn’t find that order on your account.' : `You have no orders${shop ? ' at ' + shop.name : ''} yet.`
  const text = orders.map((o) => `#${short(o.id)} at ${o.restaurantName || 'the restaurant'}: ${STATUS_TEXT[o.status] || o.status}, ${inr(o.total)}, ${(o.items || []).map((i) => `${i.qty}× ${i.name}`).join(', ')}`)
  const id = add('My orders', text.join('\n'))
  const [last] = orders
  const head = `${orders.length === 1 ? 'Your order' : 'Your latest order'} **#${short(last.id)}** is **${STATUS_TEXT[last.status] || last.status}**${last.status === 'pending_payment' ? '. Open the order to pay or cancel it' : ''}. [${id}]`
  return `${head}\n\n${text.map((t) => '- ' + t).join('\n')}`
}

function ownerHelp(m, shop) {
  const slug = shop?.slug
  const topics = [
    [/\bqr\b|table code|print/, 'Open **QR codes** in the owner menu. Each table has its own code that opens your menu with the table already chosen. Print them after setting `VITE_PUBLIC_URL` to your real website address.'],
    [/\b(add|create|new|edit|change|update|remove|delete)\b.*\b(dish|item|menu)\b|\bmenu\b.*\b(add|edit)/, 'Go to **Menu** in the owner area. You can add a dish with its price, category and dietary tags, mark it unavailable when it runs out, and edit or remove it.'],
    [/razorpay|online payment|accept payment|receive money|payout|settle|upi/, 'Open **Online payments** in the owner area and paste your own Razorpay Key ID and Secret. Guest payments then go straight to your Razorpay account and bank. Start with test keys. A webhook is optional but recommended.'],
    [/\b(plan|renew|subscription|billing|99|expire|expired|go live|publish|live)\b/, 'Each restaurant needs an active plan (₹99 for 30 days) to appear to guests. Open **Plan and billing** to pay or renew. Renewing adds days to what is left.'],
    [/\btable(s)?\b.*\b(add|how many|seat|set)|\bseats?\b/, 'Open **Restaurant** in the owner area to change the number of tables and seats. Then print fresh QR codes.'],
    [/\bstaff\b.*\b(add|invite|login|account)/, 'Staff logins are not part of this version. Share the kitchen board by signing in as the owner on a tablet in the kitchen.'],
    [/\breview|rating/, 'Guest reviews appear under **Analytics** after an order is served.'],
    [/\b(upload|document|policy|guideline|faq|knowledge)\b.*\b(add|upload|how|where)|how.*\b(upload|add)\b.*\b(document|policy|guideline)/, 'Open **AI studio** in the owner area and upload a PDF, Markdown or text file. Choose who may see it. I then search it to answer questions. It stays on your server.'],
  ]
  for (const [re, text] of topics) if (re.test(m) && has(m, /\b(how|where|what|can i|do i|steps?|set ?up|connect|add|change|print|renew|upload|find)\b/)) return text + (slug ? '' : '')
  return null
}
