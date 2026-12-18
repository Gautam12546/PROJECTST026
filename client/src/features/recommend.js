// Demo assistant: simple rules over the live menu. Swap for aiService.chat when the backend is ready.
const DIETS = ['jain', 'vegan', 'vegetarian', 'gluten-free']
const CATEGORY_WORDS = {
  Desserts: ['dessert', 'sweet dish', 'something sweet'],
  Drinks: ['drink', 'beverage', 'thirsty', 'lassi', 'soda'],
  Starters: ['starter', 'snack', 'appetiser', 'appetizer', 'kebab'],
  'Breads and rice': ['bread', 'naan', 'rice', 'biryani'],
  Mains: ['main', 'curry', 'gravy', 'dal'],
}

export function recommend(query, menu) {
  const q = query.toLowerCase().replace(/gluten free/g, 'gluten-free').replace(/\bveg\b/g, 'vegetarian')
  const budgetMatch = q.match(/(?:₹|rs\.?|under|below|have|budget(?: of)?)\s*₹?\s*(\d{2,5})/) || q.match(/\b(\d{2,5})\b/)
  const budget = budgetMatch ? Number(budgetMatch[1]) : null
  const nonVeg = /non[- ]?veg|chicken/.test(q)
  const diets = DIETS.filter((d) => q.includes(d) && !(nonVeg && d === 'vegetarian'))
  const spicy = /spicy|hot\b/.test(q) && !/not spicy|mild/.test(q)
  const mild = /mild|not spicy/.test(q)
  const category = Object.keys(CATEGORY_WORDS).find((c) => CATEGORY_WORDS[c].some((w) => q.includes(w)))

  const understood = [
    ...diets,
    nonVeg && 'chicken',
    spicy && 'spicy',
    mild && 'mild',
    category && category.toLowerCase(),
    budget && `up to ₹${budget}`,
  ].filter(Boolean)

  if (!understood.length) return { understood, picks: [] }

  const picks = menu
    .filter((m) => m.available)
    .filter((m) => diets.every((d) => m.tags.includes(d)))
    .filter((m) => !nonVeg || !m.tags.includes('vegetarian'))
    .filter((m) => !spicy || m.tags.includes('spicy'))
    .filter((m) => !mild || !m.tags.includes('spicy'))
    .filter((m) => !category || m.category === category)
    .filter((m) => !budget || m.price <= budget)
    .sort((a, b) => b.price - a.price)
    .slice(0, 3)

  return { understood, picks }
}
