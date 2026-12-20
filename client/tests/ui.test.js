import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { build } from 'esbuild'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

test('React assistant streams chat across routes, shows sources, starts fresh chats, and renders guest starters', async (t) => {
  const dom = new JSDOM('<html><body></body></html>', { url: 'http://localhost:3000' })
  const { window } = dom
  Object.assign(globalThis, {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    localStorage: window.localStorage,
  })
  window.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  window.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
  const { render, screen, fireEvent, cleanup } = await import('@testing-library/react')
  const folder = resolve('node_modules/.cache/restro-tests')
  await mkdir(folder, { recursive: true })
  const path = resolve(folder, 'assistant-' + process.pid + '.mjs')
  t.after(async () => {
    cleanup()
    dom.window.close()
    await rm(path, { force: true })
  })
  const result = await build({
    stdin: {
      contents: `
      import { MemoryRouter, Link, Routes, Route } from 'react-router-dom'
      import { AuthProvider } from '@contexts/AuthContext'
      import ThemeToggle from '@components/ui/ThemeToggle'
      import Assistant from '@features/ai/Assistant'
      import Starters from './src/features/ai/Starters'
      import AssistantPage from './src/pages/AssistantPage'
      import api from '@services/api'
      api.defaults.adapter=async()=>({data:{name:'Guest',id:'test',role:'customer'},status:200})
      export const guestStarters=<Starters page="menu" guest onAsk={()=>{}}/>
      export const markup=<MemoryRouter initialEntries={['/customer/orders']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><AuthProvider>
        <ThemeToggle/><Link to="/restaurants">Leave page</Link>
        <Routes><Route path="/ai-assistant" element={<AssistantPage/>}/><Route path="*" element={null}/></Routes>
        <Assistant/>
      </AuthProvider></MemoryRouter>
    `,
      resolveDir: process.cwd(),
      loader: 'jsx',
    },
    jsx: 'automatic',
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    define: { 'import.meta.env': '{}' },
    alias: Object.fromEntries(
      ['features', 'contexts', 'services', 'components', 'utils'].map((k) => [
        '@' + k,
        resolve('src', k),
      ]),
    ),
  })
  await writeFile(path, result.outputFiles[0].contents)
  const { markup, guestStarters } = await import(pathToFileURL(path).href)
  const answer =
    'Here is the **menu** [1].\n\n| Dish | Price |\n| --- | --- |\n| Rice | ₹100 |\n\n```js\nconst total = 100\n```'
  let payload
  globalThis.fetch = async (url, options) => {
    payload = JSON.parse(options.body)
    const frames = [
      ['session', { conversationId: 'one' }],
      ['status', { message: 'Checking records…' }],
      ['delta', { text: answer }],
      [
        'done',
        {
          id: 'one',
          message: payload.message,
          answer,
          sources: [{ id: 1, title: 'Current dishes', excerpt: 'Rice, ₹100' }],
        },
      ],
    ]
    return new Response(
      frames.map(([k, v]) => 'event: ' + k + '\ndata: ' + JSON.stringify(v) + '\n\n').join(''),
      { headers: { 'Content-Type': 'text/event-stream' } },
    )
  }
  render(markup)
  const click = (name) => fireEvent.click(screen.getByRole('button', { name }))
  click('Use dark mode')
  assert.equal(document.documentElement.classList.contains('dark'), true)
  click('Open AI assistant')
  fireEvent.click(await screen.findByText('Show my recent orders'))
  await screen.findByRole('table')
  assert.equal(payload.page, 'orders')
  assert.equal(document.querySelector('pre code').textContent.trim(), 'const total = 100')
  click(/\[1\] Current dishes/)
  assert.equal(
    screen.getByRole('dialog', { name: 'Source details' }).textContent.includes('Rice, ₹100'),
    true,
  )
  click('Close source')
  fireEvent.click(screen.getByRole('link', { name: 'Open full assistant' }))
  await screen.findByRole('region', { name: 'Restro assistant' })
  assert.ok(screen.getByRole('table'))
  fireEvent.click(screen.getByText('Leave page'))
  click('Open AI assistant')
  assert.ok(screen.getByRole('table'))
  click('New chat')
  assert.equal(screen.queryByRole('table'), null)
  click('Collapse assistant')
  assert.ok(screen.getByLabelText('Open AI assistant'))
  cleanup()
  render(guestStarters)
  assert.equal(screen.getAllByRole('button').length, 7)
  assert.ok(screen.getByRole('button', { name: 'Recommend food for two people' }))
})

test('Owner layout remains mounted when moving between sidebar routes', async (t) => {
  const dom = new JSDOM('<html><body></body></html>', { url: 'http://localhost:3000' })
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    MutationObserver: dom.window.MutationObserver,
  })
  const { render, fireEvent, cleanup } = await import('@testing-library/react')
  const folder = resolve('node_modules/.cache/restro-tests')
  await mkdir(folder, { recursive: true })
  const path = resolve(folder, 'layout-route-' + process.pid + '.mjs')
  t.after(async () => {
    cleanup()
    dom.window.close()
    await rm(path, { force: true })
  })
  const result = await build({
    stdin: {
      contents: `
        import { useEffect } from 'react'
        import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom'
        import ErrorBoundary from './src/components/ui/ErrorBoundary.jsx'
        function Layout() {
          useEffect(() => { window.layoutMounts = (window.layoutMounts || 0) + 1 }, [])
          return <><Link to="/owner/qr">Table QR codes</Link><Outlet /></>
        }
        function App() {
          const { pathname } = useLocation()
          return <ErrorBoundary resetKey={pathname}><Routes>
            <Route element={<Layout />}>
              <Route path="/owner/orders" element={<p>Orders</p>} />
              <Route path="/owner/qr" element={<p>QR codes</p>} />
            </Route>
          </Routes></ErrorBoundary>
        }
        export const markup = <MemoryRouter initialEntries={['/owner/orders']}><App /></MemoryRouter>
      `,
      resolveDir: process.cwd(),
      loader: 'jsx',
    },
    jsx: 'automatic',
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    packages: 'external',
  })
  await writeFile(path, result.outputFiles[0].contents)
  const { markup } = await import(pathToFileURL(path).href)
  const { container } = render(markup)
  fireEvent.click(container.querySelector('a'))
  assert.match(container.textContent, /QR codes/)
  assert.equal(window.layoutMounts, 1)
})
