// Sample data for DEMO MODE only (VITE_DEMO_MODE=true). In live mode everything comes from the API.
import { DAY } from '@utils/plan'

const day = 30 * DAY

// art: which plate drawing to use, colors: [food, accent, garnish]
const spice = [
  ['m1', 'Paneer Tikka', 'Starters', 240, ['vegetarian', 'spicy', 'gluten-free'], 14, 'Charred paneer, peppers and onion with mint chutney.', 'skewer', ['#E9B458', '#B8461B', '#4D7C3A']],
  ['m2', 'Hara Bhara Kebab', 'Starters', 190, ['vegetarian'], 12, 'Spinach and green pea patties, crisp outside.', 'rounds', ['#5E7F2E', '#8FA84A', '#E9D8A6']],
  ['m3', 'Chicken Seekh Kebab', 'Starters', 290, ['spicy'], 16, 'Minced chicken with green chilli, cooked on skewers.', 'skewer', ['#9A4A24', '#5C2A14', '#6A9A3B']],
  ['m4', 'Paneer Tikka Masala', 'Mains', 280, ['vegetarian', 'spicy', 'gluten-free'], 18, 'Charred paneer in a creamy tomato gravy.', 'bowl', ['#D9541E', '#F1D9A5', '#3F7A35']],
  ['m5', 'Jain Dal Makhani', 'Mains', 220, ['vegetarian', 'jain', 'gluten-free'], 15, 'Slow-cooked black lentils, no onion or garlic.', 'bowl', ['#6B2F1C', '#EAD7B0', '#4C8B3F']],
  ['m6', 'Chana Masala', 'Mains', 180, ['vegetarian', 'vegan', 'spicy', 'gluten-free'], 12, 'Chickpeas simmered with ginger, tomato and whole spices.', 'bowl', ['#B8641F', '#E8B866', '#2F6B31']],
  ['m7', 'Butter Chicken', 'Mains', 340, ['gluten-free'], 20, 'Tandoor chicken folded into a mild tomato butter sauce.', 'bowl', ['#E2681F', '#FBE3B8', '#5A8F3C']],
  ['m8', 'Butter Naan', 'Breads and rice', 60, ['vegetarian'], 6, 'Soft leavened bread from the tandoor.', 'bread', ['#E3B368', '#8A5520', '#FBE9B7']],
  ['m9', 'Jeera Rice', 'Breads and rice', 130, ['vegetarian', 'vegan', 'jain', 'gluten-free'], 10, 'Basmati rice tempered with cumin.', 'rice', ['#F3EBD3', '#8B6B34', '#4F8A3D']],
  ['m10', 'Vegetable Biryani', 'Breads and rice', 260, ['vegetarian', 'spicy', 'gluten-free'], 22, 'Layered rice and vegetables, sealed and slow cooked.', 'rice', ['#E8A62E', '#C2461C', '#3E7D3A']],
  ['m11', 'Gulab Jamun (2 pcs)', 'Desserts', 120, ['vegetarian'], 5, 'Warm milk dumplings in rose and cardamom syrup.', 'rounds', ['#7A2E12', '#C9782A', '#9CBF5A']],
  ['m12', 'Kesar Kulfi', 'Desserts', 140, ['vegetarian', 'jain', 'gluten-free'], 4, 'Dense saffron ice cream with pistachio.', 'rounds', ['#EFC65A', '#F8E7A8', '#7FA34A']],
  ['m13', 'Sweet Lassi', 'Drinks', 110, ['vegetarian', 'jain', 'gluten-free'], 4, 'Chilled churned yoghurt with a pinch of cardamom.', 'glass', ['#F6E9C8', '#E7C877', '#6E9B45']],
  ['m14', 'Fresh Lime Soda', 'Drinks', 80, ['vegetarian', 'vegan', 'jain', 'gluten-free'], 3, 'Sweet, salted or both.', 'glass', ['#CFE08A', '#EEF6C4', '#4E8A2E']],
]
const leaf = [
  ['gl1', 'Masala Dosa', 'Tiffin', 110, ['vegetarian'], 10, 'Crisp rice crepe with spiced potato, chutneys and sambar.', 'bread', ['#E3B368', '#8A5520', '#FBE9B7']],
  ['gl2', 'Idli Sambar (2 pcs)', 'Tiffin', 80, ['vegetarian', 'vegan', 'gluten-free'], 8, 'Steamed rice cakes with lentil sambar.', 'rounds', ['#F3EBD3', '#C9782A', '#4F8A3D']],
  ['gl3', 'Medu Vada (2 pcs)', 'Tiffin', 90, ['vegetarian', 'vegan'], 9, 'Crisp lentil doughnuts with coconut chutney.', 'rounds', ['#E9B458', '#B8641F', '#4D7C3A']],
  ['gl4', 'Full Veg Meals', 'Meals', 180, ['vegetarian'], 15, 'Rice, sambar, rasam, two curries, curd and papad.', 'rice', ['#F3EBD3', '#B8461B', '#3E7D3A']],
  ['gl5', 'Curd Rice', 'Meals', 100, ['vegetarian', 'gluten-free'], 6, 'Cooling rice with yoghurt, ginger and curry leaf.', 'rice', ['#F6EFE0', '#8B6B34', '#4F8A3D']],
  ['gl6', 'Filter Coffee', 'Coffee and sweets', 60, ['vegetarian', 'gluten-free'], 4, 'Strong decoction coffee with frothy milk.', 'glass', ['#6B3E1F', '#E7C877', '#4E8A2E']],
  ['gl7', 'Rava Payasam', 'Coffee and sweets', 90, ['vegetarian'], 5, 'Warm semolina pudding with cardamom and cashew.', 'bowl', ['#EFC65A', '#F8E7A8', '#7FA34A']],
]
const slice = [
  ['np1', 'Margherita', 'Pizza', 320, ['vegetarian'], 16, 'San Marzano tomato, fior di latte and basil.', 'bread', ['#E2681F', '#FBE3B8', '#5A8F3C']],
  ['np2', 'Farmhouse', 'Pizza', 420, ['vegetarian'], 18, 'Peppers, olives, mushroom and sweet corn.', 'bread', ['#D9541E', '#F1D9A5', '#4D7C3A']],
  ['np3', 'Penne Arrabbiata', 'Pasta', 300, ['vegetarian', 'spicy'], 12, 'Penne in a garlic and chilli tomato sauce.', 'bowl', ['#C2461C', '#F1D9A5', '#3F7A35']],
  ['np4', 'Garlic Bread', 'Sides', 160, ['vegetarian'], 7, 'Toasted loaf with garlic butter and herbs.', 'bread', ['#E3B368', '#8A5520', '#FBE9B7']],
  ['np5', 'Tiramisu', 'Sides', 220, ['vegetarian'], 3, 'Espresso-soaked sponge with mascarpone.', 'rounds', ['#7A4A2A', '#F8E7A8', '#9CBF5A']],
  ['np6', 'Fresh Lemonade', 'Drinks', 90, ['vegetarian', 'vegan', 'gluten-free'], 3, 'Lemon, mint and a little sugar over ice.', 'glass', ['#CFE08A', '#EEF6C4', '#4E8A2E']],
]
const dish = (slug) => ([id, name, category, price, tags, prep, desc, art, colors]) => ({ id, restaurantSlug: slug, name, category, price, tags, prep, desc, art, colors, available: true, image: '' })

const SHOPS = [
  {
    slug: 'spice-route',
    name: 'Spice Route',
    tagline: 'Tandoor, slow gravies and warm hospitality',
    cuisine: 'North Indian kitchen and tandoor',
    hours: '12:00 pm to 11:00 pm',
    address: '12 Heritage Lane, Indiranagar, Bengaluru 560038',
    phone: '+91 98765 43210',
    email: 'hello@spiceroute.example',
    about: 'A neighbourhood kitchen built around the tandoor. Everything is cooked to order, from charred kebabs to slow-simmered dal, and served the moment it is ready.',
    categories: ['Starters', 'Mains', 'Breads and rice', 'Desserts', 'Drinks'],
    tables: [2, 4, 4, 2, 4, 6, 4, 2].map((seats, i) => ({ id: i + 1, seats })),
    ownerEmail: 'owner@demo.restro',
    payments: { keyId: 'rzp_test_demoSpiceRoute', mode: 'test', hasWebhook: false },
  },
  {
    slug: 'green-leaf-cafe',
    name: 'Green Leaf Café',
    tagline: 'Honest South Indian breakfast, all day',
    cuisine: 'South Indian tiffin and meals',
    hours: '7:00 am to 10:00 pm',
    address: '4 Temple Street, Jayanagar, Bengaluru 560011',
    phone: '+91 91234 56780',
    email: 'hello@greenleaf.example',
    about: 'A small family café serving dosas, idlis and full meals on banana leaf, with filter coffee that is made the slow way.',
    categories: ['Tiffin', 'Meals', 'Coffee and sweets'],
    tables: [2, 2, 4, 4, 4, 6].map((seats, i) => ({ id: i + 1, seats })),
    ownerEmail: 'owner2@demo.restro',
  },
  {
    slug: 'napoli-slice',
    name: 'Napoli Slice',
    tagline: 'Wood-fired pizza and fresh pasta',
    cuisine: 'Italian pizzeria',
    hours: '12:00 pm to 11:30 pm',
    address: '88 Church Road, Koramangala, Bengaluru 560034',
    phone: '+91 99887 76655',
    email: 'ciao@napoli.example',
    about: 'Thin, blistered pizza from a wood-fired oven, pasta rolled in-house and tiramisu made every morning.',
    categories: ['Pizza', 'Pasta', 'Sides', 'Drinks'],
    tables: [2, 2, 4, 4, 4, 4, 6, 6].map((seats, i) => ({ id: i + 1, seats })),
    ownerEmail: 'owner3@demo.restro',
  },
].map((s) => ({ ...s, plan: { paidUntil: Date.now() + day }, suspended: false, sample: true }))

export const SALES_BY_HOUR = [
  { label: '12 pm', revenue: 4200 }, { label: '1 pm', revenue: 9800 }, { label: '2 pm', revenue: 8100 },
  { label: '3 pm', revenue: 2600 }, { label: '4 pm', revenue: 1900 }, { label: '5 pm', revenue: 2400 },
  { label: '6 pm', revenue: 5300 }, { label: '7 pm', revenue: 11200 }, { label: '8 pm', revenue: 15400 },
  { label: '9 pm', revenue: 13900 }, { label: '10 pm', revenue: 7600 },
]

export const SALES_BY_DAY = [
  ['Mon', 61200], ['Tue', 58400], ['Wed', 66900], ['Thu', 72100], ['Fri', 94800], ['Sat', 118300], ['Sun', 109600],
].map(([label, revenue]) => ({ label, revenue }))

export const TOP_DISHES = [
  { label: 'Butter Naan', sold: 212 }, { label: 'Paneer Tikka Masala', sold: 134 },
  { label: 'Butter Chicken', sold: 118 }, { label: 'Vegetable Biryani', sold: 97 },
  { label: 'Sweet Lassi', sold: 86 }, { label: 'Gulab Jamun', sold: 74 },
]

export function demoSeed(now = Date.now()) {
  const menu = [...spice.map(dish('spice-route')), ...leaf.map(dish('green-leaf-cafe')), ...slice.map(dish('napoli-slice'))]
  const make = (n, tableId, status, mins, lines, extra = {}) => {
    const items = lines.map(([id, qty]) => {
      const m = menu.find((x) => x.id === id)
      return { id, name: m.name, price: m.price, qty }
    })
    return {
      id: `ord-seed${n}`,
      restaurantSlug: 'spice-route',
      restaurantName: 'Spice Route',
      type: tableId ? 'dine-in' : 'takeaway',
      tableId,
      status,
      createdAt: now - mins * 60000,
      items,
      total: items.reduce((s, i) => s + i.price * i.qty, 0),
      note: '',
      customerId: 'walk-in',
      customerName: 'Guest',
      ...extra,
    }
  }
  const orders = [
    make('1001', 2, 'preparing', 11, [['m4', 1], ['m8', 3], ['m13', 2]]),
    make('1002', 5, 'placed', 3, [['m1', 1], ['m14', 2]]),
    make('1003', 7, 'ready', 19, [['m10', 2], ['m11', 1]]),
    make('1004', 3, 'preparing', 7, [['m7', 1], ['m9', 1], ['m8', 2]]),
    make('1005', 1, 'served', 54, [['m5', 1], ['m9', 1], ['m12', 2]], { customerId: 'guest@demo.restro', customerName: 'Demo Guest' }),
    // Sample reviews (demo only)
    make('1006', 4, 'served', 60 * 26, [['m7', 2], ['m8', 4]], { customerName: 'Aarav Mehta', rating: 5, review: 'The butter chicken was silky and the naan came out blistered and hot. Easily our favourite dinner this month.' }),
    make('1007', 6, 'served', 60 * 50, [['m10', 2], ['m1', 1], ['m13', 3]], { customerName: 'Nisha Rao', rating: 5, review: 'Beautiful room, attentive service and a biryani that was worth the wait. The paneer tikka is a must.' }),
    make('1008', null, 'served', 60 * 72, [['m4', 1], ['m9', 1]], { customerName: 'Kabir Shah', rating: 4, review: 'Takeaway was packed carefully and still hot after the ride home. Generous portions.' }),
  ]
  const staff = [
    { id: 's1', restaurantSlug: 'spice-route', name: 'Sample Chef', email: 'chef@example.com', role: 'Kitchen' },
    { id: 's2', restaurantSlug: 'spice-route', name: 'Sample Server', email: 'server@example.com', role: 'Floor' },
  ]
  return { shops: SHOPS, menu, orders, staff }
}
