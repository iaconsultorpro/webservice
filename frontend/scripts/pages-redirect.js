// pages-redirect.js - Solo en builds de Cloudflare Pages.
// La app y la landing ya viven en el Worker; Pages queda como redireccionador
// permanente para no romper enlaces viejos (webservice-7nf.pages.dev).
// No se agrega en el build local ni en el del Worker para evitar bucles.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

if (!process.env.CF_PAGES) {
  process.exit(0)
}

const file = path.join(__dirname, '..', 'dist', '_redirects')
const rule = '\n# Consolidado en el Worker\n/*  https://miservice.iaconsultorpro.workers.dev/:splat  301\n'
const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''

if (!current.includes('iaconsultorpro.workers.dev/:splat')) {
  fs.appendFileSync(file, rule)
  console.log('✅ Redirect de Pages al Worker agregado')
} else {
  console.log('ℹ️ Redirect de Pages ya presente')
}
