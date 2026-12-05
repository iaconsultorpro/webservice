import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { sign, verify } from 'hono/jwt'
import { TEMPLATES, findTemplate } from './templates'
import { sendPush } from './push'

type Bindings = {
  DB: D1Database
  ADMIN_EMAIL?: string
  WALLET_ALIAS?: string
  ADMIN_PASSWORD?: string
  ADMIN_SESSION_SECRET?: string
  AUTH_SESSION_SECRET?: string
  ALLOWED_ORIGINS?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

type Variables = {
  email?: string
  isAdmin?: boolean
}

const DEFAULT_ADMIN = 'lic.gaveglio@gmail.com'
const TRIAL_DAYS = 7
const ADMIN_TOKEN_TTL_SECONDS = 8 * 60 * 60
const USER_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60
const VALID_PLANS = ['mensual', 'anual', 'vida']

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()

// ---------- CORS ----------
app.use('/*', cors({
  origin: (origin, c) => {
    const configured = (c.env.ALLOWED_ORIGINS || '')
      .split(',').map((s: string) => s.trim()).filter(Boolean)
    if (configured.length === 0) return origin || '*'
    return configured.includes(origin) ? origin : configured[0]
  },
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
}))

// ---------- CABECERAS DE SEGURIDAD ----------
app.use('/*', async (c, next) => {
  await next()
  c.res.headers.set('X-Content-Type-Options', 'nosniff')
  c.res.headers.set('X-Frame-Options', 'DENY')
  c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  c.res.headers.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=()')
  c.res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
})

// ---------- HELPERS ----------
const adminEmailOf = (c: any) => (c.env.ADMIN_EMAIL || DEFAULT_ADMIN).toLowerCase().trim()
const isAdminEmail = (c: any, email: string) =>
  (email || '').toLowerCase().trim() === adminEmailOf(c)

const adminSecret = (c: any): string =>
  c.env.ADMIN_SESSION_SECRET || c.env.ADMIN_PASSWORD || ''

const authSecret = (c: any): string =>
  c.env.AUTH_SESSION_SECRET || ''

// ---------- CONTRASEÑAS ----------
const PBKDF2_ITERATIONS = 100_000

function toB64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  )
  return `pbkdf2$sha256$${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(new Uint8Array(bits))}`
}

async function checkPassword(password: string, stored: string): Promise<boolean> {
  const parts = String(stored || '').split('$')
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false
  const iterations = Number(parts[2])
  if (!Number.isFinite(iterations) || iterations < 10_000) return false
  const salt = fromB64(parts[3])
  const expected = fromB64(parts[4])
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    expected.length * 8
  )
  return equalBytes(new Uint8Array(bits), expected)
}

const str = (v: unknown, max = 200): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : ''
const num = (v: unknown, min: number, max: number): number | null => {
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Math.min(max, Math.max(min, n))
}
const isEmail = (s: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

function safeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  }
  return diff === 0
}

// Rate limit en memoria por isolate (protege fuerza bruta básica).
const rateBuckets = new Map<string, { count: number; reset: number }>()
function rateLimit(c: any, key: string, max: number, windowMs: number): boolean {
  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown'
  const k = `${key}:${ip}`
  const now = Date.now()
  const bucket = rateBuckets.get(k)
  if (!bucket || now > bucket.reset) {
    if (rateBuckets.size > 5000) rateBuckets.clear()
    rateBuckets.set(k, { count: 1, reset: now + windowMs })
    return true
  }
  bucket.count++
  return bucket.count <= max
}

function audit(c: any, action: string, target: string, extra: Record<string, unknown> = {}) {
  console.log(JSON.stringify({
    t: new Date().toISOString(),
    action,
    actor: c.get('email') || 'anon',
    target,
    ...extra,
  }))
}

// Caché corta de identidad: evita llamar a Supabase en cada request.
const identityCache = new Map<string, { email: string; isAdmin: boolean; exp: number }>()
const IDENTITY_TTL_MS = 60_000

async function resolveIdentity(c: any): Promise<{ email: string; isAdmin: boolean } | null> {
  const header = c.req.header('Authorization') || ''
  if (!header.startsWith('Bearer ')) return null
  const token = header.slice(7).trim()
  if (!token) return null

  const cached = identityCache.get(token)
  if (cached && cached.exp > Date.now()) return { email: cached.email, isAdmin: cached.isAdmin }

  const remember = (identity: { email: string; isAdmin: boolean }) => {
    if (identityCache.size > 1000) identityCache.clear()
    identityCache.set(token, { ...identity, exp: Date.now() + IDENTITY_TTL_MS })
    return identity
  }

  // 1) Token de administrador (HMAC firmado por nosotros)
  const secret = adminSecret(c)
  if (secret) {
    try {
      const payload: any = await verify(token, secret, 'HS256')
      if (payload?.role === 'admin' && payload?.sub) {
        return remember({ email: String(payload.sub).toLowerCase().trim(), isAdmin: true })
      }
    } catch {
      // no es token de admin; sigue con el token de usuario
    }
  }

  // 2) Token de usuario (HMAC firmado por nosotros con AUTH_SESSION_SECRET)
  const userSecret = authSecret(c)
  if (userSecret) {
    try {
      const payload: any = await verify(token, userSecret, 'HS256')
      if (payload?.role === 'user' && payload?.sub) {
        return remember({ email: String(payload.sub).toLowerCase().trim(), isAdmin: false })
      }
    } catch {
      // token inválido o vencido
    }
  }
  return null
}

// Adjunta identidad a toda la API si hay token válido.
app.use('/api/*', async (c, next) => {
  const id = await resolveIdentity(c)
  if (id) {
    c.set('email', id.email)
    c.set('isAdmin', id.isAdmin)
  }
  await next()
})

const requireUser = (c: any): string | null => c.get('email') || null
const requireAdmin = (c: any): string | null => (c.get('isAdmin') ? c.get('email') : null)

async function vehicleOwner(c: any, id: string): Promise<string | null> {
  const row = await c.env.DB.prepare('SELECT user_id FROM vehicles WHERE id = ?').bind(id).first() as any
  return row ? String(row.user_id) : null
}

async function canAccessVehicle(c: any, id: string): Promise<'ok' | 'notfound' | 'forbidden'> {
  const email = requireUser(c)
  if (!email) return 'forbidden'
  const owner = await vehicleOwner(c, id)
  if (owner === null) return 'notfound'
  if (!c.get('isAdmin') && owner !== email) return 'forbidden'
  return 'ok'
}

async function maintenanceOwner(c: any, id: string): Promise<string | null> {
  const row = await c.env.DB.prepare(
    'SELECT v.user_id AS user_id FROM maintenances m JOIN vehicles v ON v.id = m.vehicle_id WHERE m.id = ?'
  ).bind(id).first() as any
  return row ? String(row.user_id) : null
}

async function partOwner(c: any, id: string): Promise<string | null> {
  const row = await c.env.DB.prepare(
    `SELECT v.user_id AS user_id FROM parts p
     JOIN maintenances m ON m.id = p.maintenance_id
     JOIN vehicles v ON v.id = m.vehicle_id
     WHERE p.id = ?`
  ).bind(id).first() as any
  return row ? String(row.user_id) : null
}

const noAuth = (c: any) => c.json({ error: 'No autenticado' }, 401)
const noAdmin = (c: any) => c.json({ error: 'No autorizado' }, 403)
const noAccess = (c: any) => c.json({ error: 'No autorizado' }, 403)

// ---------- BASE ----------
app.get('/', (c) => c.text('MiService Backend activo'))

app.get('/api/test-db', async (c) => {
  // Diagnóstico: solo el administrador autenticado puede consultarlo.
  if (!requireAdmin(c)) return c.json({ error: 'No autorizado' }, 403)
  try {
    const result = await c.env.DB.prepare('SELECT 1').first()
    return c.json({ message: 'Conexión a D1 exitosa', result })
  } catch {
    return c.json({ message: 'Error de conexión' }, 500)
  }
})

// ---------- MEMBRESÍA ----------
app.get('/api/membership/status', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)

  const isAdmin = c.get('isAdmin') || isAdminEmail(c, email)
  let row = await c.env.DB.prepare('SELECT * FROM memberships WHERE email = ?').bind(email).first<any>()

  if (!row) {
    const trialEnds = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString()
    await c.env.DB.prepare(
      "INSERT INTO memberships (id, email, status, plan, trial_ends_at) VALUES (?, ?, 'trial', 'trial', ?)"
    ).bind(crypto.randomUUID(), email, trialEnds).run()
    row = { email, status: 'trial', plan: 'trial', trial_ends_at: trialEnds }
  }

  let status = row.status || 'none'
  let daysLeft: number | null = null

  if (status === 'trial') {
    const ends = row.trial_ends_at ? new Date(row.trial_ends_at).getTime() : 0
    const diff = ends - Date.now()
    daysLeft = Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)))
    if (diff <= 0) {
      status = 'expired'
      await c.env.DB.prepare("UPDATE memberships SET status = 'expired' WHERE email = ?").bind(email).run()
    }
  }

  return c.json({
    email,
    status: isAdmin ? 'active' : status,
    plan: row.plan || null,
    daysLeft,
    isAdmin,
    walletAlias: c.env.WALLET_ALIAS || 'onedigital.dolarapp',
  })
})

app.post('/api/membership/request', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)
  const body = await c.req.json().catch(() => ({}))
  const plan = VALID_PLANS.includes(String(body.plan)) ? String(body.plan) : 'anual'
  const reference = str(body.reference, 200)

  await c.env.DB.prepare(
    `INSERT INTO memberships (id, email, status, plan, method, reference, created_at)
     VALUES (?, ?, 'pending', ?, 'wallet', ?, CURRENT_TIMESTAMP)
     ON CONFLICT(email) DO UPDATE SET
       status = 'pending',
       plan = excluded.plan,
       reference = excluded.reference,
       created_at = CURRENT_TIMESTAMP`
  ).bind(crypto.randomUUID(), email, plan, reference).run()

  return c.json({ success: true, status: 'pending' })
})

// ---------- AUTH PROPIA (D1) ----------
// Secuencia de hash ficticia: mantiene un costo similar cuando el email no existe,
// para no filtrar por tiempo si la cuenta está registrada.
const DUMMY_HASH = 'pbkdf2$sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='

async function issueUserToken(c: any, email: string) {
  const secret = authSecret(c)
  const exp = Math.floor(Date.now() / 1000) + USER_TOKEN_TTL_SECONDS
  const token = await sign({ sub: email, role: 'user', exp }, secret)
  return { token, exp }
}

app.post('/api/auth/register', async (c) => {
  if (!rateLimit(c, 'auth-register', 5, 60_000)) {
    return c.json({ error: 'Demasiados intentos. Esperá un minuto.' }, 429)
  }
  if (!authSecret(c)) return c.json({ error: 'Servidor mal configurado' }, 500)

  const body = await c.req.json().catch(() => ({}))
  const email = str(body.email, 200).toLowerCase()
  const password = String(body.password || '')

  if (!isEmail(email)) return c.json({ error: 'Email inválido' }, 400)
  // El correo del administrador no puede registrarse como cuenta de usuario:
  // evita que un tercero lo "reclame" y reciba trato de administrador.
  if (email === adminEmailOf(c)) {
    return c.json({ error: 'No pudimos crear la cuenta. Si ya tenés una, iniciá sesión.' }, 400)
  }
  if (password.length < 8) return c.json({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400)
  if (password.length > 200) return c.json({ error: 'La contraseña es demasiado larga.' }, 400)

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?').bind(email).first<any>()
  if (existing) {
    // Mensaje neutro: no confirma si el email existe o no.
    return c.json({ error: 'No pudimos crear la cuenta. Si ya tenés una, iniciá sesión.' }, 400)
  }

  const hash = await hashPassword(password)
  try {
    await c.env.DB.prepare(
      'INSERT INTO users (id, email, name, is_active, password_hash) VALUES (?, ?, ?, 1, ?)'
    ).bind(email, email, email.split('@')[0], hash).run()
  } catch {
    return c.json({ error: 'No pudimos crear la cuenta. Si ya tenés una, iniciá sesión.' }, 400)
  }

  const { token, exp } = await issueUserToken(c, email)
  audit(c, 'auth.register', email)
  return c.json({ ok: true, email, token, exp })
})

app.post('/api/auth/login', async (c) => {
  if (!rateLimit(c, 'auth-login', 10, 60_000)) {
    return c.json({ error: 'Demasiados intentos. Esperá un minuto.' }, 429)
  }
  if (!authSecret(c)) return c.json({ error: 'Servidor mal configurado' }, 500)

  const body = await c.req.json().catch(() => ({}))
  const email = str(body.email, 200).toLowerCase()
  const password = String(body.password || '')
  if (!isEmail(email) || !password) return c.json({ error: 'Email o contraseña incorrectos' }, 401)

  const row = await c.env.DB.prepare(
    'SELECT email, password_hash FROM users WHERE lower(email) = ?'
  ).bind(email).first<any>()

  const ok = await checkPassword(password, row?.password_hash || DUMMY_HASH)
  if (!ok || !row?.password_hash) {
    audit(c, 'auth.login.failed', email)
    return c.json({ error: 'Email o contraseña incorrectos' }, 401)
  }

  const { token, exp } = await issueUserToken(c, email)
  audit(c, 'auth.login', email)
  return c.json({ ok: true, email, token, exp })
})

app.get('/api/auth/me', (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)
  return c.json({ email, isAdmin: Boolean(c.get('isAdmin')) })
})

// ---------- ADMIN ----------
app.post('/api/admin/login', async (c) => {
  if (!rateLimit(c, 'admin-login', 5, 60_000)) {
    return c.json({ error: 'Demasiados intentos. Esperá un minuto.' }, 429)
  }

  const body = await c.req.json().catch(() => ({}))
  const email = str(body.email, 200).toLowerCase()
  const password = String(body.password || '')
  const expected = c.env.ADMIN_PASSWORD || ''
  const secret = adminSecret(c)

  if (!expected || !secret) {
    return c.json({ error: 'Servidor mal configurado: falta ADMIN_PASSWORD' }, 500)
  }
  if (email !== adminEmailOf(c)) return c.json({ error: 'Email no autorizado' }, 403)
  if (!safeEqual(password, expected)) return c.json({ error: 'Contraseña incorrecta' }, 403)

  const exp = Math.floor(Date.now() / 1000) + ADMIN_TOKEN_TTL_SECONDS
  const token = await sign({ sub: email, role: 'admin', exp }, secret)
  audit(c, 'admin.login', email)
  return c.json({ ok: true, email, isAdmin: true, token, exp })
})

// El dueño puede fijar o resetear la contraseña de una cuenta (p. ej. usuarios
// que venían de Supabase y no tienen contraseña propia).
app.post('/api/admin/set-password', async (c) => {
  const admin = requireAdmin(c)
  if (!admin) return noAdmin(c)

  const body = await c.req.json().catch(() => ({}))
  const email = str(body.userEmail, 200).toLowerCase()
  const password = String(body.password || '')
  if (!isEmail(email)) return c.json({ error: 'Email inválido' }, 400)
  if (password.length < 8) return c.json({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400)

  const hash = await hashPassword(password)
  await c.env.DB.prepare(
    `INSERT INTO users (id, email, name, is_active, password_hash)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, is_active = 1`
  ).bind(email, email, email.split('@')[0], hash).run()

  audit(c, 'admin.set-password', email, { by: admin })
  return c.json({ success: true, email })
})

app.get('/api/admin/pending', async (c) => {
  if (!requireAdmin(c)) return noAdmin(c)
  const { results } = await c.env.DB.prepare(
    "SELECT email, plan, reference, created_at FROM memberships WHERE status = 'pending' ORDER BY created_at DESC"
  ).all()
  return c.json({ pending: results })
})

app.post('/api/admin/approve', async (c) => {
  const admin = requireAdmin(c)
  if (!admin) return noAdmin(c)
  const body = await c.req.json().catch(() => ({}))
  const email = str(body.userEmail, 200).toLowerCase()
  if (!isEmail(email)) return c.json({ error: 'userEmail inválido' }, 400)
  const plan = VALID_PLANS.includes(String(body.plan)) ? String(body.plan) : null

  await c.env.DB.prepare(
    "UPDATE memberships SET status = 'active', plan = COALESCE(?, plan), approved_at = CURRENT_TIMESTAMP WHERE email = ?"
  ).bind(plan, email).run()

  audit(c, 'admin.approve', email, { plan })
  return c.json({ success: true })
})

app.post('/api/admin/reject', async (c) => {
  if (!requireAdmin(c)) return noAdmin(c)
  const body = await c.req.json().catch(() => ({}))
  const email = str(body.userEmail, 200).toLowerCase()
  if (!isEmail(email)) return c.json({ error: 'userEmail inválido' }, 400)

  await c.env.DB.prepare("UPDATE memberships SET status = 'expired' WHERE email = ?").bind(email).run()
  audit(c, 'admin.reject', email)
  return c.json({ success: true })
})

app.get('/api/admin/users', async (c) => {
  if (!requireAdmin(c)) return noAdmin(c)
  const { results } = await c.env.DB.prepare(`
    SELECT m.email, m.status, m.plan, m.reference, m.created_at, m.approved_at, m.trial_ends_at,
           (SELECT COUNT(*) FROM vehicles v WHERE v.user_id = m.email) AS vehicle_count
    FROM memberships m
    ORDER BY m.created_at DESC
  `).all()
  return c.json({ users: results })
})

app.post('/api/admin/users', async (c) => {
  if (!requireAdmin(c)) return noAdmin(c)
  const body = await c.req.json().catch(() => ({}))
  const email = str(body.userEmail, 200).toLowerCase()
  if (!isEmail(email)) return c.json({ error: 'Email inválido' }, 400)

  const finalStatus = body.status === 'trial' ? 'trial' : 'active'
  const finalPlan = VALID_PLANS.includes(String(body.plan)) ? String(body.plan) : 'anual'
  const trialEnds = finalStatus === 'trial'
    ? new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString()
    : null

  await c.env.DB.prepare(`
    INSERT INTO memberships (id, email, status, plan, method, reference, approved_at, trial_ends_at, created_at)
    VALUES (?, ?, ?, ?, 'admin', 'Alta manual', ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(email) DO UPDATE SET
      status = excluded.status,
      plan = excluded.plan,
      approved_at = excluded.approved_at,
      trial_ends_at = excluded.trial_ends_at
  `).bind(crypto.randomUUID(), email, finalStatus, finalPlan, finalStatus === 'active' ? new Date().toISOString() : null, trialEnds).run()

  await c.env.DB.prepare(
    'INSERT OR IGNORE INTO users (id, email, name, is_active) VALUES (?, ?, ?, 1)'
  ).bind(email, email, email.split('@')[0]).run()

  audit(c, 'admin.users.create', email, { status: finalStatus, plan: finalPlan })
  return c.json({ success: true })
})

app.put('/api/admin/users', async (c) => {
  if (!requireAdmin(c)) return noAdmin(c)
  const body = await c.req.json().catch(() => ({}))
  const email = str(body.userEmail, 200).toLowerCase()
  if (!isEmail(email)) return c.json({ error: 'userEmail inválido' }, 400)

  const plan = VALID_PLANS.includes(String(body.plan)) ? String(body.plan) : null
  const status = ['active', 'trial', 'pending', 'expired', 'none'].includes(String(body.status))
    ? String(body.status) : null

  if (plan) {
    await c.env.DB.prepare('UPDATE memberships SET plan = ? WHERE email = ?').bind(plan, email).run()
  }
  if (status) {
    await c.env.DB.prepare(
      "UPDATE memberships SET status = ?, approved_at = CASE WHEN ? = 'active' THEN CURRENT_TIMESTAMP ELSE approved_at END WHERE email = ?"
    ).bind(status, status, email).run()
  }

  const target = str(body.newEmail, 200).toLowerCase()
  if (target && target !== email) {
    if (!isEmail(target)) return c.json({ error: 'newEmail inválido' }, 400)
    await c.env.DB.prepare('UPDATE memberships SET email = ? WHERE email = ?').bind(target, email).run()
    await c.env.DB.prepare('UPDATE vehicles SET user_id = ? WHERE user_id = ?').bind(target, email).run()
    await c.env.DB.prepare(
      'INSERT OR IGNORE INTO users (id, email, name, is_active) VALUES (?, ?, ?, 1)'
    ).bind(target, target, target.split('@')[0]).run()
    await c.env.DB.prepare('DELETE FROM users WHERE email = ?').bind(email).run()
  }

  audit(c, 'admin.users.update', email, { plan, status, newEmail: target || null })
  return c.json({ success: true })
})

app.delete('/api/admin/users', async (c) => {
  if (!requireAdmin(c)) return noAdmin(c)
  const body = await c.req.json().catch(() => ({}))
  const email = str(body.userEmail, 200).toLowerCase()
  if (!isEmail(email)) return c.json({ error: 'userEmail inválido' }, 400)
  if (email === adminEmailOf(c)) return c.json({ error: 'No podés eliminar la cuenta de administrador' }, 400)

  const vehs = await c.env.DB.prepare('SELECT id FROM vehicles WHERE user_id = ?').bind(email).all<any>()
  for (const v of (vehs.results || [])) {
    const mains = await c.env.DB.prepare('SELECT id FROM maintenances WHERE vehicle_id = ?').bind(v.id).all<any>()
    for (const m of (mains.results || [])) {
      await c.env.DB.prepare('DELETE FROM parts WHERE maintenance_id = ?').bind(m.id).run()
    }
    await c.env.DB.prepare('DELETE FROM maintenances WHERE vehicle_id = ?').bind(v.id).run()
    await c.env.DB.prepare('DELETE FROM receipts WHERE vehicle_id = ?').bind(v.id).run()
    await c.env.DB.prepare('DELETE FROM mileage_logs WHERE vehicle_id = ?').bind(v.id).run()
  }
  await c.env.DB.prepare('DELETE FROM vehicles WHERE user_id = ?').bind(email).run()
  await c.env.DB.prepare('DELETE FROM memberships WHERE email = ?').bind(email).run()
  await c.env.DB.prepare('DELETE FROM users WHERE email = ?').bind(email).run()

  audit(c, 'admin.users.delete', email)
  return c.json({ success: true })
})

// ---------- VEHÍCULOS ----------
app.get('/api/vehicles', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)

  const { results } = await c.env.DB.prepare(
    'SELECT * FROM vehicles WHERE user_id = ? AND is_demo = 0 ORDER BY rowid DESC'
  ).bind(email).all()

  return c.json({ vehicles: results })
})

app.post('/api/vehicles', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)

  const body = await c.req.json().catch(() => ({}))
  const brand = str(body.brand, 80)
  const model = str(body.model, 80)
  if (!brand || !model) return c.json({ error: 'Faltan datos' }, 400)

  const id = crypto.randomUUID()
  const owner = email

  await c.env.DB.prepare(
    'INSERT OR IGNORE INTO users (id, email, name, is_active) VALUES (?, ?, ?, 1)'
  ).bind(owner, owner, owner.split('@')[0]).run()

  await c.env.DB.prepare(
    `INSERT INTO vehicles (id, user_id, brand, model, year, category, plate, current_km, avg_daily_km, last_km_update, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).bind(
    id,
    owner,
    brand,
    model,
    num(body.year, 1900, 2100),
    str(body.category, 40) || 'auto',
    str(body.plate, 16),
    num(body.current_km, 0, 5_000_000) || 0,
    num(body.avg_daily_km, 0, 10_000) || 0,
    new Date().toISOString()
  ).run()

  return c.json({ success: true, id })
})

app.put('/api/vehicles/:id', async (c) => {
  const id = c.req.param('id')
  const access = await canAccessVehicle(c, id)
  if (access === 'forbidden') return noAccess(c)
  if (access === 'notfound') return c.json({ error: 'No encontrado' }, 404)

  const body = await c.req.json().catch(() => ({}))
  const brand = body.brand === undefined ? null : (str(body.brand, 80) || null)
  const model = body.model === undefined ? null : (str(body.model, 80) || null)
  const year = body.year === undefined ? null : num(body.year, 1900, 2100)
  const category = body.category === undefined ? null : (str(body.category, 40) || null)
  const plate = body.plate === undefined ? null : str(body.plate, 16)

  await c.env.DB.prepare(
    `UPDATE vehicles SET
       brand = COALESCE(?, brand),
       model = COALESCE(?, model),
       year = COALESCE(?, year),
       category = COALESCE(?, category),
       plate = COALESCE(?, plate)
     WHERE id = ?`
  ).bind(brand, model, year, category, plate, id).run()

  return c.json({ success: true })
})

app.delete('/api/vehicles/:id', async (c) => {
  const id = c.req.param('id')
  const access = await canAccessVehicle(c, id)
  if (access === 'forbidden') return noAccess(c)
  if (access === 'notfound') return c.json({ error: 'No encontrado' }, 404)

  await c.env.DB.prepare('DELETE FROM parts WHERE maintenance_id IN (SELECT id FROM maintenances WHERE vehicle_id = ?)').bind(id).run()
  await c.env.DB.prepare('DELETE FROM maintenances WHERE vehicle_id = ?').bind(id).run()
  await c.env.DB.prepare('DELETE FROM mileage_logs WHERE vehicle_id = ?').bind(id).run()
  await c.env.DB.prepare('DELETE FROM receipts WHERE vehicle_id = ?').bind(id).run()
  await c.env.DB.prepare('DELETE FROM vehicles WHERE id = ?').bind(id).run()
  return c.json({ success: true })
})

app.post('/api/vehicles/:id/km', async (c) => {
  const vehicleId = c.req.param('id')
  const access = await canAccessVehicle(c, vehicleId)
  if (access === 'forbidden') return noAccess(c)
  if (access === 'notfound') return c.json({ error: 'No encontrado' }, 404)

  const body = await c.req.json().catch(() => ({}))
  const kmAdded = num(body.km_added, 0, 10_000_000) || 0
  const currentKm = num(body.current_km, 0, 10_000_000)
  if (currentKm === null) return c.json({ error: 'current_km inválido' }, 400)
  const avgDaily = num(body.avg_daily_km, 0, 10_000) || 0
  const now = new Date().toISOString()

  await c.env.DB.prepare(
    'UPDATE vehicles SET current_km = ?, avg_daily_km = ?, last_km_update = ? WHERE id = ?'
  ).bind(currentKm, avgDaily, now, vehicleId).run()

  if (kmAdded > 0) {
    await c.env.DB.prepare(
      'INSERT INTO mileage_logs (id, vehicle_id, km_added) VALUES (?, ?, ?)'
    ).bind(crypto.randomUUID(), vehicleId, kmAdded).run()
  }

  return c.json({ success: true })
})

// ---------- MANTENIMIENTOS ----------
app.get('/api/vehicles/:id/maintenances', async (c) => {
  const id = c.req.param('id')
  const access = await canAccessVehicle(c, id)
  if (access === 'forbidden') return noAccess(c)
  if (access === 'notfound') return c.json({ error: 'No encontrado' }, 404)

  const { results: mains } = await c.env.DB.prepare(
    'SELECT * FROM maintenances WHERE vehicle_id = ? ORDER BY date DESC, rowid DESC'
  ).bind(id).all<any>()

  const { results: parts } = await c.env.DB.prepare(
    `SELECT p.* FROM parts p
     JOIN maintenances m ON m.id = p.maintenance_id
     WHERE m.vehicle_id = ?`
  ).bind(id).all<any>()

  const grouped = (mains || []).map((m: any) => ({
    ...m,
    parts: (parts || []).filter((p: any) => p.maintenance_id === m.id),
  }))

  return c.json({ maintenances: grouped })
})

app.post('/api/vehicles/:id/maintenances', async (c) => {
  const vehicleId = c.req.param('id')
  const access = await canAccessVehicle(c, vehicleId)
  if (access === 'forbidden') return noAccess(c)
  if (access === 'notfound') return c.json({ error: 'No encontrado' }, 404)

  const body = await c.req.json().catch(() => ({}))
  const id = crypto.randomUUID()
  const kmAtService = num(body.km_at_service, 0, 10_000_000) || 0

  await c.env.DB.prepare(
    `INSERT INTO maintenances (id, vehicle_id, date, km_at_service, description, total_cost, receipt_url)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    vehicleId,
    str(body.date, 40) || new Date().toISOString(),
    kmAtService,
    str(body.description, 300),
    num(body.total_cost, 0, 1_000_000_000) || 0,
    str(body.receipt_url, 500)
  ).run()

  const list = Array.isArray(body.parts) ? body.parts.slice(0, 200) : []
  for (const p of list) {
    if (!p || (!p.name && !p.brand && !p.model)) continue
    const partName = str(p.name, 160) || [str(p.brand, 80), str(p.model, 80)].filter(Boolean).join(' ')
    await c.env.DB.prepare(
      `INSERT INTO parts (id, maintenance_id, name, brand, model, cost, purchase_link, purchase_store, purchase_receipt_url, replacement_km_interval, expiration_date, observations, part_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(),
      id,
      partName,
      str(p.brand, 80),
      str(p.model, 80),
      num(p.cost, 0, 1_000_000_000) || 0,
      str(p.purchase_link, 500),
      str(p.purchase_store, 120),
      str(p.purchase_receipt_url, 500),
      num(p.replacement_km_interval, 0, 10_000_000),
      str(p.expiration_date, 40) || null,
      str(p.observations, 500),
      str(p.part_type, 80)
    ).run()
  }

  if (kmAtService > 0) {
    await c.env.DB.prepare('UPDATE vehicles SET current_km = ? WHERE id = ?').bind(kmAtService, vehicleId).run()
  }

  return c.json({ success: true, id })
})

app.delete('/api/maintenances/:id', async (c) => {
  const id = c.req.param('id')
  const email = requireUser(c)
  if (!email) return noAuth(c)
  const owner = await maintenanceOwner(c, id)
  if (owner === null) return c.json({ error: 'No encontrado' }, 404)
  if (!c.get('isAdmin') && owner !== email) return noAdmin(c)

  await c.env.DB.prepare('DELETE FROM parts WHERE maintenance_id = ?').bind(id).run()
  const r = await c.env.DB.prepare('DELETE FROM maintenances WHERE id = ?').bind(id).run()
  if (!r.success) return c.json({ error: 'No se pudo eliminar' }, 500)
  return c.json({ success: true })
})

app.delete('/api/parts/:id', async (c) => {
  const id = c.req.param('id')
  const email = requireUser(c)
  if (!email) return noAuth(c)

  const part = await c.env.DB.prepare('SELECT maintenance_id FROM parts WHERE id = ?').bind(id).first<any>()
  if (!part) return c.json({ error: 'Ítem no encontrado' }, 404)
  const owner = await partOwner(c, id)
  if (owner === null) return c.json({ error: 'No encontrado' }, 404)
  if (!c.get('isAdmin') && owner !== email) return noAdmin(c)

  await c.env.DB.prepare('DELETE FROM parts WHERE id = ?').bind(id).run()

  const agg = await c.env.DB.prepare(
    'SELECT COALESCE(SUM(cost), 0) AS total FROM parts WHERE maintenance_id = ?'
  ).bind(part.maintenance_id).first<any>()

  await c.env.DB.prepare('UPDATE maintenances SET total_cost = ? WHERE id = ?')
    .bind(agg?.total || 0, part.maintenance_id).run()

  return c.json({ success: true })
})

// ---------- COMPROBANTES ----------
const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

app.post('/api/receipts', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)

  const body = await c.req.json().catch(() => ({}))
  const vehicleId = str(body.vehicle_id, 80)
  const dataUrl = typeof body.data_url === 'string' ? body.data_url : ''

  const access = await canAccessVehicle(c, vehicleId)
  if (access === 'forbidden') return noAccess(c)
  if (access === 'notfound') return c.json({ error: 'Vehículo no encontrado' }, 404)

  if (!dataUrl.startsWith('data:image/')) return c.json({ error: 'Imagen inválida' }, 400)
  if (dataUrl.length > 4_000_000) return c.json({ error: 'Imagen demasiado grande (máx ~3 MB)' }, 413)

  const comma = dataUrl.indexOf(',')
  const meta = dataUrl.slice(5, comma)
  const mime = (meta.split(';')[0] || '').toLowerCase()
  if (!ALLOWED_IMAGE_MIMES.includes(mime)) return c.json({ error: 'Formato de imagen no permitido' }, 415)

  const data = dataUrl.slice(comma + 1)
  const id = crypto.randomUUID()

  await c.env.DB.prepare(
    'INSERT INTO receipts (id, vehicle_id, mime, data, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, vehicleId, mime, data, new Date().toISOString()).run()

  return c.json({ success: true, id, url: `/api/receipts/${id}` })
})

app.get('/api/receipts/:id', async (c) => {
  const id = c.req.param('id')
  const row = await c.env.DB.prepare('SELECT mime, data FROM receipts WHERE id = ?').bind(id).first<any>()
  if (!row) return c.json({ error: 'No encontrado' }, 404)
  if (!ALLOWED_IMAGE_MIMES.includes(String(row.mime))) return c.json({ error: 'Formato inválido' }, 415)

  const bin = atob(row.data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)

  return c.body(bytes, 200, {
    'Content-Type': row.mime,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-site',
    'Content-Disposition': 'inline',
    // El UUID es la capacidad de acceso: no cachear en intermediarios.
    'Cache-Control': 'private, max-age=86400',
  })
})

// ---------- PLANTILLAS ----------
app.get('/api/templates', (c) => {
  const marca = c.req.query('marca') || undefined
  const modelo = c.req.query('modelo') || undefined
  const t = findTemplate(marca, modelo)
  if (!t) return c.json({ template: null, available: TEMPLATES.map((x) => `${x.marca} ${x.modelo}`) })
  return c.json({ template: t })
})

// ---------- PUSH ----------
// La clave pública VAPID es pública por diseño: el navegador la necesita para suscribirse.
app.get('/api/push/key', (c) => {
  const publicKey = c.env.VAPID_PUBLIC_KEY || ''
  if (!publicKey) return c.json({ error: 'Push no configurado' }, 503)
  return c.json({ publicKey })
})

app.get('/api/push/status', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)
  const row = await c.env.DB.prepare(
    'SELECT COUNT(*) AS total FROM push_subscriptions WHERE user_email = ?'
  ).bind(email).first<any>()
  return c.json({ devices: Number(row?.total || 0) })
})

app.post('/api/push/subscribe', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)
  if (!c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY) {
    return c.json({ error: 'Push no configurado' }, 503)
  }

  const body = await c.req.json().catch(() => ({}))
  const endpoint = str(body.endpoint, 1000)
  const p256dh = str(body.keys?.p256dh, 300)
  const auth = str(body.keys?.auth, 300)
  if (!endpoint || !p256dh || !auth) return c.json({ error: 'Suscripción inválida' }, 400)
  if (!/^https:\/\//.test(endpoint)) return c.json({ error: 'Endpoint inválido' }, 400)

  // Un endpoint pertenece a un solo dispositivo: si cambia de dueño, se reasigna.
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (id, user_email, endpoint, p256dh, auth)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_email = excluded.user_email,
       p256dh = excluded.p256dh,
       auth = excluded.auth`
  ).bind(crypto.randomUUID(), email, endpoint, p256dh, auth).run()

  audit(c, 'push.subscribe', email)
  return c.json({ ok: true })
})

app.post('/api/push/unsubscribe', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)
  const body = await c.req.json().catch(() => ({}))
  const endpoint = str(body.endpoint, 1000)
  if (!endpoint) return c.json({ error: 'Endpoint requerido' }, 400)

  await c.env.DB.prepare(
    'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_email = ?'
  ).bind(endpoint, email).run()
  return c.json({ ok: true })
})

app.post('/api/push/test', async (c) => {
  const email = requireUser(c)
  if (!email) return noAuth(c)

  const subs = await c.env.DB.prepare(
    'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_email = ?'
  ).bind(email).all<any>()

  const rows = subs.results || []
  if (!rows.length) return c.json({ error: 'No hay dispositivos suscriptos' }, 404)

  let sent = 0
  for (const row of rows) {
    const r = await sendPush(c.env, {
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    }, {
      title: 'MiService',
      body: 'Notificaciones activadas correctamente. Te vamos a avisar antes de cada vencimiento.',
      url: '/',
      tag: 'miservice-test',
    })
    if (r.ok) sent++
    if (r.expired) {
      await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(row.endpoint).run()
    }
  }

  return c.json({ ok: true, sent, devices: rows.length })
})

// Solo el dueño: cuánta gente va a recibir una notificación manual.
app.get('/api/admin/broadcast/audience', async (c) => {
  const admin = requireAdmin(c)
  if (!admin) return noAdmin(c)
  const row = await c.env.DB.prepare(
    'SELECT COUNT(*) AS devices, COUNT(DISTINCT user_email) AS users FROM push_subscriptions'
  ).first<any>()
  return c.json({
    ok: true,
    devices: Number(row?.devices || 0),
    users: Number(row?.users || 0),
  })
})

// Solo el dueño: envía una notificación manual a todos los dispositivos suscriptos.
app.post('/api/admin/broadcast', async (c) => {
  const admin = requireAdmin(c)
  if (!admin) return noAdmin(c)
  if (!rateLimit(c, 'admin-broadcast', 5, 60_000)) {
    return c.json({ error: 'Demasiados envíos. Esperá un minuto.' }, 429)
  }

  const body = await c.req.json().catch(() => ({}))
  const title = str(body.title, 80).trim() || 'MiService'
  const message = str(body.message, 300).trim()
  if (!message) return c.json({ error: 'Escribí el mensaje a enviar.' }, 400)
  const url = str(body.url, 300).trim() || '/'

  if (!c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY) {
    return c.json({ error: 'Faltan las claves VAPID.' }, 500)
  }

  const subs = await c.env.DB.prepare(
    'SELECT endpoint, p256dh, auth, user_email FROM push_subscriptions'
  ).all<any>()
  const rows = subs.results || []
  const users = new Set<string>()
  for (const r of rows) users.add(String(r.user_email || '').toLowerCase())

  let sent = 0
  for (const row of rows) {
    const r = await sendPush(c.env, {
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    }, {
      title,
      body: message,
      url,
      tag: 'miservice-broadcast',
    })
    if (r.ok) sent++
    if (r.expired) {
      await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(row.endpoint).run()
    }
  }

  const result = { sent, devices: rows.length, users: users.size }
  audit(c, 'admin.broadcast', admin, { title, message, ...result })
  return c.json({ ok: true, ...result })
})

// Solo el dueño: ejecuta el mismo aviso que corre el cron, para probarlo sin esperar.
app.post('/api/admin/run-alerts', async (c) => {
  const admin = requireAdmin(c)
  if (!admin) return noAdmin(c)
  if (!rateLimit(c, 'admin-run-alerts', 3, 60_000)) {
    return c.json({ error: 'Demasiados intentos. Esperá un minuto.' }, 429)
  }
  const result = await runDailyAlerts(c.env)
  audit(c, 'admin.run-alerts', admin, result)
  return c.json({ ok: true, ...result })
})

// Solo el dueño: diagnóstico rápido de las funciones clave (para comprobar reportes).
app.get('/api/admin/health', async (c) => {
  const admin = requireAdmin(c)
  if (!admin) return noAdmin(c)

  const checks: { name: string; ok: boolean; detail: string; optional?: boolean }[] = []
  const add = (name: string, ok: boolean, detail: string, optional = false) =>
    checks.push({ name, ok, detail, optional })

  let counts: any = null
  try {
    await c.env.DB.prepare('SELECT 1').first()
    counts = await c.env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM users) AS users,
              (SELECT COUNT(*) FROM vehicles) AS vehicles,
              (SELECT COUNT(*) FROM maintenances) AS maintenances,
              (SELECT COUNT(*) FROM parts) AS parts,
              (SELECT COUNT(*) FROM memberships) AS memberships`
    ).first()
    add('Base de datos (D1)', true, 'conexión OK')
    add('Datos', true, `${counts?.users ?? 0} usuarios · ${counts?.vehicles ?? 0} vehículos · ${counts?.maintenances ?? 0} services · ${counts?.parts ?? 0} repuestos`)
  } catch (e: any) {
    add('Base de datos (D1)', false, String(e?.message || e))
  }

  add('Contraseñas (auth propia)', Boolean(c.env.AUTH_SESSION_SECRET), c.env.AUTH_SESSION_SECRET ? 'secreto configurado' : 'falta AUTH_SESSION_SECRET')
  add('Firma de admin', Boolean(adminSecret(c)), adminSecret(c) ? 'secreto configurado' : 'falta ADMIN_SESSION_SECRET')
  add('Token de push (VAPID)', Boolean(c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY), c.env.VAPID_PUBLIC_KEY ? 'claves configuradas' : 'faltan claves VAPID')

  try {
    const subs = await c.env.DB.prepare(
      'SELECT COUNT(*) AS total, MAX(created_at) AS last FROM push_subscriptions'
    ).first<any>()
    const total = Number(subs?.total || 0)
    add('Dispositivos con avisos', total > 0, total > 0 ? `${total} dispositivo(s) · último alta: ${subs?.last || '—'}` : 'ningún dispositivo suscripto', true)
  } catch (e: any) {
    add('Dispositivos con avisos', false, String(e?.message || e), true)
  }

  add('Cron de avisos', true, '0 11 * * * (08:00 Argentina), fecha y kilometraje')
  const ok = checks.every(ch => ch.ok || ch.optional)
  return c.json({ ok, checks, counts, serverTime: new Date().toISOString() })
})

// ---------- CRON: avisos de service (fecha Y kilometraje) ----------
// Un repuesto vence por fecha o por kilometraje, lo que ocurra primero.
// Se avisa en la última semana de cualquiera de los dos relojes.
const ALERT_WINDOW_DAYS = 7
const OVERDUE_GRACE_DAYS = 30
const KM_FALLBACK_WINDOW = 300 // sin promedio diario, avisa en los últimos 300 km
const KM_FALLBACK_GRACE = 2000

function utcToday(): number {
  const now = new Date()
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
}

function daysUntil(dateStr: string): number | null {
  const raw = String(dateStr || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  const [y, m, d] = raw.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - utcToday()) / 86_400_000)
}

type ServiceAlert = {
  label: string
  vehicle: string
  reason: string
  overdue: boolean
  urgency: number
}

async function runDailyAlerts(env: any): Promise<{ users: number; sent: number; alerts: number }> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return { users: 0, sent: 0, alerts: 0 }

  const rows = await env.DB.prepare(
    `SELECT p.id AS part_id, p.name AS part_name, p.expiration_date,
            p.replacement_km_interval AS interval_km,
            m.km_at_service, v.brand, v.model, v.current_km, v.avg_daily_km,
            v.user_id AS user_email
     FROM parts p
     JOIN maintenances m ON m.id = p.maintenance_id
     JOIN vehicles v ON v.id = m.vehicle_id
     WHERE p.expiration_date IS NOT NULL OR p.replacement_km_interval IS NOT NULL`
  ).all<any>()

  const byUser = new Map<string, ServiceAlert[]>()
  for (const row of rows.results || []) {
    const email = String(row.user_email || '').toLowerCase()
    if (!email) continue

    const label = String(row.part_name || 'Repuesto').trim()
    const vehicle = [row.brand, row.model].filter(Boolean).join(' ')
    const reasons: string[] = []
    let urgency = Number.POSITIVE_INFINITY
    let overdue = false

    // Reloj 1: fecha de vencimiento.
    const dateDays = row.expiration_date ? daysUntil(row.expiration_date) : null
    if (dateDays !== null && dateDays <= ALERT_WINDOW_DAYS && dateDays >= -OVERDUE_GRACE_DAYS) {
      urgency = Math.min(urgency, dateDays)
      overdue = overdue || dateDays < 0
      reasons.push(dateDays < 0
        ? `venció hace ${Math.abs(dateDays)} día(s)`
        : `vence en ${dateDays} día(s)`)
    }

    // Reloj 2: kilometraje del ciclo de vida del repuesto.
    const intervalKm = Number(row.interval_km)
    const kmAtService = Number(row.km_at_service)
    const currentKm = Number(row.current_km)
    const avgDaily = Number(row.avg_daily_km)
    if (Number.isFinite(intervalKm) && intervalKm > 0 &&
        Number.isFinite(kmAtService) && Number.isFinite(currentKm)) {
      const dueKm = kmAtService + intervalKm
      const kmLeft = dueKm - currentKm
      const estDays = Number.isFinite(avgDaily) && avgDaily > 0 ? kmLeft / avgDaily : null

      const inWindow = estDays !== null
        ? (estDays <= ALERT_WINDOW_DAYS && estDays >= -OVERDUE_GRACE_DAYS)
        : (kmLeft <= KM_FALLBACK_WINDOW && kmLeft >= -KM_FALLBACK_GRACE)

      if (inWindow) {
        overdue = overdue || kmLeft <= 0
        if (estDays !== null) urgency = Math.min(urgency, estDays)
        else urgency = Math.min(urgency, kmLeft <= 0 ? 0 : 1)
        reasons.push(kmLeft <= 0
          ? `pasó el cambio por ${Math.abs(Math.round(kmLeft)).toLocaleString('es-AR')} km`
          : `le quedan ${Math.round(kmLeft).toLocaleString('es-AR')} km`)
      }
    }

    if (!reasons.length) continue
    if (!byUser.has(email)) byUser.set(email, [])
    byUser.get(email)!.push({
      label,
      vehicle,
      reason: reasons.join(' y '),
      overdue,
      urgency,
    })
  }

  let sent = 0
  let alerts = 0
  for (const [email, items] of byUser) {
    const subs = await env.DB.prepare(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_email = ?'
    ).bind(email).all<any>()
    const devices = subs.results || []
    if (!devices.length) continue

    items.sort((a, b) => (Number(b.overdue) - Number(a.overdue)) || (a.urgency - b.urgency))
    alerts += items.length
    const first = items[0]
    const prefix = first.vehicle ? `${first.label} (${first.vehicle})` : first.label
    const body = items.length === 1
      ? `${prefix}: ${first.reason}.`
      : `Tenés ${items.length} repuestos con service pendiente. ${prefix}: ${first.reason}, y ${items.length - 1} más.`

    for (const row of devices) {
      const r = await sendPush(env, {
        endpoint: row.endpoint,
        keys: { p256dh: row.p256dh, auth: row.auth },
      }, {
        title: first.overdue ? 'Service vencido en MiService' : 'Service próximo en MiService',
        body,
        url: '/',
        tag: 'miservice-service',
      })
      if (r.ok) sent++
      if (r.expired) {
        await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(row.endpoint).run()
      }
    }
  }

  return { users: byUser.size, sent, alerts }
}

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: any, ctx: ExecutionContext) {
    ctx.waitUntil(runDailyAlerts(env))
  },
} 
