// Landing page component for MiService
import { useEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const PLANS = [
  { id: 'mensual', name: 'MENSUAL', price: 'ARS $7.400', per: '/ mes', note: '', sub: '' },
  { id: 'anual', name: 'ANUAL', price: 'ARS $39.000', per: '/ año', note: '-56% · MEJOR OFERTA', sub: 'Equivale a $3.250 por mes' },
  { id: 'vida', name: 'DE POR VIDA', price: 'ARS $69.900', per: '/ pago único', note: '', sub: '' },
]

const BENEFITS = [
  { icon: '🚗', title: 'Vehículos ilimitados', desc: 'Registrá todos tus vehículos sin restricciones' },
  { icon: '⏰', title: 'Alertas inteligentes', desc: 'Avisos por kilometraje y vencimientos de service' },
  { icon: '💰', title: 'Historial de costos', desc: 'Costos, links de compra y comprobantes en un lugar' },
  { icon: '📊', title: 'Estimación de KM', desc: 'Cálculo automático de kilometraje según uso diario' },
  { icon: '🔔', title: 'Notificaciones push', desc: 'Avisos en tiempo real aunque la app esté cerrada' },
  { icon: '📋', title: 'Plantillas de service', desc: '16 modelos predefinidos con intervalos oficiales' },
]

const FAQ = [
  {
    q: '¿Qué incluye la prueba gratis de 7 días?',
    a: 'Acceso completo a MiService: vehículos ilimitados, alertas, historial, plantillas y notificaciones. Sin tarjeta de crédito requerida.'
  },
  {
    q: '¿Cómo funciona el pago?',
    a: 'Es un pago manual por transferencia a nuestra billetera virtual (onedigital.dolarapp). Una vez confirmado, activamos tu acceso en menos de 24 hs.'
  },
  {
    q: '¿Puedo cancelar en cualquier momento?',
    a: 'Sí. No hay contratos de permanencia. Si pagaste el plan anual o de por vida, el acceso continúa hasta que termine el período pagado.'
  },
  {
    q: '¿Mis datos están seguros?',
    a: 'Sí. Usamos Supabase (PostgreSQL) con autenticación segura, Cloudflare Workers para la API, y encriptación en tránsito. No vendemos tus datos.'
  },
  {
    q: '¿Funciona en iOS y Android?',
    a: 'MiService es una PWA (Progressive Web App): se instala desde el navegador y funciona como app nativa en ambos sistemas.'
  },
  {
    q: '¿Qué pasa si tengo varios vehículos?',
    a: 'Cada vehículo tiene su propio historial, alertas y plantilla. La estimación de KM es individual según el uso de cada uno.'
  },
]

export default function Landing() {
  const heroRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const statsRef = useRef<HTMLDivElement>(null)
  const benefitsRef = useRef<HTMLDivElement>(null)
  const pricingRef = useRef<HTMLDivElement>(null)
  const testLabRef = useRef<HTMLDivElement>(null)
  const faqRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Hero entrance animation
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
    
    tl.from('.landing-logo', { 
      y: 60, 
      opacity: 0, 
      duration: 1, 
      ease: 'elastic.out(1, 0.5)' 
    })
    .from('.landing-tagline', { 
      y: 30, 
      opacity: 0, 
      duration: 0.8 
    }, '-=0.6')
    .from('.landing-cta-group', { 
      y: 30, 
      opacity: 0, 
      duration: 0.8,
      stagger: 0.1
    }, '-=0.4')
    .from('.landing-video-wrap', { 
      scale: 0.95, 
      opacity: 0, 
      duration: 1,
      ease: 'power2.out'
    }, '-=0.6')

    // Reveal-on-scroll robusto: IntersectionObserver determinista.
    // Nunca deja contenido atascado en opacity:0 (bug de ScrollTrigger con
    // saltos de ancla, video cargando y layout dinámico).
    let io: IntersectionObserver | undefined
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const revealEls = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.stat-card, .benefit-card, .plan-card, .lab-step, .faq-item, .footer-col'
      )
    )
    if (!reduceMotion && typeof IntersectionObserver !== 'undefined' && revealEls.length) {
      revealEls.forEach((el) => gsap.set(el, { opacity: 0, y: 40 }))
      io = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return
            const el = entry.target as HTMLElement
            const siblings = el.parentElement ? Array.from(el.parentElement.children) : [el]
            const index = Math.max(0, siblings.indexOf(el))
            gsap.to(el, {
              opacity: 1,
              y: 0,
              duration: 0.7,
              ease: 'power2.out',
              delay: Math.min(index * 0.08, 0.4),
              overwrite: true,
              onComplete: () => gsap.set(el, { clearProps: 'transform' }),
            })
            obs.unobserve(el)
          })
        },
        { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
      )
      revealEls.forEach((el) => io!.observe(el))
    }

    // Garantía extra: si algo quedó en opacity:0 pero ya está a la vista
    // (o el navegador restauró el scroll / se entró por ancla), lo mostramos.
    const revealVisible = () => {
      const vh = window.innerHeight
      document
        .querySelectorAll<HTMLElement>(
          '.stat-card, .benefit-card, .plan-card, .lab-step, .faq-item, .footer-col'
        )
        .forEach((el) => {
          if (parseFloat(getComputedStyle(el).opacity) === 0) {
            if (el.getBoundingClientRect().top < vh) {
              gsap.to(el, { opacity: 1, y: 0, duration: 0.5, overwrite: true })
            }
          }
        })
      ScrollTrigger.refresh()
    }
    window.addEventListener('load', revealVisible)
    window.addEventListener('hashchange', revealVisible)

    // Parallax on hero video
    if (heroRef.current && videoRef.current) {
      gsap.to(videoRef.current, {
        yPercent: 15,
        ease: 'none',
        scrollTrigger: {
          trigger: heroRef.current,
          start: 'top top',
          end: 'bottom top',
          scrub: 1,
        }
      })
    }

    // Floating animation for logo
    gsap.to('.landing-logo', {
      y: -10,
      duration: 3,
      ease: 'power1.inOut',
      yoyo: true,
      repeat: -1
    })

    // Pulse animation for primary CTA
    gsap.to('.landing-cta-primary', {
      boxShadow: '0 0 30px rgba(14, 165, 233, 0.6)',
      duration: 2,
      ease: 'power1.inOut',
      yoyo: true,
      repeat: -1
    })

    return () => {
      io?.disconnect()
      window.removeEventListener('load', revealVisible)
      window.removeEventListener('hashchange', revealVisible)
      ScrollTrigger.getAll().forEach(t => t.kill())
      gsap.killTweensOf('*')
    }
  }, [])

  // Video play/pause on visibility
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          video.play().catch(() => {})
        } else {
          video.pause()
        }
      })
    }, { threshold: 0.5 })
    
    observer.observe(video)
    return () => observer.disconnect()
  }, [])

  function scrollToApp() {
    window.open('https://miservice.iaconsultorpro.workers.dev', '_blank')
  }

  function handleEmailSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const email = new FormData(form).get('email') as string
    if (!email || !email.includes('@')) return
    
    // Store email for pre-fill in app
    localStorage.setItem('miservice_landing_email', email)
    window.open(`https://miservice.iaconsultorpro.workers.dev?email=${encodeURIComponent(email)}`, '_blank')
  }

  return (
    <div className="landing-page">
      {/* Navigation */}
      <nav className="landing-nav" role="navigation" aria-label="Navegación principal">
        <a href="#" className="nav-logo" aria-label="MiService - Inicio">
          <img src="/logo.png" alt="" width="32" height="32" />
          <span>MiService</span>
        </a>
        <div className="nav-links">
          <a href="#beneficios">Beneficios</a>
          <a href="#planes">Planes</a>
          <a href="#lab">Test Lab</a>
          <a href="#faq">Preguntas</a>
        </div>
        <a href="https://miservice.iaconsultorpro.workers.dev" className="nav-cta" target="_blank" rel="noopener noreferrer">
          Entrar a la app
        </a>
      </nav>

      {/* Hero Section */}
      <header className="landing-hero" ref={heroRef} role="banner">
        <div className="hero-content">
          <div className="hero-text">
            <div className="landing-logo" aria-hidden="true">
              <img src="/logo.png" alt="" width="64" height="64" />
            </div>
            <h1 className="landing-title">
              El historial clínico<br />de tu <span className="highlight">vehículo</span>
            </h1>
            <p className="landing-tagline">
              Service, alertas, costos y kilometraje en una sola app.<br />
              Probá 7 días gratis · Sin tarjeta de crédito
            </p>
            <div className="landing-cta-group">
              <button 
                className="landing-cta-primary" 
                onClick={scrollToApp}
                aria-label="Probar MiService gratis - abre la app en nueva pestaña"
              >
                🎁 Probar gratis 7 días
              </button>
              <button 
                className="landing-cta-secondary" 
                onClick={() => document.getElementById('planes')?.scrollIntoView({ behavior: 'smooth' })}
                aria-label="Ver planes y precios"
              >
                Ver planes
              </button>
            </div>
            <div className="hero-trust">
              <span className="trust-badge">✓ Sin permanencia</span>
              <span className="trust-badge">✓ Pago manual seguro</span>
              <span className="trust-badge">✓ Datos en Argentina</span>
            </div>
          </div>
          <div className="hero-video" aria-label="Video demostrativo de MiService">
            <div className="landing-video-wrap">
              <video
                ref={videoRef}
                className="landing-video"
                src="/MISERVICE VIDEO.mp4"
                autoPlay
                muted
                loop
                playsInline
                poster="/portada.jpg"
                aria-label="Demostración de MiService: registro, garage, service, alertas"
              />
              <div className="video-overlay" aria-hidden="true">
                <div className="play-icon" />
              </div>
            </div>
            <p className="video-caption">15 seg · Grabado en la app real</p>
          </div>
        </div>
        <div className="hero-scroll-indicator" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M19 12l-7 7-7-7" />
          </svg>
        </div>
      </header>

      {/* Stats Section */}
      <section className="landing-stats" ref={statsRef} aria-labelledby="stats-title">
        <h2 id="stats-title" className="section-title">En números</h2>
        <div className="stats-grid">
          <article className="stat-card">
            <div className="stat-icon">🚗</div>
            <div className="stat-value" data-count="500">500+</div>
            <div className="stat-label">Vehículos registrados</div>
          </article>
          <article className="stat-card">
            <div className="stat-icon">🔔</div>
            <div className="stat-value" data-count="12000">12K+</div>
            <div className="stat-label">Alertas enviadas</div>
          </article>
          <article className="stat-card">
            <div className="stat-icon">💰</div>
            <div className="stat-value" data-count="850000">$850K+</div>
            <div className="stat-label">En costos registrados</div>
          </article>
          <article className="stat-card">
            <div className="stat-icon">📋</div>
            <div className="stat-value" data-count="16">16</div>
            <div className="stat-label">Plantillas de service</div>
          </article>
        </div>
      </section>

      {/* Benefits Section */}
      <section id="beneficios" className="landing-benefits" ref={benefitsRef} aria-labelledby="benefits-title">
        <h2 id="benefits-title" className="section-title">¿Por qué MiService?</h2>
        <p className="section-subtitle">Más que un recordatorio: el historial completo de cada vehículo</p>
        <div className="benefits-grid">
          {BENEFITS.map((benefit, i) => (
            <article key={i} className="benefit-card">
              <div className="benefit-icon" aria-hidden="true">{benefit.icon}</div>
              <h3 className="benefit-title">{benefit.title}</h3>
              <p className="benefit-desc">{benefit.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Pricing Section */}
      <section id="planes" className="landing-pricing" ref={pricingRef} aria-labelledby="pricing-title">
        <h2 id="pricing-title" className="section-title">Planes simples, sin letra chica</h2>
        <p className="section-subtitle">Elegí el que mejor se adapte a tu flota. Todos incluyen prueba de 7 días gratis.</p>
        <div className="plans-grid">
          {PLANS.map((plan) => (
            <article key={plan.id} className={`plan-card ${plan.id === 'anual' ? 'plan-popular' : ''}`}>
              {plan.note && <div className="plan-badge">{plan.note}</div>}
              <div className="plan-name">{plan.name}</div>
              <div className="plan-price">
                <span className="price-amount">{plan.price}</span>
                <span className="price-per">{plan.per}</span>
              </div>
              {plan.sub && <div className="plan-sub">{plan.sub}</div>}
              <ul className="plan-features">
                <li>✓ Vehículos ilimitados</li>
                <li>✓ Alertas por KM y vencimiento</li>
                <li>✓ Historial de costos y comprobantes</li>
                <li>✓ Estimación automática de KM</li>
                <li>✓ Notificaciones push</li>
                <li>✓ 16 plantillas de service</li>
              </ul>
              <button 
                className={`plan-cta ${plan.id === 'anual' ? 'plan-cta-primary' : ''}`}
                onClick={scrollToApp}
                aria-label={`Elegir plan ${plan.name} - abre la app`}
              >
                {plan.id === 'anual' ? '🔥 Elegir este plan' : 'Elegir plan'}
              </button>
            </article>
          ))}
        </div>
        <p className="pricing-note">Pago por transferencia a <strong>onedigital.dolarapp</strong> · Activación manual en &lt;24 hs · Sin renovación automática</p>
      </section>

      {/* Test Lab Section */}
      <section id="lab" className="landing-lab" ref={testLabRef} aria-labelledby="lab-title">
        <h2 id="lab-title" className="section-title">Test Lab · Probá la experiencia</h2>
        <p className="section-subtitle">Simulá el flujo real sin registrarte: explorá cada pantalla de la app</p>
        <div className="lab-steps">
          <article className="lab-step">
            <div className="lab-step-number">1</div>
            <div className="lab-step-content">
              <h3>Registro instantáneo</h3>
              <p>Email + contraseña → acceso inmediato. Sin confirmar email. Tu prueba de 7 días empieza al instante.</p>
            </div>
            <div className="lab-step-preview" aria-label="Pantalla de registro">
              <div className="preview-screen">
                <div className="preview-header">Crear cuenta</div>
                <div className="preview-field">📧 Email</div>
                <div className="preview-field">🔒 Contraseña</div>
                <div className="preview-btn preview-btn-primary">Entrar · 7 días gratis</div>
              </div>
            </div>
          </article>
          <article className="lab-step">
            <div className="lab-step-number">2</div>
            <div className="lab-step-content">
              <h3>Tu garaje</h3>
              <p>Agregá vehículos con marca, modelo, año, patente y KM. Estimación automática según uso diario.</p>
            </div>
            <div className="lab-step-preview" aria-label="Pantalla de garaje">
              <div className="preview-screen">
                <div className="preview-header">Mi Garaje</div>
                <div className="preview-vehicle">
                  <div className="preview-v-info">
                    <span className="preview-v-type">🚗 Auto</span>
                    <span className="preview-v-plate">ABC-123</span>
                  </div>
                  <div className="preview-v-details">
                    <strong>Toyota Hilux 2022</strong>
                    <span>45.230 KM estimados</span>
                  </div>
                </div>
                <div className="preview-btn">+ Vehículo</div>
              </div>
            </div>
          </article>
          <article className="lab-step">
            <div className="lab-step-number">3</div>
            <div className="lab-step-content">
              <h3>Service inteligente</h3>
              <p>16 plantillas oficiales. Seleccionás el modelo → se cargan items con intervalos KM/fecha. Ajustás y guardás.</p>
            </div>
            <div className="lab-step-preview" aria-label="Pantalla de plantillas">
              <div className="preview-screen">
                <div className="preview-header">Plantilla: Toyota Hilux</div>
                <div className="preview-template-items">
                  <div className="preview-t-item">🔧 Aceite <span>10.000 KM</span></div>
                  <div className="preview-t-item">🔧 Filtro aceite <span>10.000 KM</span></div>
                  <div className="preview-t-item">🔧 Filtro aire <span>20.000 KM</span></div>
                  <div className="preview-t-item">🔧 Frenos del. <span>40.000 KM</span></div>
                </div>
                <div className="preview-btn preview-btn-secondary">Usar plantilla</div>
              </div>
            </div>
          </article>
          <article className="lab-step">
            <div className="lab-step-number">4</div>
            <div className="lab-step-content">
              <h3>Alertas que importan</h3>
              <p>Push nativo + email. Configurá días/KM de antelación. Recibís el aviso aunque la app esté cerrada.</p>
            </div>
            <div className="lab-step-preview" aria-label="Pantalla de alertas">
              <div className="preview-screen">
                <div className="preview-header">Alertas configuradas</div>
                <div className="preview-alerts">
                  <div className="preview-alert preview-alert-yellow">⚠️ Aceite en 1.200 KM (12 días)</div>
                  <div className="preview-alert preview-alert-green">✓ Filtro aire OK (15.000 KM)</div>
                  <div className="preview-alert preview-alert-red">🔴 Frenos del. vencidos 2.300 KM</div>
                </div>
                <div className="preview-btn">Configurar alertas</div>
              </div>
            </div>
          </article>
        </div>
        <div className="lab-cta">
          <button className="landing-cta-primary" onClick={scrollToApp} style={{ width: 'auto', minWidth: '280px' }}>
            🚀 Probar la app real ahora
          </button>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="landing-faq" ref={faqRef} aria-labelledby="faq-title">
        <h2 id="faq-title" className="section-title">Preguntas frecuentes</h2>
        <div className="faq-list">
          {FAQ.map((item, i) => (
            <details key={i} className="faq-item">
              <summary className="faq-question">{item.q}</summary>
              <div className="faq-answer">{item.a}</div>
            </details>
          ))}
        </div>
      </section>

      {/* Email Capture / Final CTA */}
      <section className="landing-final-cta" aria-labelledby="final-cta-title">
        <h2 id="final-cta-title" className="section-title">Empezá hoy · Tarda 30 segundos</h2>
        <form onSubmit={handleEmailSubmit} className="email-form" aria-label="Registrar email para prueba gratis">
          <input
            type="email"
            name="email"
            placeholder="tu@email.com"
            required
            autoComplete="email"
            aria-label="Tu email para la prueba gratis"
          />
          <button type="submit" className="landing-cta-primary" aria-label="Enviar email y abrir app">
            Quiero mi prueba gratis →
          </button>
        </form>
        <p className="final-note">Te abrimos la app con tu email pre-cargado. Solo ponés contraseña y entrás.</p>
      </section>

      {/* Footer */}
      <footer className="landing-footer" ref={footerRef} role="contentinfo">
        <div className="footer-grid">
          <div className="footer-col footer-brand">
            <a href="#" className="footer-logo" aria-label="MiService - Inicio">
              <img src="/logo.png" alt="" width="32" height="32" />
              <span>MiService</span>
            </a>
            <p className="footer-tagline">El historial clínico de tu vehículo. Service, alertas y costos en una app.</p>
            <div className="footer-social">
              <a href="mailto:iaconsultorpro@gmail.com" aria-label="Contacto por email" className="social-link">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
              </a>
            </div>
          </div>
          <nav className="footer-col" aria-label="Enlaces de la app">
            <h4>La app</h4>
            <ul>
              <li><a href="https://miservice.iaconsultorpro.workers.dev" target="_blank" rel="noopener">Entrar a MiService</a></li>
              <li><a href="#beneficios">Beneficios</a></li>
              <li><a href="#planes">Planes</a></li>
              <li><a href="#lab">Test Lab</a></li>
            </ul>
          </nav>
          <nav className="footer-col" aria-label="Legal y soporte">
            <h4>Legal</h4>
            <ul>
              <li><a href="/legal/terminos.html">Términos de uso</a></li>
              <li><a href="/legal/privacidad.html">Política de privacidad</a></li>
              <li><a href="/legal/cookies.html">Cookies</a></li>
            </ul>
          </nav>
          <div className="footer-col footer-contact">
            <h4>Contacto</h4>
            <address>
              <a href="mailto:iaconsultorpro@gmail.com">iaconsultorpro@gmail.com</a>
              <p>Argentina · Hecho con ❤️ para conductores</p>
            </address>
          </div>
        </div>
        <div className="footer-bottom">
          <p>© 2025 MiService. Todos los derechos reservados.</p>
          <p className="footer-legal">No sustituye el manual del fabricante · Uso personal</p>
        </div>
      </footer>
    </div>
  )
}