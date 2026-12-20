import { BookOpen, Utensils, ReceiptText, Sparkles } from 'lucide-react'

export function category(path) {
  if (/^\/(r|restaurant|qr|menu)(\/|$)/.test(path)) return 'menu'
  if (path.startsWith('/customer/orders')) return 'orders'
  if (/^\/(owner|admin)/.test(path)) return 'work'
  if (/^\/customer\/(cart|checkout)/.test(path)) return 'cart'
  return 'general'
}
const options = {
  general: [
    'Which vegetarian mains cost under ₹300?',
    'When is the restaurant open?',
    'What is the cancellation policy?',
  ],
  menu: [
    'Which Jain dishes are available?',
    'Compare the vegetarian starters',
    'What desserts cost less than ₹150?',
  ],
  work: [
    'Summarize the active kitchen queue',
    'Find our staff service guidelines',
    'Open the kitchen board',
  ],
  cart: ['Suggest a drink under ₹150', 'Open my cart', 'How can I pay at the table?'],
  orders: [
    'What’s the status of my last order?',
    'Show my recent orders',
    'Help me open a support ticket',
  ],
}
const icons = [Utensils, BookOpen, ReceiptText]
export default function Starters({ page, onAsk, demo, guest = false }) {
  const items = demo
    ? ['Vegetarian dishes under ₹300', 'What Jain dishes do you have?', 'Dessert under ₹150']
    : guest
      ? [
          'Recommend something under ₹300',
          'Show vegetarian dishes',
          'Something spicy',
          'What is popular today?',
          'Show Jain food',
          'Desserts under ₹150',
          'Recommend food for two people',
        ]
    : options[page]
  return (
    <div className="ai-welcome">
      <span className="assistant-mark">
        <Sparkles size={23} />
      </span>
      <h2 className="text-heading-lg font-display mt-4">How can I help?</h2>
      <p className="text-sm text-restro-text-secondary mt-1 mb-5">
        {demo
          ? 'Demo mode matches your words against the menu. A live server also checks your orders and documents.'
          : 'Ask about the menu, restaurant policies, or your orders.'}
      </p>
      {items.map((item, i) => {
        const Icon = icons[i % icons.length]
        return (
          <button type="button" className="starter" key={item} onClick={() => onAsk(item)}>
            <Icon size={17} />
            {item}
          </button>
        )
      })}
    </div>
  )
}
