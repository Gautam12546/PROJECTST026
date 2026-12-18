import { useState } from 'react'
import { Sun, Moon } from 'lucide-react'
export default function ThemeToggle() {
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'))
  const title = dark ? 'Use light mode' : 'Use dark mode'
  return (
    <button
      className="theme-switch"
      aria-label={title}
      title={title}
      onClick={() => {
        document.documentElement.classList.toggle('dark', !dark)
        localStorage.setItem('restro_theme', dark ? 'light' : 'dark')
        setDark(!dark)
      }}
    >
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  )
}
