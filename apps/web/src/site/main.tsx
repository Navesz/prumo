import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { browserLocale } from '../i18n/index.js'
import '../index.css'
import { readCatalog } from './load.js'
import { Site } from './site.js'

/**
 * The page arrives complete, with the numbers in it. This puts working controls in its
 * place once the catalogue is here, in one step and with the same content, so nothing on
 * the screen waits and nothing moves.
 *
 * It replaces instead of hydrating on purpose: the file was written with the default
 * size, in English, on the day of the reading, and the visitor may have another size in
 * the address, another language and another day.
 */
const base = import.meta.env.BASE_URL
const root = document.getElementById('root')
if (!root) throw new Error('#root is missing from the page')

const locale = browserLocale()
const show = () => document.documentElement.classList.remove('is-waiting')

try {
  const catalog = await readCatalog(base)
  createRoot(root).render(
    <StrictMode>
      <Site
        catalog={catalog}
        base={base}
        path={window.location.pathname.slice(base.length)}
        search={window.location.search}
        locale={locale}
        now={new Date()}
      />
    </StrictMode>,
  )
  requestAnimationFrame(show)
} catch (error) {
  // The numbers of the day are still on the page, and still right. What is lost is the
  // controls, so it says nothing to the visitor and everything to the console.
  show()
  throw error
}
