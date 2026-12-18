// Sample data used to bootstrap a fresh database. The server owns this data;
// the client never imports it and receives everything over the API.

export const RESTAURANT = {
  slug: 'spice-route',
  name: 'Spice Route',
  tagline: 'Tandoor, slow gravies and warm hospitality',
  cuisine: 'North Indian kitchen and tandoor',
  hours: '12:00 pm to 11:00 pm',
  address: '12 Heritage Lane, Indiranagar, Bengaluru 560038',
  phone: '+91 98765 43210',
  email: 'hello@spiceroute.example',
  about:
    'A neighbourhood kitchen built around the tandoor. Everything is cooked to order, from charred kebabs to slow-simmered dal, and served the moment it is ready.',
}

export const DEFAULT_CATEGORIES = ['Starters', 'Mains', 'Breads and rice', 'Desserts', 'Drinks']
export const CATEGORIES = DEFAULT_CATEGORIES
export const ARTS = ['bowl', 'skewer', 'rounds', 'rice', 'bread', 'glass']

// Default illustration for a dish added without one: [art, [food, accent, garnish]]
export const LOOK_FALLBACK = ['bowl', ['#D9541E', '#F1D9A5', '#3F7A35']]
export const LOOK = {
  Starters: ['skewer', ['#E9B458', '#B8461B', '#4D7C3A']],
  Mains: ['bowl', ['#D9541E', '#F1D9A5', '#3F7A35']],
  'Breads and rice': ['rice', ['#F3EBD3', '#8B6B34', '#4F8A3D']],
  Desserts: ['rounds', ['#7A2E12', '#C9782A', '#9CBF5A']],
  Drinks: ['glass', ['#CFE08A', '#EEF6C4', '#4E8A2E']],
}

// A new shop starts with a few tables; the owner changes the number in Tables and QR codes.
export const defaultTables = (count = 8) => Array.from({ length: count }, (_, i) => ({ id: i + 1, seats: 4 }))
export const TABLES = [2, 4, 4, 2, 4, 6, 4, 2].map((seats, i) => ({ id: i + 1, seats }))

// art: which plate drawing to use, colors: [food, accent, garnish]
export const MENU = [
  { id: 'm1', name: 'Paneer Tikka', category: 'Starters', price: 240, tags: ['vegetarian', 'spicy', 'gluten-free'], prep: 14, desc: 'Charred paneer, peppers and onion with mint chutney.', art: 'skewer', colors: ['#E9B458', '#B8461B', '#4D7C3A'] },
  { id: 'm2', name: 'Hara Bhara Kebab', category: 'Starters', price: 190, tags: ['vegetarian'], prep: 12, desc: 'Spinach and green pea patties, crisp outside.', art: 'rounds', colors: ['#5E7F2E', '#8FA84A', '#E9D8A6'] },
  { id: 'm3', name: 'Chicken Seekh Kebab', category: 'Starters', price: 290, tags: ['spicy'], prep: 16, desc: 'Minced chicken with green chilli, cooked on skewers.', art: 'skewer', colors: ['#9A4A24', '#5C2A14', '#6A9A3B'] },
  { id: 'm4', name: 'Paneer Tikka Masala', category: 'Mains', price: 280, tags: ['vegetarian', 'spicy', 'gluten-free'], prep: 18, desc: 'Charred paneer in a creamy tomato gravy.', art: 'bowl', colors: ['#D9541E', '#F1D9A5', '#3F7A35'] },
  { id: 'm5', name: 'Jain Dal Makhani', category: 'Mains', price: 220, tags: ['vegetarian', 'jain', 'gluten-free'], prep: 15, desc: 'Slow-cooked black lentils, no onion or garlic.', art: 'bowl', colors: ['#6B2F1C', '#EAD7B0', '#4C8B3F'] },
  { id: 'm6', name: 'Chana Masala', category: 'Mains', price: 180, tags: ['vegetarian', 'vegan', 'spicy', 'gluten-free'], prep: 12, desc: 'Chickpeas simmered with ginger, tomato and whole spices.', art: 'bowl', colors: ['#B8641F', '#E8B866', '#2F6B31'] },
  { id: 'm7', name: 'Butter Chicken', category: 'Mains', price: 340, tags: ['gluten-free'], prep: 20, desc: 'Tandoor chicken folded into a mild tomato butter sauce.', art: 'bowl', colors: ['#E2681F', '#FBE3B8', '#5A8F3C'] },
  { id: 'm8', name: 'Butter Naan', category: 'Breads and rice', price: 60, tags: ['vegetarian'], prep: 6, desc: 'Soft leavened bread from the tandoor.', art: 'bread', colors: ['#E3B368', '#8A5520', '#FBE9B7'] },
  { id: 'm9', name: 'Jeera Rice', category: 'Breads and rice', price: 130, tags: ['vegetarian', 'vegan', 'jain', 'gluten-free'], prep: 10, desc: 'Basmati rice tempered with cumin.', art: 'rice', colors: ['#F3EBD3', '#8B6B34', '#4F8A3D'] },
  { id: 'm10', name: 'Vegetable Biryani', category: 'Breads and rice', price: 260, tags: ['vegetarian', 'spicy', 'gluten-free'], prep: 22, desc: 'Layered rice and vegetables, sealed and slow cooked.', art: 'rice', colors: ['#E8A62E', '#C2461C', '#3E7D3A'] },
  { id: 'm11', name: 'Gulab Jamun (2 pcs)', category: 'Desserts', price: 120, tags: ['vegetarian'], prep: 5, desc: 'Warm milk dumplings in rose and cardamom syrup.', art: 'rounds', colors: ['#7A2E12', '#C9782A', '#9CBF5A'] },
  { id: 'm12', name: 'Kesar Kulfi', category: 'Desserts', price: 140, tags: ['vegetarian', 'jain', 'gluten-free'], prep: 4, desc: 'Dense saffron ice cream with pistachio.', art: 'rounds', colors: ['#EFC65A', '#F8E7A8', '#7FA34A'] },
  { id: 'm13', name: 'Sweet Lassi', category: 'Drinks', price: 110, tags: ['vegetarian', 'jain', 'gluten-free'], prep: 4, desc: 'Chilled churned yoghurt with a pinch of cardamom.', art: 'glass', colors: ['#F6E9C8', '#E7C877', '#6E9B45'] },
  { id: 'm14', name: 'Fresh Lime Soda', category: 'Drinks', price: 80, tags: ['vegetarian', 'vegan', 'jain', 'gluten-free'], prep: 3, desc: 'Sweet, salted or both.', art: 'glass', colors: ['#CFE08A', '#EEF6C4', '#4E8A2E'] },
]
