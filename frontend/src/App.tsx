import { useState, useEffect } from 'react'
import Landing from './Landing.tsx'
import './Landing.css'

const API = 'https://miservice-backend.iaconsultorpro.workers.dev'
const ADMIN_SESSION_KEY = 'miservice_admin_session'
const USER_SESSION_KEY = 'miservice_user_session'

const PLANS = [
  { id: 'mensual', name: 'MENSUAL', price: 'ARS $7.400', per: '/ mes', note: '', sub: '' },
  { id: 'anual', name: 'ANUAL', price: 'ARS $39.000', per: '/ año', note: '-56% · MEJOR OFERTA', sub: 'Equivale a $3.250 por mes' },
  { id: 'vida', name: 'DE POR VIDA', price: 'ARS $69.900', per: '/ pago único', note: '', sub: '' },
]

const CATEGORIES = ['Auto', 'Camioneta', 'Camión', 'Moto', 'Utilitario', 'Otro']
const BRANDS = ['Abarth', 'Alfa Romeo', 'Aston Martin', 'Audi', 'Bentley', 'BMW', 'BYD', 'Cadillac', 'Chery', 'Chevrolet', 'Chrysler', 'Citroën', 'Cupra', 'Dacia', 'Daewoo', 'Daihatsu', 'Dodge', 'DS', 'Ferrari', 'Fiat', 'Ford', 'GMC', 'Honda', 'Hummer', 'Hyundai', 'Infiniti', 'Isuzu', 'Iveco', 'Jaguar', 'Jeep', 'Kia', 'Lamborghini', 'Lancia', 'Land Rover', 'Lexus', 'Lifan', 'Lincoln', 'Lotus', 'Maserati', 'Mazda', 'McLaren', 'Mercedes-Benz', 'MG', 'Mini', 'Mitsubishi', 'Nissan', 'Opel', 'Peugeot', 'Porsche', 'RAM', 'Renault', 'Rolls-Royce', 'Rover', 'Saab', 'SEAT', 'Skoda', 'Smart', 'SsangYong', 'Subaru', 'Suzuki', 'Tata', 'Tesla', 'Toyota', 'Volkswagen', 'Volvo']

function readSession(key: string) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const u = JSON.parse(raw)
    // Sesión sin token o vencida: se descarta.
    if (!u?.token || (u?.exp && u.exp * 1000 <= Date.now())) {
      localStorage.removeItem(key)
      return null
    }
    return u
  } catch {
    localStorage.removeItem(key)
    return null
  }
}

// Token vigente: primero el de admin, después el de usuario. Nunca viaja vacío.
function currentToken(): string | null {
  return readSession(ADMIN_SESSION_KEY)?.token || readSession(USER_SESSION_KEY)?.token || null
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function signOutEverywhere() {
  localStorage.removeItem(ADMIN_SESSION_KEY)
  localStorage.removeItem(USER_SESSION_KEY)
  location.reload()
}

async function api(path: string, opts?: RequestInit) {
  const token = currentToken()
  const r = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts?.headers || {}),
    },
  })
  return r.json()
}

// ================= APP =================
export default function App() {
  const [userSession, setUserSession] = useState<any>(() => readSession(USER_SESSION_KEY))
  const [adminUser, setAdminUser] = useState<any>(() => readSession(ADMIN_SESSION_KEY))
  const [showIntro, setShowIntro] = useState(true)
  const [prefillEmail, setPrefillEmail] = useState<string>('')
  const [authScreen, setAuthScreen] = useState<'none' | 'login' | 'signup'>('none')

  // Intro: portada estática 1s y se pasa al login
  useEffect(() => {
    const timer = setTimeout(() => {
      setShowIntro(false)
    }, 1000)
    return () => clearTimeout(timer)
  }, [])

  // Check for email prefill from landing page (URL param or localStorage)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const urlEmail = params.get('email')
    const storedEmail = localStorage.getItem('miservice_landing_email')
    // La ruta /app entra directo al acceso; la raíz muestra la landing.
    const onAppPath = window.location.pathname.replace(/\/+$/, '').startsWith('/app')
    if (onAppPath) setAuthScreen('login')
    if (params.get('signup')) setAuthScreen('signup')
    else if (params.get('login')) setAuthScreen('login')
    if (urlEmail) {
      setPrefillEmail(urlEmail)
      // Clean URL without reloading
      window.history.replaceState({}, '', window.location.pathname)
    } else if (storedEmail) {
      setPrefillEmail(storedEmail)
      localStorage.removeItem('miservice_landing_email')
    } else if (params.get('login') || params.get('signup')) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  function enterAdmin(email: string, token: string, exp: number) {
    const u = { email, admin: true, token, exp }
    localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(u))
    localStorage.removeItem(USER_SESSION_KEY)
    setAdminUser(u)
    setUserSession(null)
  }

  function enterUser(email: string, token: string, exp: number) {
    const u = { email, admin: false, token, exp }
    localStorage.setItem(USER_SESSION_KEY, JSON.stringify(u))
    localStorage.removeItem(ADMIN_SESSION_KEY)
    setUserSession(u)
    setAdminUser(null)
  }

  function logout() {
    localStorage.removeItem(ADMIN_SESSION_KEY)
    localStorage.removeItem(USER_SESSION_KEY)
    setAdminUser(null)
    setUserSession(null)
  }

  // Intro: portada estática 1 s, cubriendo 1080x1920 (sin zoom, sin animación)
  if (showIntro) {
    return (
      <div style={s.intro}>
        <div style={s.introInner}>
          <img src="/portada.jpg" alt="MiService" style={s.introPortada} />
        </div>
      </div>
    )
  }

  const user = adminUser || userSession

  // Show Landing page for unauthenticated users, Login form when they come from landing CTA
  return (
    <div style={s.app}>
      {!user && !prefillEmail && authScreen === 'none'
        ? <Landing />
        : !user
        ? <Login onAdminLogin={enterAdmin} onUserLogin={enterUser} prefillEmail={prefillEmail} initialRegister={authScreen === 'signup'} />
        : <Gate user={user} onLogout={logout} />}
    </div>
  )
}

// ================= MEMBRESÍA =================
function Gate({ user, onLogout }: { user: any; onLogout?: () => void }) {
  const [state, setState] = useState<'loading' | 'active' | 'trial' | 'pending' | 'expired' | 'none'>('loading')
  const [info, setInfo] = useState<any>(null)
  // El rol de dueño lo decide el backend; el cliente solo lo muestra.
  const isOwner = Boolean(info?.isAdmin)

  async function check() {
    setState('loading')
    try {
      const d = await api(`/api/membership/status?email=${encodeURIComponent(user.email)}`)
      setInfo(d)
      if (d.isAdmin || d.status === 'active') setState('active')
      else if (d.status === 'trial') setState('trial')
      else if (d.status === 'pending') setState('pending')
      else if (d.status === 'expired') setState('expired')
      else setState('none')
    } catch {
      setState(isOwner ? 'active' : 'none')
    }
  }

  useEffect(() => { check() }, [])

  if (state === 'loading') return <div style={s.center}><p style={{ color: '#94a3b8' }}>Verificando acceso…</p></div>
  if (state === 'active' || state === 'trial' || isOwner)
    return <Dashboard user={user} isAdmin={isOwner || info?.isAdmin} trialDays={isOwner ? null : state === 'trial' ? info?.daysLeft : null} wallet={info?.walletAlias} onLogout={onLogout} />
  if (state === 'pending') return <Pending user={user} onRefresh={check} />
  return <Paywall user={user} onRefresh={check} expired={state === 'expired'} wallet={info?.walletAlias} onLogout={onLogout} />
}

function Paywall({ user, onRefresh, expired, onBack, wallet, onLogout }: { user: any; onRefresh: () => void; expired?: boolean; onBack?: () => void; wallet?: string; onLogout?: () => void }) {
  const [selected, setSelected] = useState('anual')
  const [step, setStep] = useState<'plans' | 'pay'>('plans')
  const [ref, setRef] = useState('')
  const [sending, setSending] = useState(false)

  async function notifyPaid() {
    setSending(true)
    await api('/api/membership/request', {
      method: 'POST',
      body: JSON.stringify({ email: user.email, plan: selected, reference: ref }),
    })
    setSending(false)
    onRefresh()
  }

  return (
    <div style={s.payWall}>
      <div style={s.payCard}>
        <div style={s.pill}>{expired ? '⏰ Tu prueba terminó' : '🎁 7 días gratis'}</div>
        <h1 style={s.payTitle}>{expired ? 'Seguí usando MiService' : 'Probá MiService 7 días'}</h1>
        <p style={s.paySub}>
          {expired
            ? 'Tu período de prueba finalizó. Elegí un plan para continuar.'
            : 'Tu prueba ya está activa. Cuando termine, elegí un plan para seguir.'}
        </p>

        {step === 'plans' && (
          <>
            <div style={s.plansRow}>
              {PLANS.map(p => (
                <button key={p.id} onClick={() => setSelected(p.id)} style={{ ...s.planCard, ...(selected === p.id ? s.planActive : {}) }}>
                  {p.note && <div style={s.planNote}>{p.note}</div>}
                  <div style={s.planName}>{p.name}</div>
                  <div style={s.planPrice}>{p.price}</div>
                  <div style={s.planPer}>{p.per}</div>
                  {p.sub && <div style={s.planPer}>{p.sub}</div>}
                </button>
              ))}
            </div>
            <ul style={s.benefits}>
              <li>✓ Vehículos ilimitados</li>
              <li>✓ Alertas por km y vencimiento</li>
              <li>✓ Costos, links de compra y comprobantes</li>
              <li>✓ Estimación automática de kilometraje</li>
            </ul>
            <button style={s.cta} onClick={() => setStep('pay')}>Continuar →</button>
            <p style={s.tiny}>Pago manual · Activación al confirmarse</p>
          </>
        )}

        {step === 'pay' && (
          <>
            <div style={s.walletBox}>
              <div style={s.walletLabel}>Transferí a esta billetera virtual</div>
              <div style={s.walletAlias}>{wallet || 'onedigital.dolarapp'}</div>
              <div style={s.walletLabel}>Monto: <b>{PLANS.find(p => p.id === selected)?.price}</b></div>
            </div>
            <p style={s.paySub}>
              Después de transferir, enviá el comprobante a <b>iaconsultorpro@gmail.com</b> indicando tu email
              ({user.email}) y confirmá acá abajo. El pago se revisa y tu acceso se activa en menos de 24 hs.
            </p>
            <input style={s.input} placeholder="N° de operación / referencia (opcional)" value={ref} onChange={e => setRef(e.target.value)} />
            <button style={s.cta} disabled={sending} onClick={notifyPaid}>{sending ? 'Enviando…' : 'Ya transferí · Confirmar pago'}</button>
            <button style={s.ghost} onClick={() => setStep('plans')}>← Volver</button>
          </>
        )}

        {onBack && <button style={s.ghost} onClick={onBack}>← Volver a la app</button>}
        <button style={s.logout} onClick={() => (onLogout ? onLogout() : signOutEverywhere())}>Cerrar sesión ({user.email})</button>
        <LegalLinks />
      </div>
    </div>
  )
}

function Pending({ user, onRefresh }: { user: any; onRefresh: () => void }) {
  return (
    <div style={s.payWall}>
      <div style={{ ...s.payCard, textAlign: 'center' }}>
        <div style={{ fontSize: '56px', marginBottom: '12px' }}>⏳</div>
        <h1 style={s.payTitle}>Procesando tu pago</h1>
        <p style={s.paySub}>Recibimos tu aviso para <b>{user.email}</b>.<br />Estamos verificando la transferencia. Puede demorar hasta 24 hs.</p>
        <button style={s.cta} onClick={onRefresh}>Ya me aprobaron · Reintentar</button>
        <button style={s.logout} onClick={() => signOutEverywhere()}>Cerrar sesión</button>
        <LegalLinks />
      </div>
    </div>
  )
}

// Enlaces legales + baja (común a paywall, pendiente y dashboard)
function LegalLinks({ compact }: { compact?: boolean }) {
  return (
    <div style={compact ? s.legalLinksSm : s.legalLinks}>
      <a style={s.legalLink} href="/legal/terminos.html" target="_blank" rel="noopener">Términos</a>
      <span style={s.legalDot}>·</span>
      <a style={s.legalLink} href="/legal/privacidad.html" target="_blank" rel="noopener">Privacidad</a>
      <span style={s.legalDot}>·</span>
      <a style={s.legalLink} href="/legal/cookies.html" target="_blank" rel="noopener">Cookies</a>
      <span style={s.legalDot}>·</span>
      <a style={s.legalLink} href="/legal/deslinde.html" target="_blank" rel="noopener">Deslinde</a>
      <span style={s.legalDot}>·</span>
      <a style={{ ...s.legalLink, color: '#f87171' }} href="/legal/baja.html" target="_blank" rel="noopener">Dar de baja</a>
    </div>
  )
}

// ================= DASHBOARD =================
type View = 'garage' | 'add' | 'vehicle' | 'payments' | 'plans'

function Dashboard({ user, isAdmin, trialDays, wallet, onLogout }: { user: any; isAdmin?: boolean; trialDays?: number | null; wallet?: string; onLogout?: () => void }) {
  const [view, setView] = useState<View>('garage')
  const [vehicles, setVehicles] = useState<any[]>([])
  const [current, setCurrent] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  async function loadVehicles() {
    setLoading(true)
    try {
      const d = await api(`/api/vehicles?email=${encodeURIComponent(user.email)}`)
      setVehicles(d.vehicles || [])
    } catch { setVehicles([]) }
    setLoading(false)
  }

  useEffect(() => { loadVehicles() }, [])

  async function openVehicle(v: any) {
    setCurrent(v)
    setView('vehicle')
  }

  async function removeVehicle(id: string) {
    if (!confirm('¿Eliminar este vehículo y todo su historial?')) return
    await api(`/api/vehicles/${id}`, { method: 'DELETE' })
    loadVehicles()
    setView('garage')
  }

  return (
    <div style={s.shell}>
      <nav style={s.nav}>
        <button style={s.logo} onClick={() => setView('garage')}>
          <img src="/logo.png" alt="MiService" style={{ height: '32px', verticalAlign: 'middle' }} />
        </button>
        <div style={s.navRight}>
          {isAdmin && <button style={s.adminBtn} onClick={() => setView('payments')}>Pagos</button>}
          <span style={s.email}>{user.email.split('@')[0]}</span>
          <button style={s.logoutSm} onClick={() => (onLogout ? onLogout() : signOutEverywhere())}>Salir</button>
        </div>
      </nav>

      {typeof trialDays === 'number' && (
        <div style={s.trialBar}>
          🎁 Prueba gratuita: te quedan <b>{trialDays} {trialDays === 1 ? 'día' : 'días'}</b>
          <button style={s.trialBtn} onClick={() => setView('plans')}>Ver planes</button>
        </div>
      )}

      <main style={s.content}>
        {view === 'garage' && (
          <>
            <div style={s.row}>
              <h1 style={s.h1}>Mi Garaje</h1>
              <button style={s.ctaSm} onClick={() => setView('add')}>+ Vehículo</button>
            </div>

            {loading ? <p style={s.muted}>Cargando…</p> : vehicles.length === 0 ? (
              <div style={s.empty}>
                <div style={{ fontSize: '34px', marginBottom: '8px' }}>🚗</div>
                Todavía no cargaste ningún vehículo.
                <div><button style={s.ctaSm} onClick={() => setView('add')}>Agregar el primero</button></div>
              </div>
            ) : (
              <div style={s.grid}>
                {vehicles.map(v => (
                  <VehicleCard key={v.id} v={v} onOpen={() => openVehicle(v)} />
                ))}
              </div>
            )}
          </>
        )}

        {view === 'add' && (
          <AddVehicle email={user.email} onDone={() => { loadVehicles(); setView('garage') }} onBack={() => setView('garage')} />
        )}

        {view === 'vehicle' && current && (
          <VehiclePanel
            vehicle={current}
            onBack={() => { setView('garage'); loadVehicles() }}
            onDelete={() => removeVehicle(current.id)}
            onUpdate={(v: any) => setCurrent(v)}
          />
        )}

        {view === 'payments' && isAdmin && (
          <AdminPayments onBack={() => setView('garage')} />
        )}

        {view === 'plans' && (
          <Paywall user={user} onRefresh={() => setView('garage')} onBack={() => setView('garage')} wallet={wallet} />
        )}
      </main>

      <footer style={s.footer}>
        <div>MiService v1.0.0 · Uso personal · No sustituye el manual del fabricante</div>
        <LegalLinks compact />
      </footer>
    </div>
  )
}

function VehicleCard({ v, onOpen }: { v: any; onOpen: () => void }) {
  const km = Number(v.current_km || 0)
  const avg = Number(v.avg_daily_km || 0)
  const last = v.last_km_update ? new Date(v.last_km_update).getTime() : Date.now()
  const days = Math.max(0, Math.floor((Date.now() - last) / 86400000))
  const estimated = km + days * avg

  return (
    <div style={s.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
        <div style={s.type}>{v.category || 'Auto'}</div>
        <span style={{ ...s.plateBadge, fontSize: '11px', padding: '3px 7px' }}>{v.plate || 'SIN PATENTE'}</span>
      </div>
      <h3 style={s.cardTitle}>{v.brand} {v.model} {v.year ? `· ${v.year}` : ''}</h3>
      <div style={s.stats}>
        <span><b>KM:</b> {estimated.toLocaleString()}</span>
      </div>
      <button style={s.cardBtn} onClick={onOpen}>Abrir panel</button>
    </div>
  )
}

// ================= ALTA DE VEHÍCULO =================
function AddVehicle({ email, onDone, onBack }: { email: string; onDone: () => void; onBack: () => void }) {
  const [f, setF] = useState({ brand: '', model: '', year: '', category: 'Auto', plate: '', current_km: '', avg_daily_km: '' })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  function set(k: string, v: string) { setF({ ...f, [k]: v }) }

  async function save() {
    if (!f.brand || !f.model) return setErr('Marca y modelo son obligatorios')
    setSaving(true)
    const r = await api('/api/vehicles', {
      method: 'POST',
      body: JSON.stringify({
        email,
        brand: f.brand,
        model: f.model,
        year: f.year ? Number(f.year) : null,
        category: f.category,
        plate: f.plate,
        current_km: Number(f.current_km || 0),
        avg_daily_km: Number(f.avg_daily_km || 0),
      }),
    })
    setSaving(false)
    if (r.error) return setErr(r.error)
    onDone()
  }

  return (
    <div>
      <div style={s.row}>
        <button style={s.ghostSm} onClick={onBack}>← Volver</button>
        <h1 style={s.h1}>Nuevo vehículo</h1>
      </div>
      <div style={s.panel}>
        <div style={s.formGrid}>
          <Field label="Marca *">
            <input style={s.input} list="brands" value={f.brand} onChange={e => set('brand', e.target.value)} placeholder="Ej: Toyota" />
            <datalist id="brands">
              {BRANDS.map(b => <option key={b} value={b} />)}
            </datalist>
          </Field>
          <Field label="Modelo *"><input style={s.input} value={f.model} onChange={e => set('model', e.target.value)} placeholder="Ej: Hilux" /></Field>
          <Field label="Año"><input style={s.input} type="number" value={f.year} onChange={e => set('year', e.target.value)} placeholder="2022" /></Field>
          <Field label="Categoría">
            <select style={s.input} value={f.category} onChange={e => set('category', e.target.value)}>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Placa / Patente"><input style={s.input} value={f.plate} onChange={e => set('plate', e.target.value)} placeholder="ABC-123" /></Field>
          <Field label="KM actuales"><input style={s.input} type="number" value={f.current_km} onChange={e => set('current_km', e.target.value)} placeholder="45000" /></Field>
          <Field label="KM promedio / día"><input style={s.input} type="number" value={f.avg_daily_km} onChange={e => set('avg_daily_km', e.target.value)} placeholder="30" /></Field>
        </div>
        {err && <p style={{ color: '#f87171', fontSize: '12.5px' }}>{err}</p>}
        <button style={s.cta} disabled={saving} onClick={save}>{saving ? 'Guardando…' : 'Guardar vehículo'}</button>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: any }) {
  return (
    <div>
      <label style={s.label}>{label}</label>
      {children}
    </div>
  )
}

// ---------- COMPROBANTES ----------
function receiptSrc(u?: string) {
  if (!u) return ''
  return u.startsWith('http') || u.startsWith('data:') ? u : `${API}${u}`
}

async function uploadReceipt(file: File, vehicleId: string): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error('Imagen inválida'))
    im.src = dataUrl
  })

  const max = 1280
  const scale = Math.min(1, max / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  const compressed = canvas.toDataURL('image/jpeg', 0.72)

  const r = await api('/api/receipts', {
    method: 'POST',
    body: JSON.stringify({ vehicle_id: vehicleId, data_url: compressed }),
  })
  if (!r?.url) throw new Error(r?.error || 'No se pudo subir la foto')
  return r.url
}

function ReceiptInput({ vehicleId, value, onChange, label }: { vehicleId: string; value: string; onChange: (v: string) => void; label: string }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [view, setView] = useState(false)

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setBusy(true)
    setErr('')
    try {
      onChange(await uploadReceipt(f, vehicleId))
    } catch (ex: any) {
      setErr(ex?.message || 'Error al subir')
    }
    setBusy(false)
    e.target.value = ''
  }

  return (
    <div>
      {label ? <label style={s.label}>{label}</label> : null}
      {value ? (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <img src={receiptSrc(value)} style={s.thumb} onClick={() => setView(true)} alt="comprobante" />
          <button style={s.ghostSm} onClick={() => setView(true)}>Ver foto</button>
          <button style={s.noBtn} onClick={() => onChange('')}>Quitar</button>
        </div>
      ) : (
        <label style={{ ...s.photoBtn, opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Subiendo…' : '📷 Sacar foto / subir archivo'}
          <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={pick} disabled={busy} />
        </label>
      )}
      {err && <div style={{ color: '#f87171', fontSize: '11px', marginTop: '4px' }}>{err}</div>}
      {view && value && (
        <div style={s.modal} onClick={() => setView(false)}>
          <img src={receiptSrc(value)} style={s.modalImg} alt="comprobante" />
        </div>
      )}
    </div>
  )
}

function nextChangeInfo(installKm: number, interval: any, currentKm: number, avgDaily: number) {
  const gap = Number(interval)
  if (!gap || gap <= 0) return null
  const dueKm = installKm + gap
  const remaining = dueKm - currentKm
  const days = avgDaily > 0 ? Math.max(0, Math.round(remaining / avgDaily)) : null
  const date = days !== null ? new Date(Date.now() + days * 86400000) : null
  return { dueKm, remaining, date }
}

function estimateFromToday(interval: any, avgDaily: number) {
  const gap = Number(interval)
  if (!gap || gap <= 0 || avgDaily <= 0) return null
  return new Date(Date.now() + Math.round(gap / avgDaily) * 86400000)
}

function parseDay(v?: string | null) {
  if (!v) return null
  const s = String(v)
  const d = new Date(s.length <= 10 ? s + 'T12:00:00' : s)
  return isNaN(d.getTime()) ? null : d
}

function daysUntil(d: Date) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const day = new Date(d)
  day.setHours(0, 0, 0, 0)
  return Math.round((day.getTime() - today.getTime()) / 86400000)
}

function gcalStamp(d: Date) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

function calendarUrl(title: string, date?: Date | null) {
  const base = 'https://www.google.com/calendar/render?action=TEMPLATE'
  const text = encodeURIComponent(title)
  const details = encodeURIComponent('Recordatorio sugerido por MiService')
  if (!date) return `${base}&text=${text}&details=${details}`
  const end = new Date(date.getTime() + 86400000)
  return `${base}&text=${text}&details=${details}&dates=${gcalStamp(date)}/${gcalStamp(end)}`
}

// ================= ESQUEMA DEL VEHÍCULO =================
const SCHEMATIC_PARTS = [
  { id: 'cubiertas', abbr: 'CUB', label: 'Cubiertas', keywords: ['cubiert', 'neum', 'llanta', 'rueda'] },
  { id: 'liquido_frenos', abbr: 'LIF', label: 'Fluidos (líq. frenos)', keywords: ['líquido de freno', 'liquido de freno', 'dot 3', 'dot 4', 'dot4', 'fluidos'] },
  { id: 'frenos_tras', abbr: 'FRT', label: 'Frenos traseros', keywords: ['freno tras', 'pastilla tras', 'disco tras', 'campana', 'precap', 'cinta', 'cintas'] },
  { id: 'frenos_del', abbr: 'FRD', label: 'Frenos delanteros', keywords: ['freno del', 'pastilla del', 'disco del', 'fren', 'pastilla', 'disco de'] },
  { id: 'bujias', abbr: 'BJA', label: 'Bujías / encendido', keywords: ['bujía', 'bujia', 'bobina', 'cable de'] },
  { id: 'aceite', abbr: 'ACE', label: 'Aceite', keywords: ['aceite', 'oil', 'lubric'] },
  { id: 'filtro_cabina', abbr: 'FCA', label: 'Filtro de cabina', keywords: ['cabina', 'habitáculo', 'habitaculo', 'polen'] },
  { id: 'filtro', abbr: 'FIL', label: 'Filtros (aceite/aire/nafta)', keywords: ['filtro'] },
  { id: 'distribucion', abbr: 'DIS', label: 'Distribución', keywords: ['distribu', 'correa dentada', 'cadena de'] },
  { id: 'correa', abbr: 'CRD', label: 'Correas / poleas / tensor', keywords: ['correa', 'polea', 'tensor', 'v-belt', 'poly'] },
  { id: 'refrigeracion', abbr: 'RAD', label: 'Refrigeración / parrilla', keywords: ['refriger', 'radiador', 'anticongel', 'coolant', 'parrilla', 'agua'] },
  { id: 'mangueras', abbr: 'MAN', label: 'Mangueras', keywords: ['manguera', 'mangue', 'tubería', 'tuberia', 'caño'] },
  { id: 'apoyos', abbr: 'APO', label: 'Apoyos de motor', keywords: ['apoyo', 'soporte de motor', 'conector'] },
  { id: 'homocinetica', abbr: 'HOM', label: 'Axiales / homocinéticas', keywords: ['homocin', 'axial', 'custodia', 'semieje'] },
  { id: 'suspension', abbr: 'SUS', label: 'Amortiguadores / suspensión', keywords: ['suspens', 'amortig', 'espiral', 'resorte', 'montante'] },
  { id: 'tren', abbr: 'TRE', label: 'Tren delantero / bujes', keywords: ['tren', 'direcci', 'rótula', 'rotula', 'buj', 'extremo', 'rectificador'] },
  { id: 'embrague', abbr: 'EMB', label: 'Embrague / transmisión', keywords: ['embrague', 'clutch', 'placa'] },
  { id: 'escape', abbr: 'ESC', label: 'Escape', keywords: ['escape', 'silenciador', 'catalít', 'catalit', 'tubo'] },
  { id: 'combustible', abbr: 'COM', label: 'Combustible / inyección', keywords: ['bomba de nafta', 'bomba de combustible', 'inyect', 'combustible', 'nafta'] },
  { id: 'aire_acond', abbr: 'AAC', label: 'Aire acondicionado', keywords: ['aire acondicionado', 'a/c', 'climat', 'r134', 'r-134'] },
  { id: 'bateria', abbr: 'BAT', label: 'Batería', keywords: ['bater', 'bateria'] },
  { id: 'escobillas', abbr: 'LIM', label: 'Escobillas / vidrios', keywords: ['escobilla', 'limpiaparabr', 'wiper', 'vidrio'] },
]

type NodeStatus = 'red' | 'yellow' | 'green' | 'gray'

function statusColor(st: NodeStatus) {
  return st === 'red' ? '#ef4444' : st === 'yellow' ? '#f59e0b' : st === 'green' ? '#4ade80' : '#516891'
}

function statusOfPart(remaining: number, date: Date | null): NodeStatus {
  if (remaining <= 0) return 'red'
  if (remaining <= 1500 || (date && date.getTime() - Date.now() < 30 * 86400000)) return 'yellow'
  return 'green'
}

function matchSchematicId(p: any): string | null {
  const txt = `${p.part_type || ''} ${p.name || ''} ${p.brand || ''} ${p.model || ''} ${p.maintenance?.description || ''}`.toLowerCase()
  for (const def of SCHEMATIC_PARTS) {
    if (def.keywords.some(k => txt.includes(k))) return def.id
  }
  return null
}

// Ilustraciones vectoriales reales por categoría de autoparte
function PartIcon({ id }: { id: string }) {
  const silver = '#b9c4d4'
  const dark = '#151d2b'
  const steel = '#8fa3bf'
  const steelDark = '#5a6b85'

  const icons: Record<string, React.ReactElement> = {
    cubiertas: (
      <>
        <circle cx="17" cy="20" r="13" fill={dark} stroke="#42546e" strokeWidth="2.5" />
        <circle cx="17" cy="20" r="6" fill={steel} />
        <circle cx="17" cy="20" r="2.2" fill="#22314a" />
        <path d="M 6 12 L 11 9 M 4 20 H 10 M 6 28 L 11 31" stroke="#4a5c78" strokeWidth="1.6" />
        <circle cx="45" cy="20" r="13" fill={dark} stroke="#42546e" strokeWidth="2.5" />
        <circle cx="45" cy="20" r="6" fill={steel} />
        <circle cx="45" cy="20" r="2.2" fill="#22314a" />
        <path d="M 34 12 L 39 9 M 32 20 H 38 M 34 28 L 39 31" stroke="#4a5c78" strokeWidth="1.6" />
      </>
    ),
    frenos_del: (
      <>
        <circle cx="26" cy="20" r="13" fill={steel} stroke={steelDark} strokeWidth="1.5" />
        <circle cx="26" cy="20" r="9" fill={silver} opacity="0.35" />
        <circle cx="26" cy="20" r="4.5" fill="#33445c" />
        <circle cx="26" cy="13.5" r="1" fill="#22314a" />
        <circle cx="26" cy="26.5" r="1" fill="#22314a" />
        <circle cx="19.5" cy="20" r="1" fill="#22314a" />
        <circle cx="32.5" cy="20" r="1" fill="#22314a" />
        <path d="M 35 7 A 15 15 0 0 1 35 33" stroke="#e04545" strokeWidth="7" fill="none" strokeLinecap="round" />
      </>
    ),
    frenos_tras: (
      <>
        <circle cx="26" cy="20" r="13" fill="#131c2a" stroke="#4a5c78" strokeWidth="2" />
        <path d="M 20 10 A 12 12 0 0 1 32 10" stroke="#b0763f" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M 20 30 A 12 12 0 0 0 32 30" stroke="#b0763f" strokeWidth="5" fill="none" strokeLinecap="round" />
        <circle cx="26" cy="20" r="3" fill={steel} />
      </>
    ),
    bujias: (
      <>
        <rect x="16" y="5" width="7" height="11" rx="2" fill="#d8d3c8" stroke="#a89e8a" strokeWidth="1" />
        <rect x="14" y="16" width="11" height="4" fill={steel} />
        <rect x="17" y="20" width="5" height="9" fill={silver} />
        <path d="M 19.5 29 v 3" stroke="#e0a030" strokeWidth="1.6" />
        <rect x="38" y="5" width="7" height="11" rx="2" fill="#d8d3c8" stroke="#a89e8a" strokeWidth="1" />
        <rect x="36" y="16" width="11" height="4" fill={steel} />
        <rect x="39" y="20" width="5" height="9" fill={silver} />
        <path d="M 41.5 29 v 3" stroke="#e0a030" strokeWidth="1.6" />
      </>
    ),
    aceite: (
      <>
        <rect x="12" y="12" width="17" height="20" rx="4" fill="#2e5bd7" />
        <rect x="16" y="7" width="6" height="5" rx="1" fill={steel} />
        <path d="M 29 15 h 3 a 3 3 0 0 1 3 3 v 6 a 3 3 0 0 1 -3 3 h -3" stroke="#2e5bd7" strokeWidth="3" fill="none" />
        <path d="M 48 14 q 5 7 0 11 q -5 -4 0 -11" fill="#e8a020" />
        <rect x="14" y="19" width="13" height="7" rx="1.5" fill="#dce9fb" opacity="0.85" />
      </>
    ),
    liquido_frenos: (
      <>
        <rect x="20" y="12" width="14" height="20" rx="3" fill="#d8e2f0" stroke={steelDark} strokeWidth="1.2" />
        <rect x="24" y="6" width="6" height="6" rx="1" fill="#d94444" />
        <rect x="22" y="19" width="10" height="8" rx="1" fill="#e04545" opacity="0.75" />
      </>
    ),
    filtro: (
      <>
        <rect x="17" y="10" width="17" height="22" rx="5" fill="#2e5bd7" stroke="#1f3fa0" strokeWidth="1.4" />
        <rect x="19" y="6" width="13" height="6" rx="2" fill={steel} />
        <path d="M 21 13 V 29 M 25 13 V 29 M 29 13 V 29" stroke="#1f3fa0" strokeWidth="1" />
      </>
    ),
    filtro_cabina: (
      <>
        <rect x="11" y="11" width="42" height="19" rx="2" fill="#d8cfa8" stroke="#a89b6e" strokeWidth="1.4" />
        <path d="M 16 11 V 30 M 20 11 V 30 M 24 11 V 30 M 28 11 V 30 M 32 11 V 30 M 36 11 V 30 M 40 11 V 30 M 44 11 V 30 M 48 11 V 30" stroke="#a89b6e" strokeWidth="1.4" />
      </>
    ),
    distribucion: (
      <>
        <rect x="13" y="9" width="38" height="23" rx="11.5" fill="none" stroke="#10161f" strokeWidth="6.5" />
        <circle cx="20" cy="20.5" r="4" fill={steel} />
        <circle cx="44" cy="20.5" r="4" fill={steel} />
        <circle cx="32" cy="12" r="2.8" fill={steel} />
        <circle cx="32" cy="29" r="2.8" fill={steel} />
      </>
    ),
    correa: (
      <>
        <path d="M 22 12 L 46 8 M 22 32 L 46 21" stroke="#10161f" strokeWidth="3.5" fill="none" />
        <circle cx="22" cy="22" r="10" fill={steel} stroke={steelDark} strokeWidth="1.4" />
        <circle cx="22" cy="22" r="3.5" fill="#33445c" />
        <circle cx="46" cy="14.5" r="7" fill={steel} stroke={steelDark} strokeWidth="1.4" />
        <circle cx="46" cy="14.5" r="2.4" fill="#33445c" />
      </>
    ),
    refrigeracion: (
      <>
        <rect x="13" y="9" width="38" height="24" rx="2" fill="#22314a" stroke={steelDark} strokeWidth="1.4" />
        <path d="M 13 14 H 51 M 13 19 H 51 M 13 24 H 51 M 13 29 H 51" stroke={steelDark} strokeWidth="1.2" />
        <rect x="28" y="4" width="8" height="6" rx="1" fill={steel} />
      </>
    ),
    mangueras: (
      <>
        <path d="M 12 31 C 20 6, 44 5, 52 24" stroke="#1c2736" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path d="M 12 31 C 20 6, 44 5, 52 24" stroke="#3a4f73" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="8" y="27" width="6" height="8" rx="1.5" fill={steel} />
        <rect x="49" y="21" width="6" height="7" rx="1.5" fill={steel} />
      </>
    ),
    apoyos: (
      <>
        <rect x="11" y="9" width="30" height="5" rx="2" fill={steel} />
        <rect x="16" y="14" width="21" height="15" rx="3" fill="#2b3a52" stroke="#42546e" strokeWidth="1.2" />
        <rect x="38" y="14" width="5" height="12" fill={steel} />
        <circle cx="46" cy="24" r="3.5" fill={silver} stroke={steelDark} strokeWidth="1" />
      </>
    ),
    homocinetica: (
      <>
        <circle cx="23" cy="20" r="11" fill="#33445c" stroke={steel} strokeWidth="1.6" />
        <circle cx="23" cy="20" r="6" fill="none" stroke={silver} strokeWidth="1" />
        <circle cx="23" cy="14.5" r="1.4" fill={silver} />
        <circle cx="23" cy="25.5" r="1.4" fill={silver} />
        <circle cx="17.5" cy="20" r="1.4" fill={silver} />
        <circle cx="28.5" cy="20" r="1.4" fill={silver} />
        <rect x="34" y="17" width="19" height="6" rx="2" fill={steel} />
        <path d="M 39 17 V 23 M 44 17 V 23 M 49 17 V 23" stroke="#33445c" strokeWidth="1" />
      </>
    ),
    suspension: (
      <>
        <rect x="27" y="7" width="6" height="27" rx="2" fill={steel} />
        <path d="M 19 9 H 41 L 19 13 H 41 L 19 17 H 41 L 19 21 H 41 L 19 25 H 41 L 19 29 H 41 L 19 33" stroke="#d9b45c" strokeWidth="2.2" fill="none" />
      </>
    ),
    tren: (
      <>
        <rect x="9" y="17.5" width="30" height="5" rx="2" fill={steel} />
        <rect x="38" y="18.5" width="9" height="3" fill={steelDark} />
        <circle cx="51" cy="20" r="5.5" fill="#33445c" stroke={silver} strokeWidth="1.6" />
        <circle cx="51" cy="20" r="2" fill={silver} />
      </>
    ),
    embrague: (
      <>
        <circle cx="26" cy="20" r="13" fill="#4a3a2a" stroke="#a88a5a" strokeWidth="1.6" />
        <circle cx="26" cy="20" r="8" fill="none" stroke="#131c2a" strokeWidth="1.2" strokeDasharray="4 3" />
        <circle cx="26" cy="20" r="4.5" fill={steel} />
        <circle cx="26" cy="20" r="1.8" fill="#22314a" />
      </>
    ),
    escape: (
      <>
        <rect x="15" y="13" width="26" height="14" rx="7" fill="#9fb0c6" stroke="#6b7c94" strokeWidth="1.2" />
        <path d="M 41 20 H 55" stroke="#9fb0c6" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M 8 20 H 15" stroke="#9fb0c6" strokeWidth="4" strokeLinecap="round" />
        <path d="M 20 17 H 34" stroke="#dce9fb" strokeWidth="1.4" opacity="0.6" />
      </>
    ),
    combustible: (
      <>
        <rect x="24" y="7" width="12" height="13" rx="2" fill="#33445c" stroke={steelDark} strokeWidth="1.2" />
        <rect x="27" y="2" width="6" height="5" rx="1" fill="#e0a030" />
        <rect x="28" y="20" width="4" height="9" fill={steel} />
        <path d="M 26 29 L 30 35 L 34 29 Z" fill={silver} />
      </>
    ),
    aire_acond: (
      <>
        <circle cx="21" cy="20" r="10" fill="#22314a" stroke={steel} strokeWidth="1.6" />
        <circle cx="21" cy="20" r="3" fill={steel} />
        <path d="M 42 20 H 54 M 44 14 L 52 26 M 52 14 L 44 26 M 48 11 V 29" stroke="#6ec6ff" strokeWidth="2.2" strokeLinecap="round" />
      </>
    ),
    bateria: (
      <>
        <rect x="12" y="10" width="36" height="22" rx="3" fill="#1c2736" stroke={steelDark} strokeWidth="1.4" />
        <rect x="16" y="6" width="5" height="5" rx="1" fill="#d9b45c" />
        <rect x="39" y="6" width="5" height="5" rx="1" fill={silver} />
        <rect x="18" y="16" width="24" height="9" rx="1.5" fill="#2e5bd7" />
        <path d="M 21 20.5 h 4 M 23 18.5 v 4 M 37 20.5 h 4" stroke="#dce9fb" strokeWidth="1.6" />
      </>
    ),
    escobillas: (
      <>
        <path d="M 7 31 L 50 9" stroke="#10161f" strokeWidth="5" strokeLinecap="round" />
        <path d="M 9 29 L 48 10" stroke={steel} strokeWidth="1.4" />
        <path d="M 36 15 L 55 5" stroke={silver} strokeWidth="3" strokeLinecap="round" />
        <circle cx="55" cy="5" r="2.5" fill={steel} />
      </>
    ),
  }

  return (
    <svg viewBox="0 0 64 40" width="46" height="32" style={{ flexShrink: 0 }}>
      {icons[id] || <text x="32" y="26" textAnchor="middle" fontSize="18">🔧</text>}
    </svg>
  )
}

function PartsOverview({ parts, currentKm, avgDaily }: { parts: any[]; currentKm: number; avgDaily: number }) {
  type CardInfo = { id: string; label: string; status: NodeStatus; tip: string; item: string }
  const cards: CardInfo[] = []

  for (const def of SCHEMATIC_PARTS) {
    const matched = parts.filter(p => matchSchematicId(p) === def.id)
    if (matched.length === 0) continue
    const rank: Record<NodeStatus, number> = { red: 3, yellow: 2, green: 1, gray: 0 }
    let worst: NodeStatus = 'gray'
    let tip = ''
    let item = ''
    let bestRemain = Infinity
    for (const p of matched) {
      const pName = [p.brand, p.model].filter(Boolean).join(' ') || p.name || def.label
      if (!p.replacement_km_interval) {
        if (rank[worst] < rank.gray + 1) {
          if (!tip || worst === 'green') { worst = 'gray'; tip = 'Registrado · sin intervalo'; item = pName }
        }
        continue
      }
      const info = nextChangeInfo(Number(p.maintenance?.km_at_service || 0), p.replacement_km_interval, currentKm, avgDaily)
      if (!info) continue
      const st = statusOfPart(info.remaining, info.date)
      if (info.remaining < bestRemain) {
        bestRemain = info.remaining
        tip = info.remaining > 0
          ? `Faltan ${info.remaining.toLocaleString()} km${info.date ? ` · est. ${info.date.toLocaleDateString('es-AR')}` : ''}`
          : '¡Vencido! Cambiar ya'
        item = pName
      }
      if (rank[st] > rank[worst]) worst = st
    }
    if (!tip) tip = 'Registrado'
    cards.push({ id: def.id, label: def.label, status: worst, tip, item })
  }

  const rankSort: Record<NodeStatus, number> = { red: 0, yellow: 1, gray: 2, green: 3 }
  cards.sort((a, b) => rankSort[a.status] - rankSort[b.status])

  const urgent = cards.filter(c => c.status === 'red').length
  const soon = cards.filter(c => c.status === 'yellow').length

  if (cards.length === 0) {
    return (
      <div style={{ background: '#0b1526', border: '1px solid #1e2d47', borderRadius: '16px', padding: '14px', marginTop: '10px' }}>
        <div style={{ ...s.mutedSm, textAlign: 'center' }}>
          🔧 Registrá services con repuestos y van a aparecer acá como fichas, ordenadas por urgencia.
        </div>
      </div>
    )
  }

  const bgFor = (st: NodeStatus) =>
    st === 'red' ? 'rgba(239,68,68,.10)' : st === 'yellow' ? 'rgba(245,158,11,.08)' : st === 'green' ? 'rgba(74,222,128,.06)' : 'rgba(81,104,145,.08)'

  return (
    <div style={{ marginTop: '10px' }}>
      <style>{`
        @keyframes pulseCardRed {
          0%, 100% { box-shadow: 0 0 6px rgba(239,68,68,.2); }
          50% { box-shadow: 0 0 18px rgba(239,68,68,.55); }
        }
        @keyframes pulseCardYellow {
          0%, 100% { box-shadow: 0 0 4px rgba(245,158,11,.15); }
          50% { box-shadow: 0 0 12px rgba(245,158,11,.4); }
        }
      `}</style>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' }}>
        {cards.map(c => {
          const color = statusColor(c.status)
          return (
            <div
              key={c.id}
              title={`${c.label} — ${c.item}: ${c.tip}`}
              style={{
                background: bgFor(c.status),
                border: `1.5px solid ${color}`,
                borderRadius: '14px',
                padding: '10px 12px',
                animation: c.status === 'red' ? 'pulseCardRed 1.8s ease-in-out infinite' : c.status === 'yellow' ? 'pulseCardYellow 2.4s ease-in-out infinite' : undefined,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                <PartIcon id={c.id} />
                <div style={{ fontWeight: 800, fontSize: '12px', color: '#e8eefc', lineHeight: 1.25 }}>{c.label}</div>
              </div>
              <div style={{ marginTop: '7px', fontSize: '11.5px', fontWeight: 800, color }}>{c.tip}</div>
              <div style={{ marginTop: '2px', fontSize: '10.5px', color: '#8ba3c7', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.item}</div>
            </div>
          )
        })}
      </div>

      <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '12px', fontSize: '11px', color: '#8ba3c7' }}>
        <span><span style={{ color: '#ef4444', fontWeight: 800 }}>●</span> Vencido ({urgent})</span>
        <span><span style={{ color: '#f59e0b', fontWeight: 800 }}>●</span> Próximo a cambiar ({soon})</span>
        <span><span style={{ color: '#4ade80', fontWeight: 800 }}>●</span> En buen estado</span>
        <span><span style={{ color: '#516891', fontWeight: 800 }}>●</span> Sin intervalo</span>
      </div>
    </div>
  )
}

// ================= PANEL DEL VEHÍCULO =================
type Tab = 'resumen' | 'service' | 'historial' | 'alertas' | 'plantilla'

function VehiclePanel({ vehicle, onBack, onDelete, onUpdate }: { vehicle: any; onBack: () => void; onDelete: () => void; onUpdate: (v: any) => void }) {
  const [tab, setTab] = useState<Tab>('resumen')
  const [mains, setMains] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)

  const [km, setKm] = useState(String(vehicle.current_km || 0))
  const [avg, setAvg] = useState(String(vehicle.avg_daily_km || 0))
  const [kmAdd, setKmAdd] = useState('')
  const [saved, setSaved] = useState('')
  const [template, setTemplate] = useState<any>(null)
  const [photo, setPhoto] = useState('')
  const [editVehicle, setEditVehicle] = useState(false)
  const [vf, setVf] = useState({
    brand: vehicle.brand || '',
    model: vehicle.model || '',
    year: vehicle.year ? String(vehicle.year) : '',
    category: vehicle.category || 'Auto',
    plate: vehicle.plate || '',
  })

  async function load() {
    setLoading(true)
    const d = await api(`/api/vehicles/${vehicle.id}/maintenances`)
    setMains(d.maintenances || [])
    try {
      const t = await api(`/api/templates?marca=${encodeURIComponent(vehicle.brand || '')}&modelo=${encodeURIComponent(vehicle.model || '')}`)
      setTemplate(t.template || null)
    } catch { setTemplate(null) }
    setLoading(false)
  }

  useEffect(() => { load() }, [vehicle.id])

  const currentKm = Number(vehicle.current_km || 0)
  const allParts = mains.flatMap((m: any) => (m.parts || []).map((p: any) => ({ ...p, maintenance: m })))

  const alerts = allParts
    .filter((p: any) => p.replacement_km_interval)
    .map((p: any) => {
      const info = nextChangeInfo(Number(p.maintenance.km_at_service || 0), p.replacement_km_interval, currentKm, Number(avg) || 0)
      const due = Number(p.maintenance.km_at_service || 0) + Number(p.replacement_km_interval)
      return { name: p.name || [p.brand, p.model].filter(Boolean).join(' '), dueKm: due, remaining: due - currentKm, date: info?.date ?? null }
    })
    .sort((a: any, b: any) => a.remaining - b.remaining)

  const dateAlerts = allParts
    .filter((p: any) => p.expiration_date)
    .map((p: any) => {
      const date = parseDay(p.expiration_date)
      if (!date) return null
      return { name: p.name || [p.brand, p.model].filter(Boolean).join(' '), date, days: daysUntil(date) }
    })
    .filter(Boolean)
    .sort((a: any, b: any) => a.days - b.days) as { name: string; date: Date; days: number }[]

  const dueDateAlerts = dateAlerts.filter(a => a.days <= 30)
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  )

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    if (dueDateAlerts.length === 0) return
    const stamp = new Date().toISOString().slice(0, 10)
    const key = `miservice-notified-${vehicle.id}-${stamp}`
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
    for (const a of dueDateAlerts) {
      try {
        new Notification(a.days < 0 ? `Repuesto vencido: ${a.name}` : `Repuesto por vencer: ${a.name}`, {
          body: a.days < 0
            ? `Venció hace ${Math.abs(a.days)} día(s) (${a.date.toLocaleDateString('es-AR')})`
            : `Vence en ${a.days} día(s) (${a.date.toLocaleDateString('es-AR')})`,
          tag: `miservice-${a.name}`,
        })
      } catch { /* el navegador puede bloquear la notificación */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id, dueDateAlerts.map(a => a.name + a.days).join('|')])

  async function enableNotifications() {
    if (typeof Notification === 'undefined') return
    const res = await Notification.requestPermission()
    setNotifPerm(res)
    if (res === 'granted') localStorage.removeItem(`miservice-notified-${vehicle.id}-${new Date().toISOString().slice(0, 10)}`)
  }

  // ---------- Push real (funciona con la app cerrada) ----------
  const pushSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window
  const [pushState, setPushState] = useState<'idle' | 'off' | 'on' | 'unsupported' | 'denied' | 'error'>('idle')
  const [pushMsg, setPushMsg] = useState('')

  useEffect(() => {
    if (!pushSupported) { setPushState('unsupported'); return }
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      setPushState('denied')
      return
    }
    let alive = true
    navigator.serviceWorker.register('/sw.js')
      .then(reg => reg.pushManager.getSubscription())
      .then(async sub => {
        if (!alive) return
        if (!sub) { setPushState('off'); return }
        setPushState('on')
        // Dispositivo compartido: la suscripción se reasigna al usuario de esta sesión.
        try {
          const json: any = sub.toJSON()
          await api('/api/push/subscribe', {
            method: 'POST',
            body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys }),
          })
        } catch { /* si falla, se corrige al reactivar */ }
      })
      .catch(() => { if (alive) setPushState('error') })
    return () => { alive = false }
  }, [pushSupported])

  async function enablePush() {
    try {
      setPushMsg('')
      const perm = await Notification.requestPermission()
      setNotifPerm(perm)
      if (perm !== 'granted') {
        setPushState(perm === 'denied' ? 'denied' : 'off')
        setPushMsg('El navegador no dio permiso para mostrar notificaciones.')
        return
      }

      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready

      const key = await api('/api/push/key')
      if (!key?.publicKey) {
        setPushState('error')
        setPushMsg('El servidor todavía no tiene las notificaciones configuradas.')
        return
      }

      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key.publicKey),
        })
      }
      const json: any = sub.toJSON()
      const saved = await api('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys }),
      })
      if (!saved?.ok) {
        setPushState('error')
        setPushMsg(saved?.error || 'No se pudo guardar la suscripción.')
        return
      }

      setPushState('on')
      setPushMsg('Avisos activados. Enviamos una prueba a este dispositivo…')
      const test = await api('/api/push/test', { method: 'POST' })
      setPushMsg(test?.ok
        ? `Listo: avisos activados en ${test.sent} de ${test.devices} dispositivo(s).`
        : (test?.error || 'No se pudo enviar la prueba.'))
    } catch (e: any) {
      setPushState('error')
      setPushMsg(`No se pudo activar: ${e?.message || 'error del navegador'}`)
    }
  }

  async function disablePush() {
    try {
      setPushMsg('')
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await api('/api/push/unsubscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint: sub.endpoint }),
        })
        await sub.unsubscribe()
      }
      setPushState('off')
      setPushMsg('Avisos desactivados en este dispositivo.')
    } catch {
      setPushState('off')
    }
  }

  const templateGroups: Record<string, any[]> = {}
  if (template?.items) {
    for (const it of template.items) {
      templateGroups[it.sistema] = templateGroups[it.sistema] || []
      templateGroups[it.sistema].push(it)
    }
  }

  function findRegistered(item: string) {
    const stop = ['de', 'del', 'la', 'el', 'los', 'las', 'y', 'para', 'con']
    const words = item.toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(w => w.length > 3 && !stop.includes(w))
    return allParts.find((p: any) => {
      const n = (p.name || '').toLowerCase()
      return words.some(w => n.includes(w))
    })
  }

  async function saveKm() {
    const newKm = Number(km)
    const add = Number(kmAdd || 0)
    const total = newKm + add
    await api(`/api/vehicles/${vehicle.id}/km`, {
      method: 'POST',
      body: JSON.stringify({ km_added: add, current_km: total, avg_daily_km: Number(avg) }),
    })
    setKm(String(total))
    setKmAdd('')
    onUpdate({ ...vehicle, current_km: total, avg_daily_km: Number(avg), last_km_update: new Date().toISOString() })
    setSaved('Guardado ✓')
    setTimeout(() => setSaved(''), 2500)
  }

  async function saveVehicle() {
    if (!vf.brand || !vf.model) return
    await api(`/api/vehicles/${vehicle.id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...vf, year: vf.year ? Number(vf.year) : null }),
    })
    onUpdate({ ...vehicle, ...vf, year: vf.year ? Number(vf.year) : null })
    setEditVehicle(false)
  }

  async function deletePart(partId: string) {
    if (!confirm('¿Eliminar este ítem del service?')) return
    await api(`/api/parts/${partId}`, { method: 'DELETE' })
    load()
  }

  async function deleteMaintenance(id: string) {
    if (!confirm('¿Eliminar este service completo con TODOS sus ítems?')) return
    await api(`/api/maintenances/${id}`, { method: 'DELETE' })
    load()
  }

  return (
    <div>
      <div style={s.row}>
        <button style={s.ghostSm} onClick={onBack}>← Garaje</button>
        <h1 style={s.h1}>{vehicle.brand} {vehicle.model}</h1>
        <button style={s.noBtn} onClick={onDelete}>Eliminar</button>
      </div>

      <div style={s.tabs}>
        {(['resumen', 'service', 'historial', 'alertas', 'plantilla'] as Tab[]).map(t => (
          <button key={t} style={{ ...s.tab, ...(tab === t ? s.tabActive : {}) }} onClick={() => setTab(t)}>
            {t === 'resumen' ? 'Resumen' : t === 'service' ? 'Service' : t === 'historial' ? 'Historial' : t === 'alertas' ? 'Alertas' : 'Plantilla'}
          </button>
        ))}
      </div>

      <div style={s.kmBar}>
        <div style={s.kmBarLeft}>
          <span style={s.plateBadge}>{vehicle.plate || 'SIN PATENTE'}</span>
          <span style={s.kmBarName}>{vehicle.brand} {vehicle.model} {vehicle.year ? `· ${vehicle.year}` : ''}</span>
        </div>
        <div style={s.kmBarRight}>
          <div style={s.kmBarBlock}>
            <div style={s.kmBarLabel}>KM actual</div>
            <div style={s.kmBarValue}>{currentKm.toLocaleString()}</div>
          </div>
          <div style={s.kmBarBlock}>
            <div style={s.kmBarLabel}>Prom./día</div>
            <div style={s.kmBarValueSm}>{avg || 0}</div>
          </div>
        </div>
      </div>

      {tab === 'resumen' && (
        <div style={s.panel}>
          <div style={s.hero}>
            <div>
              <div style={s.kpiLabel}>Dominio / patente</div>
              <div style={s.heroPlate}>{vehicle.plate || 'SIN PATENTE'}</div>
              <div style={s.mutedSm}>
                {vehicle.brand} {vehicle.model} {vehicle.year ? `· ${vehicle.year}` : ''} · {vehicle.category || 'Auto'}
              </div>
            </div>
            <button style={s.ghostSm} onClick={() => setEditVehicle(!editVehicle)}>
              {editVehicle ? 'Cancelar' : '✏️ Editar datos'}
            </button>
          </div>

          {editVehicle && (
            <div style={s.subPanel}>
              <div style={s.sectionLabel}>Datos del vehículo</div>
              <div style={s.formGrid}>
                <Field label="Marca"><input style={s.input} value={vf.brand} onChange={e => setVf({ ...vf, brand: e.target.value })} /></Field>
                <Field label="Modelo"><input style={s.input} value={vf.model} onChange={e => setVf({ ...vf, model: e.target.value })} /></Field>
                <Field label="Año"><input style={s.input} type="number" value={vf.year} onChange={e => setVf({ ...vf, year: e.target.value })} /></Field>
                <Field label="Categoría">
                  <select style={s.input} value={vf.category} onChange={e => setVf({ ...vf, category: e.target.value })}>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Dominio / patente"><input style={s.input} value={vf.plate} onChange={e => setVf({ ...vf, plate: e.target.value })} placeholder="ABC123 o AB123CD" /></Field>
              </div>
              <button style={s.ctaSm} onClick={saveVehicle}>Guardar datos</button>
            </div>
          )}

          <div style={s.kpiRow}>
            <div style={{ ...s.kpi, ...s.kpiHighlight }}>
              <div style={s.kpiLabel}>KM actuales</div>
              <div style={s.kpiValueBig}>{currentKm.toLocaleString()}</div>
            </div>
            <div style={s.kpi}><div style={s.kpiLabel}>KM promedio/día</div><div style={s.kpiValue}>{avg || 0}</div></div>
            <div style={s.kpi}><div style={s.kpiLabel}>Mantenimientos</div><div style={s.kpiValue}>{mains.length}</div></div>
          </div>

          <PartsOverview
            parts={allParts}
            currentKm={currentKm}
            avgDaily={Number(avg) || 0}
          />

          <h2 style={s.h2}>📍 Actualizar kilometraje</h2>
          <div style={s.formGrid}>
            <Field label="KM actuales (odómetro)"><input style={s.input} type="number" value={km} onChange={e => setKm(e.target.value)} /></Field>
            <Field label="KM promedio / día"><input style={s.input} type="number" value={avg} onChange={e => setAvg(e.target.value)} /></Field>
            <Field label="Sumar KM (viaje)"><input style={s.input} type="number" value={kmAdd} onChange={e => setKmAdd(e.target.value)} placeholder="Ej: 500" /></Field>
          </div>
          <button style={s.cta} onClick={saveKm}>Guardar kilometraje</button>
          {saved && <p style={{ color: '#4ade80', fontSize: '12.5px' }}>{saved}</p>}
        </div>
      )}

      {tab === 'service' && (
        <div style={s.panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h2 style={{ ...s.h2, margin: 0, border: 'none' }}>Historial de services</h2>
            <button style={s.ctaSm} onClick={() => setShowForm(!showForm)}>{showForm ? 'Cancelar' : '+ Registrar'}</button>
          </div>

          {showForm && (
            <MaintenanceForm
              vehicleId={vehicle.id}
              currentKm={currentKm}
              avgDaily={Number(avg) || 0}
              onSaved={() => { setShowForm(false); load() }}
            />
          )}

          {loading ? <p style={s.muted}>Cargando…</p> : mains.length === 0 ? (
            <div style={s.empty}>Sin services registrados.</div>
          ) : (
            <div style={{ display: 'grid', gap: '14px', marginTop: '6px' }}>
              {mains.map((m: any) => (
                <div key={m.id} style={s.maintCard}>
                  <div style={s.maintHead}>
                    <div>
                      <div style={s.maintDate}>{new Date(m.date).toLocaleDateString('es-AR')}</div>
                      <div style={s.maintDesc}>{m.description || 'Service'}</div>
                      <div style={s.mutedSm}>Registrado a los {Number(m.km_at_service).toLocaleString()} km</div>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                      {m.receipt_url && (
                        <img src={receiptSrc(m.receipt_url)} style={s.thumb} alt="comprobante" onClick={() => setPhoto(receiptSrc(m.receipt_url))} />
                      )}
                      <div style={s.totalBadge}>${Number(m.total_cost || 0).toLocaleString()}</div>
                      <button style={s.noBtn} onClick={() => deleteMaintenance(m.id)}>🗑 Eliminar service</button>
                    </div>
                  </div>

                  {(m.parts || []).length > 0 && (
                    <div style={{ display: 'grid', gap: '8px' }}>
                      {(m.parts || []).map((p: any) => {
                        const info = nextChangeInfo(Number(m.km_at_service || 0), p.replacement_km_interval, currentKm, Number(avg) || 0)
                        const title = [p.brand, p.model].filter(Boolean).join(' ') || p.name || 'Ítem'
                        return (
                          <div key={p.id} style={s.partCard}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                              <div style={s.partTitle}>{title}</div>
                              <button style={s.noBtnSm} title="Eliminar este ítem" onClick={() => deletePart(p.id)}>🗑</button>
                            </div>
                            <div style={s.partMeta}>
                              {p.part_type && <>Tipo: {p.part_type} · </>}
                              Costo: ${Number(p.cost || 0).toLocaleString()}
                              {p.replacement_km_interval ? <> · Cambio cada {Number(p.replacement_km_interval).toLocaleString()} km</> : null}
                              {p.expiration_date ? <> · Vence {parseDay(p.expiration_date)?.toLocaleDateString('es-AR') || p.expiration_date}</> : null}
                            </div>
                            {info && (
                              <div style={s.partDue}>
                                Próximo cambio estimado:{' '}
                                <b>{info.date ? info.date.toLocaleDateString('es-AR') : '—'}</b>
                                {' · '}
                                {info.remaining > 0 ? `faltan ${info.remaining.toLocaleString()} km` : 'vencido'}
                              </div>
                            )}
                            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                              {p.purchase_link && <a href={p.purchase_link} target="_blank" rel="noreferrer" style={s.partLink}>🔗 Link de compra</a>}
                              {p.purchase_store && <span style={s.partStore}>🏢 {p.purchase_store}</span>}
                              {p.purchase_receipt_url && (
                                <button style={s.noBtnSm} onClick={() => setPhoto(receiptSrc(p.purchase_receipt_url))}>📄 Ver comprobante de compra</button>
                              )}
                            </div>
                            {p.observations && <div style={{ ...s.mutedSm, marginTop: '4px' }}>📝 {p.observations}</div>}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'historial' && (
        <div style={s.panel}>
          <h2 style={{ ...s.h2, marginTop: 0 }}>Historial de repuestos e ítems</h2>
          {allParts.length === 0 ? (
            <div style={s.empty}>Todavía no cargaste repuestos.</div>
          ) : (
            <div style={s.tableWrap}>
              <table style={s.table}>
                <thead>
                  <tr>
                    <th style={s.th}>Repuesto / Item</th>
                    <th style={s.th}>Service (Tipo)</th>
                    <th style={s.th}>Costo</th>
                    <th style={s.th}>Cambio cada</th>
                    <th style={s.th}>Vence</th>
                    <th style={s.th}>Próximo (est.)</th>
                    <th style={s.th}>Tienda / Link</th>
                    <th style={s.th}>Comprobante</th>
                    <th style={s.th}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {allParts.map((p: any) => {
                    const info = nextChangeInfo(Number(p.maintenance?.km_at_service || 0), p.replacement_km_interval, currentKm, Number(avg) || 0)
                    return (
                      <tr key={p.id}>
                        <td style={s.td}>
                          <div style={{ fontWeight: 700 }}>{[p.brand, p.model].filter(Boolean).join(' ') || p.name}</div>
                          {p.observations && <div style={s.mutedSm}>{p.observations}</div>}
                        </td>
                        <td style={s.td}>{p.part_type || p.maintenance?.description || '—'}</td>
                        <td style={s.td}>${Number(p.cost || 0).toLocaleString()}</td>
                        <td style={s.td}>{p.replacement_km_interval ? `${Number(p.replacement_km_interval).toLocaleString()} km` : '—'}</td>
                        <td style={s.td}>
                          {(() => {
                            const d = parseDay(p.expiration_date)
                            if (!d) return '—'
                            const days = daysUntil(d)
                            return <span style={{ color: days < 0 ? '#f87171' : days <= 30 ? '#fbbf24' : '#4ade80' }}>{d.toLocaleDateString('es-AR')}</span>
                          })()}
                        </td>
                        <td style={s.td}>
                          {info ? (
                            <div style={{ color: info.remaining < 1000 ? '#f87171' : '#4ade80' }}>
                              {info.date?.toLocaleDateString('es-AR')}
                              <div style={{ fontSize: '10px' }}>({info.remaining.toLocaleString()} km)</div>
                            </div>
                          ) : '—'}
                        </td>
                        <td style={s.td}>
                          {p.purchase_store && <div>{p.purchase_store}</div>}
                          {p.purchase_link && <a href={p.purchase_link} target="_blank" rel="noreferrer" style={s.a}>Link</a>}
                        </td>
                        <td style={s.td}>
                          {p.purchase_receipt_url ? (
                            <button style={s.noBtnSm} onClick={() => setPhoto(receiptSrc(p.purchase_receipt_url))}>Ver foto</button>
                          ) : '—'}
                        </td>
                        <td style={s.td}>
                          <button style={s.noBtnSm} title="Eliminar este ítem" onClick={() => deletePart(p.id)}>🗑 Eliminar</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'alertas' && (
        <div style={s.panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 style={{ ...s.h2, marginTop: 0, marginBottom: 0 }}>Alertas de repuestos</h2>
            {notifPerm === 'denied' && <span style={s.mutedSm}>🔕 Avisos bloqueados en el navegador</span>}
          </div>

          <div style={{ ...s.alertItem, marginTop: '16px', flexDirection: 'column', alignItems: 'stretch', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ fontSize: '22px' }}>🔔</div>
              <div>
                <div style={{ fontWeight: 800, color: '#dce9fb' }}>Avisos en el celular</div>
                <div style={s.mutedSm}>
                  {pushState === 'on'
                    ? 'Activados: te avisamos aunque la app esté cerrada.'
                    : pushState === 'denied'
                      ? 'Bloqueados: habilitalos desde los ajustes del navegador.'
                      : pushState === 'unsupported'
                        ? 'Este navegador no soporta notificaciones push.'
                        : 'Activalos para recibir el aviso antes de cada vencimiento.'}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {pushState !== 'on' && pushState !== 'unsupported' && pushState !== 'denied' && (
                <button style={s.cta} onClick={enablePush}>Activar avisos push</button>
              )}
              {pushState === 'on' && (
                <>
                  <button style={s.ghostSm} onClick={() => api('/api/push/test', { method: 'POST' }).then(r => setPushMsg(r?.ok ? 'Prueba enviada.' : (r?.error || 'No se pudo enviar.')))}>Enviar prueba</button>
                  <button style={s.ghostSm} onClick={disablePush}>Desactivar en este dispositivo</button>
                </>
              )}
              {pushState === 'off' && notifPerm === 'default' && (
                <button style={s.ghostSm} onClick={enableNotifications}>Avisos solo con la app abierta</button>
              )}
            </div>
            {pushMsg && <div style={s.mutedSm}>{pushMsg}</div>}
          </div>

          <h3 style={{ ...s.h3, marginTop: '20px', color: '#7dd3fc' }}>Por fecha de vencimiento</h3>
          {dateAlerts.length === 0 ? (
            <div style={s.empty}>Cargá repuestos con fecha de vencimiento para generar estas alertas.</div>
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {dateAlerts.map((a, i) => {
                const critical = a.days < 0
                const soon = a.days >= 0 && a.days <= 30
                return (
                  <div key={i} style={{ ...s.alertItem, borderColor: critical ? '#ef4444' : (soon ? '#f59e0b' : '#1e2d47') }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ fontSize: '20px' }}>{critical ? '🛑' : (soon ? '⚠️' : '📅')}</div>
                      <div>
                        <div style={{ fontWeight: 800, color: critical ? '#f87171' : '#dce9fb' }}>{a.name}</div>
                        <div style={s.mutedSm}>Vence el {a.date.toLocaleDateString('es-AR')}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                      <div style={{ fontWeight: 800, fontSize: '13px', color: critical ? '#f87171' : (soon ? '#fbbf24' : '#4ade80') }}>
                        {critical ? `Vencido hace ${Math.abs(a.days)} día(s)` : `Faltan ${a.days} día(s)`}
                      </div>
                      <a href={calendarUrl(`Repuesto por vencer: ${a.name}`, a.date)} target="_blank" rel="noreferrer" style={s.noBtnSm}>📅 Agendar</a>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <h3 style={{ ...s.h3, marginTop: '24px', color: '#7dd3fc' }}>Por kilometraje</h3>
          {alerts.length === 0 ? (
            <div style={s.empty}>Cargá repuestos con "cambio cada X km" para generar alertas.</div>
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {alerts.map((a: any, i: number) => {
                const soon = a.remaining <= 1000
                const critical = a.remaining <= 0
                return (
                  <div key={i} style={{ ...s.alertItem, borderColor: critical ? '#ef4444' : (soon ? '#f59e0b' : '#1e2d47') }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ fontSize: '20px' }}>{critical ? '🛑' : (soon ? '⚠️' : 'ℹ️')}</div>
                      <div>
                        <div style={{ fontWeight: 800, color: critical ? '#f87171' : '#dce9fb' }}>{a.name}</div>
                        <div style={s.mutedSm}>Cambio sugerido a los {a.dueKm.toLocaleString()} km</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                      <div style={{ fontWeight: 800, fontSize: '13px', color: critical ? '#f87171' : '#4ade80' }}>
                        {a.remaining > 0 ? `${a.remaining.toLocaleString()} km restantes` : '¡Vencido!'}
                      </div>
                      <a href={calendarUrl(`Cambiar ${a.name}`, a.date)} target="_blank" rel="noreferrer" style={s.noBtnSm}>📅 Agendar</a>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'plantilla' && (
        <div style={s.panel}>
          <h2 style={{ ...s.h2, marginTop: 0 }}>Plantilla de mantenimiento</h2>

          {!template ? (
            <div style={s.empty}>
              No hay plantilla cargada para <b>{vehicle.brand} {vehicle.model}</b>.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'center' }}>
                <span style={s.pill}>
                  {template.desde > 0
                    ? `${template.marca} ${template.modelo} · ${template.desde}-${template.hasta}`
                    : '📋 Plantilla general (aplica a todos los vehículos)'}
                </span>
                <span style={s.mutedSm}>{template.motor}</span>
              </div>
              <p style={s.mutedSm}>
                Estructura orientativa. Los ítems marcados como <b style={{ color: '#fbbf24' }}>crítico</b> conviene no saltearlos.
                La columna <b>Estado</b> indica si ya registraste un repuesto similar en el historial.
              </p>

              {Object.entries(templateGroups).map(([sistema, items]) => (
                <div key={sistema} style={{ marginTop: '18px' }}>
                  <h3 style={{ ...s.h3, color: '#7dd3fc', fontSize: '12.5px', textTransform: 'uppercase', letterSpacing: '.04em' }}>{sistema}</h3>
                  <div style={s.tableWrap}>
                    <table style={s.table}>
                      <thead>
                        <tr>
                          <th style={s.th}>Repuesto / tarea</th>
                          <th style={s.th}>Tipo</th>
                          <th style={s.th}>Cada km</th>
                          <th style={s.th}>Cada meses</th>
                          <th style={s.th}>Costo est.</th>
                          <th style={s.th}>Estado</th>
                          <th style={s.th}>Notas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((it: any) => {
                          const reg = findRegistered(it.item)
                          return (
                            <tr key={it.id}>
                              <td style={s.td}>
                                {it.item}
                                {it.critico && <span style={{ marginLeft: '6px', fontSize: '9px', fontWeight: 800, color: '#fbbf24', border: '1px solid #78350f', borderRadius: '999px', padding: '1px 5px' }}>CRÍTICO</span>}
                              </td>
                              <td style={s.td}>{it.tipo}</td>
                              <td style={s.td}>{it.cadaKm ? `${Number(it.cadaKm).toLocaleString()} km` : '—'}</td>
                              <td style={s.td}>{it.cadaMeses ? `${it.cadaMeses} m` : '—'}</td>
                              <td style={s.td}>${Number(it.costoEstimado || 0).toLocaleString()}</td>
                              <td style={s.td}>
                                {reg
                                  ? <span style={{ color: '#4ade80' }}>✓ {reg.name}</span>
                                  : <span style={s.mutedSm}>Pendiente</span>}
                              </td>
                              <td style={{ ...s.td, color: '#8ba3c7', fontSize: '11.5px' }}>{it.notas || '—'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              <p style={{ ...s.mutedSm, marginTop: '16px' }}>
                Los costos son estimados de referencia y pueden variar según marca y taller. No reemplaza el manual del fabricante.
              </p>
            </>
          )}
        </div>
      )}

      {photo && (
        <div style={s.modal} onClick={() => setPhoto('')}>
          <img src={photo} style={s.modalImg} alt="comprobante" />
        </div>
      )}
    </div>
  )
}
function MaintenanceForm({ vehicleId, currentKm, avgDaily, onSaved }: { vehicleId: string; currentKm: number; avgDaily: number; onSaved: () => void }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [desc, setDesc] = useState('')
  const [receipt, setReceipt] = useState('')
  const blank = { brand: '', model: '', cost: '', replacement_km_interval: '', expiration_date: '', purchase_link: '', purchase_store: '', purchase_receipt_url: '', observations: '' }
  const [parts, setParts] = useState<any[]>([{ ...blank }])
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  function setPart(i: number, k: string, v: string) {
    const copy = [...parts]
    copy[i] = { ...copy[i], [k]: v }
    setParts(copy)
  }

  const total = parts.reduce((acc, p) => acc + Number(p.cost || 0), 0)
  const validParts = parts.filter(p => p.brand || p.model)

  async function save() {
    if (!desc) return setErr('Elegí o escribí una descripción para el mantenimiento.')
    if (validParts.length === 0) return setErr('Agregá al menos un ítem (marca y modelo).')
    setErr('')
    setSaving(true)
    await api(`/api/vehicles/${vehicleId}/maintenances`, {
      method: 'POST',
      body: JSON.stringify({
        date: new Date(date + 'T12:00:00').toISOString(),
        km_at_service: currentKm,
        description: desc,
        total_cost: total,
        receipt_url: receipt,
        parts: validParts.map(p => ({ ...p, part_type: desc, name: [p.brand, p.model].filter(Boolean).join(' ') })),
      }),
    })
    setSaving(false)
    onSaved()
  }

  return (
    <div style={s.subPanel}>
      {/* PRIMARIO */}
      <div style={s.sectionLabel}>1 · Datos principales</div>
      <div style={s.formGrid}>
        <Field label="Fecha"><input style={s.input} type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Descripción (tipo de mantenimiento)">
          <input style={s.input} list="maint-types" value={desc} onChange={e => setDesc(e.target.value)} placeholder="Ej: Cubiertas" />
          <datalist id="maint-types">
            <option value="Aceite y filtros" />
            <option value="Filtros" />
            <option value="Cubiertas" />
            <option value="Frenos" />
            <option value="Distribución" />
            <option value="Suspensión" />
            <option value="Refrigeración" />
            <option value="Batería" />
            <option value="Electricidad" />
            <option value="Tren delantero" />
            <option value="Otro" />
          </datalist>
        </Field>
        <Field label="Comprobante del mantenimiento (foto)">
          <ReceiptInput vehicleId={vehicleId} value={receipt} onChange={setReceipt} label="" />
        </Field>
      </div>
      <div style={s.autoKm}>
        📍 KM del mantenimiento: <b>{currentKm.toLocaleString()} km</b> — se toma automáticamente del odómetro actual.
      </div>

      {/* SECUNDARIO */}
      <div style={{ ...s.sectionLabel, marginTop: '18px' }}>2 · Ítems del mantenimiento</div>
      {parts.map((p, i) => {
        const est = estimateFromToday(p.replacement_km_interval, avgDaily)
        return (
          <div key={i} style={s.itemCard}>
            <div style={s.itemHead}>
              <span style={s.itemNumber}>Ítem {i + 1}</span>
              {parts.length > 1 && (
                <button style={s.noBtn} onClick={() => setParts(parts.filter((_, j) => j !== i))}>Quitar</button>
              )}
            </div>

            <div style={s.formGrid}>
              <Field label="Marca"><input style={s.input} value={p.brand} onChange={e => setPart(i, 'brand', e.target.value)} placeholder="Ej: Michelin" /></Field>
              <Field label="Modelo / medida"><input style={s.input} value={p.model} onChange={e => setPart(i, 'model', e.target.value)} placeholder="Ej: 185/65 R14" /></Field>
              <Field label="Costo"><input style={s.input} type="number" value={p.cost} onChange={e => setPart(i, 'cost', e.target.value)} placeholder="0" /></Field>
              <Field label="KM de cambio (intervalo)"><input style={s.input} type="number" value={p.replacement_km_interval} onChange={e => setPart(i, 'replacement_km_interval', e.target.value)} placeholder="Ej: 10000" /></Field>
              <Field label="Vence (fecha, opcional)"><input style={s.input} type="date" value={p.expiration_date} onChange={e => setPart(i, 'expiration_date', e.target.value)} /></Field>
            </div>

            {est && (
              <div style={s.partDue}>
                Próximo cambio estimado: <b>{est.toLocaleDateString('es-AR')}</b> (según {avgDaily} km/día)
              </div>
            )}

            <div style={s.tertiaryLabel}>3 · Compra y respaldo</div>
            <div style={s.formGrid}>
              <Field label="Tienda física o link de compra">
                <input style={s.input} value={p.purchase_store} onChange={e => setPart(i, 'purchase_store', e.target.value)} placeholder="Ej: Neumáticos Sur" />
              </Field>
              <Field label="Link (opcional)">
                <input style={s.input} value={p.purchase_link} onChange={e => setPart(i, 'purchase_link', e.target.value)} placeholder="https://…" />
              </Field>
              <Field label="Comprobante de compra (foto)">
                <ReceiptInput vehicleId={vehicleId} value={p.purchase_receipt_url} onChange={v => setPart(i, 'purchase_receipt_url', v)} label="" />
              </Field>
              <Field label="Observaciones">
                <input style={s.input} value={p.observations} onChange={e => setPart(i, 'observations', e.target.value)} placeholder="Detalles, garantía, número de factura…" />
              </Field>
            </div>
          </div>
        )
      })}

      <button style={s.ghostSm} onClick={() => setParts([...parts, { ...blank }])}>+ Agregar ítem</button>

      {err && <p style={{ color: '#f87171', fontSize: '12.5px', marginTop: '10px' }}>{err}</p>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ color: '#8ba3c7', fontSize: '13px' }}>Total: <b style={{ color: '#e8eefc' }}>${total.toLocaleString()}</b></div>
        <button style={s.ctaSm} disabled={saving} onClick={save}>{saving ? 'Guardando…' : 'Guardar mantenimiento'}</button>
      </div>
    </div>
  )
}

// ================= ADMIN USUARIOS =================
const STATUS_LABEL: Record<string, string> = {
  active: '✅ Activo',
  trial: '🎁 Prueba',
  pending: '⏳ Pendiente',
  expired: '⛔ Vencido',
  none: '—',
}

function AdminPayments({ onBack }: { onBack: () => void }) {
  const [list, setList] = useState<any[]>([])
  const [msg, setMsg] = useState('')
  const [filter, setFilter] = useState('todos')
  const [altaOpen, setAltaOpen] = useState(false)
  const [altaEmail, setAltaEmail] = useState('')
  const [altaPlan, setAltaPlan] = useState('anual')
  const [editRow, setEditRow] = useState<any>(null)
  const [editEmail, setEditEmail] = useState('')
  const [editPlan, setEditPlan] = useState('')
  const [editStatus, setEditStatus] = useState('')
  // Panel de pruebas: solo se renderiza dentro del panel de administración (dueño).
  const [testOpen, setTestOpen] = useState(false)
  const [health, setHealth] = useState<any>(null)
  const [healthBusy, setHealthBusy] = useState(false)
  const [alertResult, setAlertResult] = useState<any>(null)
  const [bcTitle, setBcTitle] = useState('MiService')
  const [bcMsg, setBcMsg] = useState('')
  const [bcUrl, setBcUrl] = useState('')
  const [bcBusy, setBcBusy] = useState(false)
  const [bcResult, setBcResult] = useState<any>(null)
  const [audience, setAudience] = useState<{ devices: number; users: number } | null>(null)

  async function loadAudience() {
    try {
      const d = await api('/api/admin/broadcast/audience')
      if (!d.error) setAudience({ devices: d.devices, users: d.users })
    } catch { /* silencioso: no bloquea el panel */ }
  }

  async function sendBroadcast() {
    const message = bcMsg.trim()
    if (!message) { setBcResult({ error: 'Escribí el mensaje.' }); return }
    const destino = bcUrl.trim() || '/'
    if (!window.confirm(`¿Enviar esta notificación a TODOS los usuarios con avisos activados?\n\n${bcTitle.trim() || 'MiService'}: ${message}\n\nAl tocarla abre: ${destino}`)) return
    setBcBusy(true)
    setBcResult({ loading: true })
    try {
      const r = await api('/api/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({ title: bcTitle.trim() || 'MiService', message, url: destino }),
      })
      setBcResult(r)
      if (!r.error) setBcMsg('')
    } catch {
      setBcResult({ error: 'Error de conexión con el backend.' })
    }
    setBcBusy(false)
    loadAudience()
  }

  async function runHealth() {
    setHealthBusy(true)
    try {
      setHealth(await api('/api/admin/health'))
    } catch {
      setHealth({ ok: false, checks: [{ name: 'Backend', ok: false, detail: 'sin conexión' }] })
    }
    setHealthBusy(false)
  }

  async function runAlerts() {
    setAlertResult({ loading: true })
    const r = await api('/api/admin/run-alerts', { method: 'POST' })
    setAlertResult(r)
    runHealth()
  }

  async function sendPushTest() {
    setAlertResult({ loading: true })
    setAlertResult(await api('/api/push/test', { method: 'POST' }))
  }

  async function load() {
    setMsg('Cargando…')
    try {
      const d = await api('/api/admin/users')
      if (d.error) { setMsg(d.error); return }
      setList(d.users || [])
      setMsg(d.users?.length ? '' : 'No hay usuarios registrados.')
    } catch { setMsg('Error de conexión con el backend.') }
  }

  useEffect(() => { load() }, [])

  async function alta() {
    const email = altaEmail.trim().toLowerCase()
    if (!email || !email.includes('@')) { setMsg('Ingresá un email válido.'); return }
    const r = await api('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ userEmail: email, plan: altaPlan, status: 'active' }),
    })
    if (r.error) { setMsg(`Error: ${r.error}`); return }
    setAltaEmail(''); setAltaOpen(false)
    load()
  }

  async function approve(email: string) {
    await api('/api/admin/approve', { method: 'POST', body: JSON.stringify({ userEmail: email }) })
    load()
  }

  async function reject(email: string) {
    await api('/api/admin/reject', { method: 'POST', body: JSON.stringify({ userEmail: email }) })
    load()
  }

  async function saveEdit() {
    const r = await api('/api/admin/users', {
      method: 'PUT',
      body: JSON.stringify({
        userEmail: editRow.email,
        newEmail: editEmail.trim().toLowerCase() || undefined,
        plan: editPlan || undefined,
        status: editStatus || undefined,
      }),
    })
    if (r.error) { setMsg(`Error: ${r.error}`); return }
    setEditRow(null)
    load()
  }

  async function setPassword(u: any) {
    const pw = prompt(`Nueva contraseña para ${u.email} (mínimo 8 caracteres).\nPasásela al usuario por un medio seguro.`)
    if (pw === null) return
    if (pw.length < 8) { setMsg('La contraseña debe tener al menos 8 caracteres.'); return }
    const r = await api('/api/admin/set-password', {
      method: 'POST',
      body: JSON.stringify({ userEmail: u.email, password: pw }),
    })
    setMsg(r?.success ? `Contraseña actualizada para ${u.email}.` : `Error: ${r?.error || 'no se pudo actualizar'}`)
  }

  async function baja(u: any) {
    if (!confirm(`¿ELIMINAR a ${u.email} y TODOS sus datos (vehículos, services)? Esta acción no se puede deshacer.`)) return
    const r = await api('/api/admin/users', {
      method: 'DELETE',
      body: JSON.stringify({ userEmail: u.email }),
    })
    if (r.error) { setMsg(`Error: ${r.error}`); return }
    load()
  }

  const filtered = list.filter(u => filter === 'todos' ? true : filter === 'pendientes' ? u.status === 'pending' : u.status === 'active')

  return (
    <div>
      <div style={s.row}>
        <button style={s.ghostSm} onClick={onBack}>← Volver al garaje</button>
        <h1 style={s.h1}>Administración de usuarios</h1>
        <button style={s.ghostSm} onClick={load}>↻ Actualizar</button>
      </div>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', flexWrap: 'wrap', alignItems: 'center' }}>
        <button style={s.ctaSm} onClick={() => setAltaOpen(!altaOpen)}>+ Alta de usuario</button>
        {['todos', 'pendientes', 'activos'].map(f => (
          <button key={f} style={{ ...s.tab, ...(filter === f ? s.tabActive : {}) }} onClick={() => setFilter(f)}>{f.charAt(0).toUpperCase() + f.slice(1)}</button>
        ))}
      </div>

      <div style={{ marginBottom: '14px' }}>
        <button style={s.ghostSm} onClick={() => { setTestOpen(!testOpen); if (!testOpen) { if (!health) runHealth(); loadAudience() } }}>
          🧪 Pruebas y diagnóstico (solo dueño)
        </button>
        {testOpen && (
          <div style={{ ...s.subPanel, marginTop: '10px' }}>
            <div style={s.sectionLabel}>Comprobar funciones clave</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
              <button style={s.ctaSm} onClick={runHealth} disabled={healthBusy}>{healthBusy ? 'Revisando…' : '🩺 Diagnóstico'}</button>
              <button style={s.ghostSm} onClick={sendPushTest}>🔔 Push de prueba a mis dispositivos</button>
              <button style={s.ghostSm} onClick={runAlerts}>⚙️ Ejecutar avisos de service</button>
            </div>

            <div style={{ borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: '10px', marginBottom: '10px' }}>
              <div style={s.sectionLabel}>📣 Notificación a todos los usuarios</div>
              <div style={{ ...s.mutedSm, marginBottom: '8px' }}>
                {audience === null
                  ? 'Calculando destinatarios…'
                  : `Se enviará a ${audience.devices} dispositivo(s) de ${audience.users} usuario(s).`}
              </div>
              <input style={s.input} placeholder="Título (ej. MiService)" value={bcTitle} onChange={e => setBcTitle(e.target.value)} maxLength={80} />
              <textarea
                style={{ ...s.input, minHeight: '64px', resize: 'vertical' }}
                placeholder="Mensaje para todos (ej. Ya está disponible la nueva versión)"
                value={bcMsg}
                onChange={e => setBcMsg(e.target.value)}
                maxLength={300}
              />
              <input style={s.input} placeholder="Enlace opcional (ej. / o https://…)" value={bcUrl} onChange={e => setBcUrl(e.target.value)} maxLength={300} />
              {(bcMsg.trim() || bcTitle.trim()) && (
                <div style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.12)', borderRadius: '12px', padding: '10px 12px', marginBottom: '10px' }}>
                  <div style={{ fontSize: '11px', opacity: .6, marginBottom: '4px' }}>Vista previa</div>
                  <div style={{ fontSize: '13px', fontWeight: 700 }}>{bcTitle.trim() || 'MiService'}</div>
                  <div style={{ fontSize: '12.5px', opacity: .85, whiteSpace: 'pre-wrap' }}>{bcMsg.trim() || 'Escribí el mensaje…'}</div>
                </div>
              )}
              <button style={s.ctaSm} onClick={sendBroadcast} disabled={bcBusy}>{bcBusy ? 'Enviando…' : '📣 Enviar a todos'}</button>
              {bcResult && !bcResult.loading && (
                <div style={{ ...s.mutedSm, marginTop: '8px' }}>
                  {bcResult.error
                    ? `Error: ${bcResult.error}`
                    : `Enviado a ${bcResult.sent} de ${bcResult.devices} dispositivo(s) · ${bcResult.users} usuario(s).`}
                </div>
              )}
            </div>
            {health?.checks?.length ? (
              <div style={{ display: 'grid', gap: '6px' }}>
                {health.checks.map((ch: any, i: number) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '12.5px', flexWrap: 'wrap' }}>
                    <span style={{ color: ch.ok ? '#4ade80' : (ch.optional ? '#fbbf24' : '#f87171'), fontWeight: 700 }}>
                      {ch.ok ? '✅' : (ch.optional ? '⚠️' : '❌')} {ch.name}
                    </span>
                    <span style={s.mutedSm}>{ch.detail}</span>
                  </div>
                ))}
                <div style={s.mutedSm}>
                  Servidor: {health.serverTime ? new Date(health.serverTime).toLocaleString('es-AR') : '—'} · Estado general: {health.ok ? 'OK' : 'revisar'}
                </div>
              </div>
            ) : null}
            {alertResult && !alertResult.loading && (
              <div style={{ ...s.mutedSm, marginTop: '10px' }}>
                {alertResult.error
                  ? `Error: ${alertResult.error}`
                  : alertResult.devices !== undefined
                    ? `Push enviado a ${alertResult.sent} de ${alertResult.devices} dispositivo(s).`
                    : `Avisos procesados: ${alertResult.alerts ?? 0} repuesto(s), ${alertResult.users ?? 0} usuario(s), ${alertResult.sent ?? 0} envío(s).`}
              </div>
            )}
          </div>
        )}
      </div>

      {altaOpen && (
        <div style={s.subPanel}>
          <div style={s.sectionLabel}>Alta manual · habilitar acceso</div>
          <div style={s.formGrid}>
            <Field label="Email del cliente">
              <input style={s.input} value={altaEmail} onChange={e => setAltaEmail(e.target.value)} placeholder="cliente@gmail.com" />
            </Field>
            <Field label="Plan">
              <select style={s.input} value={altaPlan} onChange={e => setAltaPlan(e.target.value)}>
                <option value="mensual">Mensual</option>
                <option value="anual">Anual</option>
                <option value="vida">De por vida</option>
                <option value="trial">Solo prueba (7 días)</option>
              </select>
            </Field>
          </div>
          <button style={s.ctaSm} onClick={alta}>Habilitar acceso</button>
        </div>
      )}

      {msg && <p style={s.muted}>{msg}</p>}

      <div style={{ display: 'grid', gap: '12px' }}>
        {filtered.map((u: any) => (
          <div key={u.email} style={s.pendingItem}>
            <div>
              <div style={{ fontWeight: 700 }}>{u.email}</div>
              <div style={s.mutedSm}>
                {STATUS_LABEL[u.status] || u.status} · Plan: {u.plan || '—'} · {u.vehicle_count || 0} vehículo(s)
              </div>
              <div style={s.mutedSm}>
                Registrado: {u.created_at ? new Date(u.created_at.replace(' ', 'T') + 'Z').toLocaleString('es-AR') : '—'}
                {u.reference ? ` · Ref: ${u.reference}` : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {u.status !== 'active' && <button style={s.okBtn} onClick={() => approve(u.email)}>Aprobar</button>}
              {u.status !== 'expired' && <button style={s.ghostSm} onClick={() => reject(u.email)}>Suspender</button>}
              <button style={s.ghostSm} onClick={() => { setEditRow(u); setEditEmail(u.email); setEditPlan(u.plan || ''); setEditStatus(u.status || '') }}>✏️ Modificar</button>
              <button style={s.ghostSm} onClick={() => setPassword(u)}>🔑 Contraseña</button>
              <button style={s.noBtn} onClick={() => baja(u)}>🗑 Eliminar</button>
            </div>
          </div>
        ))}
      </div>

      {editRow && (
        <div style={s.modal} onClick={() => setEditRow(null)}>
          <div style={{ ...s.payCard, maxWidth: '420px' }} onClick={e => e.stopPropagation()}>
            <div style={s.sectionLabel}>Modificar usuario</div>
            <div style={{ display: 'grid', gap: '10px' }}>
              <Field label="Email actual"><input style={s.input} value={editEmail} onChange={e => setEditEmail(e.target.value)} /></Field>
              <Field label="Plan">
                <select style={s.input} value={editPlan} onChange={e => setEditPlan(e.target.value)}>
                  <option value="">— sin cambio —</option>
                  <option value="mensual">Mensual</option>
                  <option value="anual">Anual</option>
                  <option value="vida">De por vida</option>
                  <option value="trial">Trial</option>
                </select>
              </Field>
              <Field label="Estado">
                <select style={s.input} value={editStatus} onChange={e => setEditStatus(e.target.value)}>
                  <option value="">— sin cambio —</option>
                  <option value="active">Activo</option>
                  <option value="trial">Prueba</option>
                  <option value="pending">Pendiente</option>
                  <option value="expired">Vencido</option>
                </select>
              </Field>
              <button style={s.cta} onClick={saveEdit}>Guardar cambios</button>
              <button style={s.ghost} onClick={() => setEditRow(null)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ================= LOGIN =================
function Login({ onAdminLogin, onUserLogin, prefillEmail = '', initialRegister = false }: {
  onAdminLogin: (email: string, token: string, exp: number) => void
  onUserLogin: (email: string, token: string, exp: number) => void
  prefillEmail?: string
  initialRegister?: boolean
}) {
  const [email, setEmail] = useState(prefillEmail)
  const [password, setPassword] = useState('')
  const [isRegister, setIsRegister] = useState(initialRegister)
  const [message, setMessage] = useState('')
  const [adminMode, setAdminMode] = useState(false)
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPass, setAdminPass] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage('Procesando…')
    try {
      const r = await api(isRegister ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      if (r?.ok && r?.token) {
        onUserLogin(r.email, r.token, r.exp)
        return
      }
      setMessage(r?.error || 'No se pudo ingresar.')
    } catch {
      setMessage('No se pudo conectar con el backend.')
    }
    setBusy(false)
  }

  async function handleAdmin(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage('Verificando acceso…')
    try {
      const r = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: adminEmail, password: adminPass }),
      })
      if (r?.ok && r?.token) {
        onAdminLogin(r.email, r.token, r.exp)
        return
      }
      setMessage(r?.error || 'No autorizado')
    } catch {
      setMessage('No se pudo conectar con el backend.')
    }
    setBusy(false)
  }

  return (
    <div style={s.center}>
      <div style={s.loginCard}>
        <div style={s.logoBig}>
          <img src="/logo.png" alt="MiService" style={{ height: '64px' }} />
        </div>
        <p style={s.muted}>El historial clínico de tu vehículo.</p>

        {!adminMode ? (
          <>
            <form onSubmit={handleAuth} style={{ display: 'grid', gap: '12px', marginTop: '24px' }}>
              <div style={{ position: 'relative' }}>
                <input 
                  style={s.input} 
                  type="email" 
                  name="email" 
                  autoComplete="username" 
                  placeholder="Email" 
                  value={email} 
                  onChange={e => setEmail(e.target.value)} 
                  required 
                  readOnly={!!prefillEmail}
                />
                {prefillEmail && (
                  <span style={{
                    position: 'absolute',
                    right: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: '11px',
                    color: '#4ade80',
                    background: 'rgba(74, 222, 128, 0.15)',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    fontWeight: 700,
                    pointerEvents: 'none'
                  }}>
                    ✓ Pre-cargado
                  </span>
                )}
              </div>
              <input style={s.input} type="password" name="password" autoComplete={isRegister ? 'new-password' : 'current-password'} placeholder={isRegister ? 'Contraseña (mínimo 8 caracteres)' : 'Contraseña'} value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
              <button style={s.cta} type="submit" disabled={busy}>{busy ? 'Procesando…' : (isRegister ? 'Crear cuenta' : 'Ingresar')}</button>
            </form>
            {message && <div style={s.msg}>{message}</div>}
            <p style={s.tiny}>
              {isRegister ? '¿Ya tenés cuenta?' : '¿Primera vez?'}
              <span style={s.link} onClick={() => { setIsRegister(!isRegister); setMessage('') }}>
                {isRegister ? ' Ingresar' : ' Registrate'}
              </span>
            </p>
            <button style={s.logout} onClick={() => { setAdminMode(true); setMessage('') }}>
              Acceso del dueño
            </button>
          </>
        ) : (
          <>
            <p style={{ ...s.pill, marginTop: '18px' }}>Acceso administrador</p>
            <form onSubmit={handleAdmin} style={{ display: 'grid', gap: '12px' }}>
              <input style={s.input} type="email" name="admin-email" autoComplete="off" placeholder="Email del dueño" value={adminEmail} onChange={e => setAdminEmail(e.target.value)} required />
              <input style={s.input} type="password" name="admin-password" autoComplete="new-password" placeholder="Contraseña" value={adminPass} onChange={e => setAdminPass(e.target.value)} required autoFocus />
              <button style={s.cta} type="submit" disabled={busy}>{busy ? 'Verificando…' : 'Entrar como dueño'}</button>
            </form>
            {message && <div style={s.msg}>{message}</div>}
            <button style={s.logout} onClick={() => { setAdminMode(false); setMessage('') }}>
              ← Volver al login normal
            </button>
          </>
        )}
      </div>
    </div>
  )
}

// ================= ESTILOS =================
const s: { [k: string]: React.CSSProperties } = {
  app: { background: '#0b1220', minHeight: '100vh', color: '#e8eefc', fontFamily: 'Inter, system-ui, -apple-system, sans-serif' },
  center: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: '#0b1220' },
  shell: { display: 'flex', flexDirection: 'column', minHeight: '100vh' },
  nav: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', background: '#111c30', borderBottom: '1px solid #1e2d47' },
  navRight: { display: 'flex', alignItems: 'center', gap: '8px' },
  logo: { background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center' },
  logoBig: { textAlign: 'center', marginBottom: '8px' },
  email: { color: '#8ba3c7', fontSize: '12px' },
  logoutSm: { background: 'transparent', border: '1px solid #2a3b57', color: '#c7d5ea', padding: '5px 10px', borderRadius: '7px', fontSize: '11px', cursor: 'pointer' },
  adminBtn: { background: '#1e3a5f', border: '1px solid #2f5d8a', color: '#7dd3fc', padding: '5px 10px', borderRadius: '7px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' },
  trialBar: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', background: 'linear-gradient(90deg,#0b2b45,#123a5c)', color: '#bfe4ff', fontSize: '12.5px', padding: '9px 14px', borderBottom: '1px solid #1d4f74' },
  trialBtn: { background: '#0ea5e9', color: '#fff', border: 'none', padding: '5px 12px', borderRadius: '999px', fontSize: '11px', fontWeight: 800, cursor: 'pointer' },
  content: { padding: '18px', flex: 1, width: '100%', maxWidth: '1000px', margin: '0 auto', boxSizing: 'border-box' },
  row: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '18px' },
  h1: { fontSize: '21px', fontWeight: 800, margin: 0 },
  h2: { fontSize: '14px', color: '#7dd3fc', margin: '22px 0 10px', borderBottom: '1px solid #1e2d47', paddingBottom: '8px' },
  h3: { fontSize: '13px', color: '#8ba3c7', margin: '16px 0 8px' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '14px' },
  card: { background: '#111c30', border: '1px solid #1e2d47', borderRadius: '14px', padding: '18px' },
  type: { fontSize: '10px', letterSpacing: '.08em', textTransform: 'uppercase', color: '#38bdf8', fontWeight: 800, marginBottom: '6px' },
  cardTitle: { fontSize: '16px', margin: '0 0 10px' },
  stats: { display: 'flex', gap: '14px', flexWrap: 'wrap', color: '#8ba3c7', fontSize: '12.5px', marginBottom: '14px' },
  cardBtn: { width: '100%', background: '#1b2a44', color: '#dce9fb', border: '1px solid #2a3b57', padding: '10px', borderRadius: '9px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' },
  panel: { background: '#111c30', border: '1px solid #1e2d47', borderRadius: '14px', padding: '18px' },
  subPanel: { background: '#0e1829', border: '1px dashed #243553', borderRadius: '12px', padding: '14px', marginBottom: '16px' },
  formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', marginBottom: '10px' },
  partRow: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px', marginBottom: '8px' },
  label: { display: 'block', color: '#8ba3c7', fontSize: '11.5px', marginBottom: '5px' },
  input: { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: '9px', border: '1px solid #243553', background: '#0b1220', color: '#e8eefc', outline: 'none', fontSize: '13.5px' },
  ctaSm: { background: '#0ea5e9', color: '#fff', border: 'none', padding: '9px 15px', borderRadius: '9px', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer', whiteSpace: 'nowrap' },
  cta: { width: '100%', background: '#0ea5e9', color: '#fff', border: 'none', padding: '13px', borderRadius: '11px', fontWeight: 800, fontSize: '14.5px', cursor: 'pointer', marginTop: '10px' },
  ghost: { width: '100%', background: 'transparent', color: '#8ba3c7', border: 'none', padding: '10px', fontSize: '13px', cursor: 'pointer' },
  ghostSm: { background: 'transparent', border: '1px solid #2a3b57', color: '#c7d5ea', padding: '7px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' },
  muted: { color: '#8ba3c7', fontSize: '13px' },
  mutedSm: { color: '#6b83a6', fontSize: '11.5px' },
  empty: { border: '1px dashed #243553', borderRadius: '10px', padding: '22px', textAlign: 'center', color: '#6b83a6', fontSize: '12.5px' },
  footer: { padding: '22px', textAlign: 'center', fontSize: '11px', color: '#4d6382', borderTop: '1px solid #131f33' },
  // --- Intro (portada estática 1s, cubre 1080x1920) ---
  intro: { 
    position: 'fixed', 
    top: 0, left: 0, right: 0, bottom: 0, 
    zIndex: 9999, 
    display: 'flex', 
    alignItems: 'center', 
    justifyContent: 'center', 
    background: '#000',
    overflow: 'hidden',
  },
  introInner: { 
    position: 'absolute',
    inset: 0,
    display: 'flex', 
    alignItems: 'center', 
    justifyContent: 'center',
    background: '#000',
  },
  introPortada: { 
    width: '100%', 
    height: '100%', 
    objectFit: 'cover', 
    display: 'block',
  },
  loginCard: { background: '#111c30', border: '1px solid #1e2d47', borderRadius: '18px', padding: '30px 24px', width: '100%', maxWidth: '380px', boxShadow: '0 24px 60px rgba(0,0,0,.5)' },
  msg: { marginTop: '14px', padding: '10px', background: '#16233a', borderRadius: '8px', fontSize: '12.5px', color: '#c7d5ea' },
  tiny: { marginTop: '16px', color: '#6b83a6', fontSize: '12px', textAlign: 'center' },
  link: { color: '#38bdf8', cursor: 'pointer', fontWeight: 700 },
  payWall: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'radial-gradient(circle at 50% 0%, #16243b 0%, #0b1220 60%)' },
  payCard: { width: '100%', maxWidth: '480px', background: '#111c30', border: '1px solid #1e2d47', borderRadius: '20px', padding: '26px 22px', boxShadow: '0 30px 70px rgba(0,0,0,.55)' },
  pill: { display: 'inline-block', background: '#16233a', color: '#7dd3fc', border: '1px solid #24405f', padding: '5px 12px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, marginBottom: '12px' },
  payTitle: { fontSize: '24px', fontWeight: 800, margin: '0 0 6px', lineHeight: 1.2 },
  paySub: { color: '#8ba3c7', fontSize: '13px', marginBottom: '18px', lineHeight: 1.5 },
  plansRow: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '18px' },
  planCard: { background: '#0e1829', border: '1px solid #243553', borderRadius: '12px', padding: '14px 8px', cursor: 'pointer', color: '#e8eefc', textAlign: 'center', position: 'relative' },
  planActive: { border: '2px solid #0ea5e9', background: '#0f2237' },
  planNote: { position: 'absolute', top: '-9px', left: '50%', transform: 'translateX(-50%)', background: '#0ea5e9', color: '#fff', fontSize: '8px', fontWeight: 800, padding: '2px 6px', borderRadius: '999px', whiteSpace: 'nowrap' },
  planName: { fontSize: '9.5px', letterSpacing: '.06em', color: '#8ba3c7', fontWeight: 800, marginBottom: '4px' },
  planPrice: { fontSize: '14px', fontWeight: 800 },
  planPer: { fontSize: '10px', color: '#6b83a6' },
  benefits: { listStyle: 'none', padding: 0, margin: '0 0 14px', display: 'grid', gap: '8px', color: '#b9cbe4', fontSize: '13px' },
  walletBox: { background: '#0e1829', border: '1px dashed #2f5d8a', borderRadius: '12px', padding: '16px', textAlign: 'center', marginBottom: '16px' },
  walletLabel: { color: '#8ba3c7', fontSize: '12px' },
  walletAlias: { fontSize: '22px', fontWeight: 800, color: '#38bdf8', margin: '6px 0', wordBreak: 'break-all' },
  logout: { width: '100%', background: 'transparent', border: 'none', color: '#5b7395', fontSize: '11.5px', marginTop: '14px', cursor: 'pointer', padding: '6px' },
  legalLinks: { marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #1e2d47', display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center', alignItems: 'center' },
  legalLinksSm: { display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center', alignItems: 'center', marginTop: '6px' },
  legalLink: { color: '#6b83a6', fontSize: '11px', textDecoration: 'underline', textUnderlineOffset: '2px' },
  legalDot: { color: '#3a4d68', fontSize: '11px' },
  pendingItem: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', background: '#111c30', border: '1px solid #1e2d47', borderRadius: '12px', padding: '14px' },
  okBtn: { background: '#16a34a', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '8px', fontWeight: 700, fontSize: '12px', cursor: 'pointer' },
  noBtn: { background: 'transparent', color: '#f87171', border: '1px solid #7f1d1d', padding: '8px 14px', borderRadius: '8px', fontWeight: 700, fontSize: '12px', cursor: 'pointer' },
  tabs: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' },
  tab: { background: '#111c30', border: '1px solid #1e2d47', color: '#8ba3c7', padding: '8px 14px', borderRadius: '999px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' },
  tabActive: { background: '#0ea5e9', border: '1px solid #0ea5e9', color: '#fff' },
  kpiRow: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '10px' },
  kpi: { background: '#0e1829', border: '1px solid #1e2d47', borderRadius: '12px', padding: '14px' },
  kpiLabel: { color: '#6b83a6', fontSize: '11px', marginBottom: '4px' },
  kpiValue: { fontSize: '20px', fontWeight: 800, color: '#7dd3fc' },
  tableWrap: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', minWidth: '560px' },
  th: { textAlign: 'left', padding: '9px 10px', color: '#6b83a6', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '.04em', borderBottom: '1px solid #1e2d47', whiteSpace: 'nowrap' },
  td: { padding: '10px', color: '#c7d5ea', borderBottom: '1px solid #16233a' },
  a: { color: '#38bdf8', textDecoration: 'none' },
  alertItem: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', background: '#0e1829', border: '1px solid #1e2d47', borderRadius: '10px', padding: '12px' },

  // --- barra de KM fija en todas las pestañas ---
  kmBar: { position: 'sticky', top: 0, zIndex: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', background: 'linear-gradient(90deg,#0d1a2e,#10233c)', border: '1px solid #1e3a5f', borderRadius: '12px', padding: '10px 14px', marginBottom: '14px' },
  kmBarLeft: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', minWidth: 0 },
  plateBadge: { background: '#0ea5e9', color: '#fff', fontWeight: 800, fontSize: '13px', letterSpacing: '.06em', padding: '5px 10px', borderRadius: '6px', whiteSpace: 'nowrap' },
  kmBarName: { color: '#c7d5ea', fontSize: '13px', fontWeight: 700 },
  kmBarRight: { display: 'flex', alignItems: 'center', gap: '16px' },
  kmBarBlock: { textAlign: 'right' },
  kmBarLabel: { color: '#6b83a6', fontSize: '9.5px', textTransform: 'uppercase', letterSpacing: '.06em' },
  kmBarValue: { color: '#7dd3fc', fontSize: '22px', fontWeight: 900, lineHeight: 1.1 },
  kmBarValueSm: { color: '#c7d5ea', fontSize: '15px', fontWeight: 800, lineHeight: 1.2 },

  hero: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap', background: '#0e1829', border: '1px solid #1e3a5f', borderRadius: '14px', padding: '16px', marginBottom: '16px' },
  heroPlate: { fontSize: '34px', fontWeight: 900, letterSpacing: '.06em', color: '#fff', background: '#1e3a5f', display: 'inline-block', padding: '4px 14px', borderRadius: '8px', margin: '4px 0 6px', wordBreak: 'break-all' },
  kpiHighlight: { border: '1px solid #0ea5e9', background: 'linear-gradient(160deg,#0f2237,#0e1829)' },
  kpiValueBig: { fontSize: '30px', fontWeight: 900, color: '#7dd3fc', lineHeight: 1.1 },

  sectionLabel: { color: '#7dd3fc', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: '10px', borderLeft: '3px solid #0ea5e9', paddingLeft: '8px' },
  tertiaryLabel: { color: '#8ba3c7', fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', margin: '12px 0 8px' },
  autoKm: { background: '#0b2b45', border: '1px dashed #1d4f74', borderRadius: '9px', padding: '9px 12px', color: '#bfe4ff', fontSize: '12px', marginTop: '4px' },
  itemCard: { background: '#0b1424', border: '1px solid #243553', borderRadius: '12px', padding: '14px', marginBottom: '12px' },
  itemHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' },
  itemNumber: { color: '#7dd3fc', fontSize: '11.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em' },

  maintCard: { background: '#0e1829', border: '1px solid #1e2d47', borderRadius: '14px', padding: '14px' },
  maintHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap', marginBottom: '10px' },
  maintDate: { color: '#6b83a6', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '.05em' },
  maintDesc: { fontSize: '16px', fontWeight: 800, color: '#e8eefc', margin: '2px 0' },
  totalBadge: { background: '#16233a', border: '1px solid #243553', color: '#e8eefc', fontWeight: 800, fontSize: '13px', padding: '6px 10px', borderRadius: '8px', whiteSpace: 'nowrap' },
  partCard: { background: '#0b1424', border: '1px solid #1a2a42', borderRadius: '10px', padding: '11px 12px' },
  partTitle: { fontSize: '14px', fontWeight: 800, color: '#dce9fb' },
  partMeta: { color: '#8ba3c7', fontSize: '12px', marginTop: '2px' },
  partDue: { color: '#7dd3fc', fontSize: '12px', marginTop: '6px' },
  partTertiary: { display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #1e2d47', color: '#8ba3c7', fontSize: '11.5px' },

  thumb: { width: '54px', height: '54px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #2a3b57', cursor: 'pointer', background: '#0b1220' },
  photoBtn: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', background: '#16233a', border: '1px dashed #2f5d8a', color: '#bfe4ff', borderRadius: '9px', padding: '10px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', width: '100%', boxSizing: 'border-box' },
  modal: { position: 'fixed', inset: 0, background: 'rgba(3,7,15,.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 100, cursor: 'zoom-out' },
  modalImg: { maxWidth: '100%', maxHeight: '100%', borderRadius: '10px', objectFit: 'contain' },
}
