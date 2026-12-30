import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { searchProducts } from './productSearch.js'
import { supabase, toSupabaseAuthIdentifier } from './supabaseClient.js'
import { getProfile, getCloudSubscription, loadCloudData, getCloudReports, checkoutCloud, deleteCloudAccount, saveCloudProduct, deleteCloudProduct, saveCloudCategory, deleteCloudCategory, setCloudSetting, setCloudPreference, setCloudPrinterSettings } from './cloudAdapter.js'
import './App.css'

const api = window.electronAPI
const PAYMENT_METHODS = ['Cash', 'Card', 'Mobile']
const EMPTY_PRODUCTS = []
const EMPTY_CATEGORIES = []
const EMPTY_CATEGORY_RECORDS = []
const DEFAULT_ACCOUNT_PREFERENCES = { imageSize: 50, fontSize: 50, toolbarSize: 50 }
const DEFAULT_PRINTER_SETTINGS = {
  enabled: false,
  printerName: '',
  paperWidth: '80mm',
  companyName: 'CashierHub',
  footerLine1: 'Thank you for choosing {company}',
  footerLine2: 'We hope to see you again soon :)',
  showDate: true,
  showOrderId: true,
  showPaymentMethod: true,
  showCashier: true,
  showItems: true,
  showTotalLb: true,
  showTotalUsd: true,
}

function Spinner({ label = 'Loading', size = 16 }) {
  return <span className="loading-indicator" role="status" aria-label={label}><span className="loading-wheel" style={{ width: size, height: size }} aria-hidden="true" />{label && <span className="sr-only">{label}</span>}</span>
}

function LoadingScreen({ label = 'Loading CashierHub…' }) {
  return <main className="desktop-required loading-screen"><div className="brand-mark">C<span>H</span></div><Spinner label={label} size={30} /><p>{label}</p></main>
}

function Icon({ name, size = 20 }) {
  const paths = {
    pos: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    orders: <><path d="M6 8h12l-1 13H7L6 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></>,
    reports: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
    products: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
    team: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 5v1" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.6V20a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L7.6 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 6.4 14H6v-2.6h.4A1.7 1.7 0 0 0 8 10.4a1.7 1.7 0 0 0-.3-1.9L7.6 8l1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 12.4 5v-.2H15V5a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 8l-.1.1a1.7 1.7 0 0 0-.3 1.9A1.7 1.7 0 0 0 21 11h.2v2.6H21a1.7 1.7 0 0 0-1.6 1.4Z" /></>,
    printer: <><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v7H6zM18 12h.01" /></>,
    search: <><circle cx="11" cy="11" r="6" /><path d="m16 16 5 5" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" /><path d="M10 21h4" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></>,
    card: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function formatMoney(value, currency) {
  if (value == null || !Number.isFinite(Number(value))) return 'Not set'
  const digits = currency === 'USD' ? 2 : 0
  const formatted = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(value))
  return currency === 'USD' ? `$${formatted}` : `LB ${formatted}`
}

function formatAccountDate(value, timeZone) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, timeZone ? { timeZone } : undefined)
}

function subscriptionIsCurrent(subscription) {
  if (!subscription || subscription.status !== 'active' || !subscription.expires_at) return false
  const now = Date.now()
  const startsAt = subscription.starts_at ? new Date(subscription.starts_at).getTime() : Number.NEGATIVE_INFINITY
  const expiresAt = new Date(subscription.expires_at).getTime()
  return startsAt <= now && expiresAt >= now
}

function getSectionTitle(section) {
  return {
    pos: 'Point of sale',
    orders: 'Orders & history',
    reports: 'Reports',
    products: 'Products',
    team: 'Team access',
    settings: 'Settings',
    printer: 'Printer',
  }[section] || 'Point of sale'
}

function LoginScreen({ onLogin, onRegister, busy, error, setError }) {
  const [signup, setSignup] = useState(false)
  const [accountType, setAccountType] = useState('company_admin')
  const [savedEmails] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('cashierhub.savedEmails') || '[]')
      return Array.isArray(stored) ? stored.filter((item) => typeof item === 'string').slice(0, 10) : []
    } catch {
      return []
    }
  })
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('cashierhub.lastEmail') || ''
    } catch {
      return ''
    }
  })
  const [fullName, setFullName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (signup) {
      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }
      const result = await onRegister({ email, password, accountType, companyName, fullName })
      if (result) {
        setNotice(accountType === 'worker'
          ? 'Worker account created. A company must invite this email, then the super admin must approve access.'
          : 'Company account created. Sign in to view your pending status while the super admin reviews the $39 yearly plan.')
        setPassword('')
        setConfirmPassword('')
      }
      return
    }
    await onLogin(email, password)
  }

  return (
    <div className="auth-page">
      <section className="auth-story">
        <div className="brand-lockup"><span className="brand-mark">C<span>H</span></span><strong>CashierHub</strong></div>
        <div className="auth-story-copy">
          <span className="auth-kicker">THE EVERYDAY POS</span>
          <h1>Good service.<br />Smooth checkout.</h1>
          <p>One simple counter for your cafe, candy shop, bar, or snack shop.</p>
        </div>
        <div className="auth-story-foot">Fast at the counter. Ready for the next order.</div>
      </section>
      <section className="auth-form-side">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-mobile-brand"><span className="brand-mark">C<span>H</span></span><strong>CashierHub</strong></div>
          <p className="eyebrow">{signup ? 'CREATE ACCOUNT' : 'WELCOME BACK'}</p>
          <h2>{signup ? 'Join CashierHub' : 'Sign in to your counter'}</h2>
          <p className="auth-description">{signup ? 'Create a company or worker account using an email address.' : 'Enter your email address and password to continue.'}</p>
          {signup && <label className="field-label">Account type<select value={accountType} onChange={(event) => setAccountType(event.target.value)}><option value="company_admin">Company administrator</option><option value="worker">Worker (free)</option></select></label>}
          {signup && <label className="field-label">Name<input value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={80} autoComplete="name" placeholder="Enter your name" /></label>}
          {signup && accountType === 'company_admin' && <label className="field-label">Company name<input value={companyName} onChange={(event) => setCompanyName(event.target.value)} required maxLength={80} /></label>}
          <label className="field-label">Email
            <input type="text" autoComplete="email" list="cashierhub-saved-emails" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <datalist id="cashierhub-saved-emails">{savedEmails.map((savedEmail) => <option key={savedEmail} value={savedEmail} />)}</datalist>
          </label>
          <label className="field-label">Password<input type="password" autoComplete={signup ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} /></label>
          {signup && <label className="field-label">Confirm password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} /></label>}
          {error && <div className="inline-alert error">{error}</div>}
          {notice && <div className="inline-alert success">{notice}</div>}
          <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy && <Spinner label="Please wait" />}<span>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</span><span>→</span></button>
          <button className="text-button auth-switch" type="button" onClick={() => { setSignup(!signup); setError(''); setNotice('') }}>
            {signup ? 'Back to sign in' : 'Create a company or worker account'}
          </button>
          {!signup && <p className="auth-note">Email/password sign in.</p>}
        </form>
      </section>
    </div>
  )
}

function App() {
  const [user, setUser] = useState(null)
  const [data, setData] = useState(null)
  const [printers, setPrinters] = useState([])
  const [printersBusy, setPrintersBusy] = useState(false)
  const [printersError, setPrintersError] = useState('')
  const [cart, setCart] = useState([])
  const [currency, setCurrency] = useState('USD')
  const [paymentMethod, setPaymentMethod] = useState('Card')
  const [section, setSection] = useState('pos')
  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loginBusy, setLoginBusy] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [authError, setAuthError] = useState('')
  const [dataReady, setDataReady] = useState(false)
  const [selectedOrganizationId, setSelectedOrganizationId] = useState('')
  const [forcedPasswordChange, setForcedPasswordChange] = useState(false)
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [renewalRequired, setRenewalRequired] = useState(false)
  const [updateStatus, setUpdateStatus] = useState({ state: 'idle' })
  const [updatePromptOpen, setUpdatePromptOpen] = useState(false)
  const [updateCheckBusy, setUpdateCheckBusy] = useState(false)
  const [pendingCheckBusy, setPendingCheckBusy] = useState(false)
  const [refreshBusy, setRefreshBusy] = useState(false)
  const [showProductForm, setShowProductForm] = useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [showCategoryForm, setShowCategoryForm] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [showPasswordForm, setShowPasswordForm] = useState(false)
  const [resetCredentials, setResetCredentials] = useState(null)
  const [accountPreferences, setAccountPreferences] = useState(DEFAULT_ACCOUNT_PREFERENCES)
  const [todayLabel] = useState(() => new Intl.DateTimeFormat('en', { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date()))
  const audioContext = useRef(null)

  useEffect(() => {
    if (!api?.onUpdateStatus) return undefined
    return api.onUpdateStatus((status) => {
      setUpdateStatus(status)
      setUpdateCheckBusy(status.state === 'checking')
      if (status.state === 'available' || status.state === 'downloading' || status.state === 'downloaded') {
        setUpdatePromptOpen(true)
      }
    })
  }, [])

  const checkForUpdate = async () => {
    if (!api?.checkForUpdates) {
      setToast('Updates are available in the installed desktop app.')
      return
    }
    setUpdateCheckBusy(true)
    try {
      const result = await api.checkForUpdates()
      setUpdateStatus(result)
      if (result.state === 'latest') {
        setToast('The application is on the latest version. There is no update yet.')
      } else if (result.state === 'available' || result.state === 'downloading' || result.state === 'downloaded') {
        setUpdatePromptOpen(true)
      } else if (result.state === 'error') {
        setToast(result.message || 'Could not check for updates.')
      }
    } catch (checkError) {
      setUpdateStatus({ state: 'error', message: checkError.message || 'Could not check for updates.' })
      setToast(checkError.message || 'Could not check for updates.')
    } finally {
      setUpdateCheckBusy(false)
    }
  }

  const installUpdate = async () => {
    const result = await api.installUpdate()
    if (!result?.ok) setToast(result?.message || 'The update is still downloading. Please try again shortly.')
  }

  const refreshApp = () => {
    setRefreshBusy(true)
    requestAnimationFrame(() => window.location.reload())
  }

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
    })
    return () => subscription.unsubscribe()
  }, [])

  const isAdmin = user?.role === 'admin'
  const isSuperAdmin = user?.cloudSession && user?.cloudRole === 'super_admin'
  const canManageProducts = !user?.cloudSession || user?.cloudRole === 'company_admin' || (isSuperAdmin && Boolean(selectedOrganizationId))
  // Treat persisted/cloud payloads as untrusted at the UI boundary. A stale or
  // malformed record must not take down the Products screen during rendering.
  const organizations = Array.isArray(data?.organizations) ? data.organizations : EMPTY_PRODUCTS
  const activeOrganizationId = user?.cloudRole === 'super_admin' ? selectedOrganizationId : user?.organizationId
  const products = useMemo(() => {
    const rows = Array.isArray(data?.products) ? data.products : EMPTY_PRODUCTS
    return isSuperAdmin ? rows.filter((product) => product.organizationId === activeOrganizationId) : rows
  }, [activeOrganizationId, data?.products, isSuperAdmin])
  const settings = data?.settings || { theme: 'light', sound: true }
  const categoryRecords = useMemo(() => {
    const rows = Array.isArray(data?.categoryRecords) ? data.categoryRecords : EMPTY_CATEGORY_RECORDS
    return isSuperAdmin ? rows.filter((record) => record.organizationId === activeOrganizationId) : rows
  }, [activeOrganizationId, data?.categoryRecords, isSuperAdmin])
  const categories = useMemo(() => {
    const rows = Array.isArray(data?.categories) ? data.categories : EMPTY_CATEGORIES
    if (!isSuperAdmin) return rows
    const visibleNames = new Set(categoryRecords.map((record) => record.name))
    return rows.filter((name) => visibleNames.has(name))
  }, [categoryRecords, data, isSuperAdmin])

  const refreshPrinters = useCallback(async () => {
    setPrintersBusy(true)
    try {
      setPrinters(await api.getPrinters())
      setPrintersError('')
    } catch (printerError) {
      setPrintersError(printerError.message || 'Could not load installed printers.')
    } finally {
      setPrintersBusy(false)
    }
  }, [])

  const filteredProducts = useMemo(() => searchProducts(products, search, category), [category, products, search])

  const cartTotal = cart.reduce((sum, item) => {
    const price = currency === 'USD' ? item.priceUsd : item.priceLb
    return sum + (Number(price) || 0) * item.quantity
  }, 0)
  const precision = currency === 'USD' ? 100 : 1
  const total = Math.round((cartTotal + Number.EPSILON) * precision) / precision

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme || 'light'
  }, [settings.theme])

  useEffect(() => {
    const imageScale = 0.72 + Number(accountPreferences.imageSize) * 0.0056
    const fontScale = 0.85 + Number(accountPreferences.fontSize) * 0.003
    const toolbarScale = 0.72 + Number(accountPreferences.toolbarSize) * 0.0056
    document.documentElement.style.setProperty('--user-image-scale', String(imageScale))
    document.documentElement.style.setProperty('--user-font-scale', String(fontScale))
    document.documentElement.style.setProperty('--user-toolbar-scale', String(toolbarScale))
  }, [accountPreferences])

  useEffect(() => {
    if (!user || !dataReady) return undefined
    if (user.cloudSession && user.organizationId) {
      supabase.from('draft_carts').upsert({
        organization_id: user.organizationId,
        user_id: user.id,
        items_json: cart.map(({ id, quantity }) => ({ id, quantity })),
        currency,
        payment_method: paymentMethod,
      }, { onConflict: 'organization_id,user_id' }).then(({ error }) => {
        if (error) setError(error.message || 'Could not save this draft.')
      })
    } else if (!user.cloudSession) {
      api.saveDraft({
        items: cart.map(({ id, quantity }) => ({ id, quantity })),
        currency,
        paymentMethod,
      }).catch((saveError) => setError(saveError.message || 'Could not save this order.'))
    }
  }, [cart, currency, dataReady, paymentMethod, user])

  useEffect(() => {
    let cancelled = false
    const restoreCloudSession = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        if (cancelled || !data.session) return
        const profile = await getProfile(data.session.user.id)
        if (profile.account_status === 'pending') {
          setUser({ id: profile.id, username: profile.display_name || profile.username || profile.email, displayName: profile.display_name || '', email: profile.email, role: profile.role === 'worker' ? 'cashier' : 'admin', cloudRole: profile.role, cloudSession: true, organizationId: profile.organization_id, accountStatus: profile.account_status })
          return
        }
        if (profile.account_status !== 'approved') return
        if (profile.role !== 'super_admin' && !subscriptionIsCurrent(await getCloudSubscription(profile))) {
          await supabase.auth.signOut()
          if (!cancelled) setRenewalRequired(true)
          return
        }
        await refreshData(profile)
        setUser({
          id: profile.id,
          username: profile.display_name || profile.username || profile.email,
          displayName: profile.display_name || '',
          email: profile.email,
          role: profile.role === 'worker' ? 'cashier' : 'admin',
          cloudRole: profile.role,
          mustChangePassword: profile.must_change_password,
          cloudSession: true,
          organizationId: profile.organization_id,
          accountStatus: profile.account_status,
        })
      } catch {
        // No usable persisted cloud session; the sign-in screen remains available.
      } finally {
        if (!cancelled) setAuthReady(true)
      }
    }
    restoreCloudSession()
    return () => {
      cancelled = true
    }
  }, [])

  async function refreshData(cloudProfile = null) {
    const result = cloudProfile ? await loadCloudData(cloudProfile) : await api.loadData()
    if (cloudProfile) {
      if (cloudProfile.role === 'super_admin') {
        for (const key of ['currency', 'theme', 'sound']) {
          const saved = localStorage.getItem(`cashierhub.superadmin.setting.${key}`)
          if (saved == null) continue
          result.settings[key] = key === 'sound' ? saved !== 'false' : saved
        }
      }
      const localPrinter = await api.getLocalPrinterSettings()
      result.settings = {
        ...result.settings,
        printer: { ...result.settings.printer, enabled: localPrinter.enabled, printerName: localPrinter.printerName },
      }
    }
    setData(result)
    if (cloudProfile?.role === 'super_admin') {
      setSelectedOrganizationId((current) => result.organizations?.some((organization) => organization.id === current)
        ? current
        : result.organizations?.[0]?.id || '')
    }
    setCurrency(result.draft.items.length ? result.draft.currency : result.settings.currency)
    setPaymentMethod(result.draft.paymentMethod)
    const preferences = { ...(result.preferences || DEFAULT_ACCOUNT_PREFERENCES) }
    if (cloudProfile && !cloudProfile.organization_id) {
      for (const key of Object.keys(DEFAULT_ACCOUNT_PREFERENCES)) {
        const saved = localStorage.getItem(`cashierhub.preference.${cloudProfile.id}.${key}`)
        if (saved != null && Number.isFinite(Number(saved))) preferences[key] = Number(saved)
      }
    }
    setAccountPreferences(preferences)
    const restoredCart = result.draft.items
      .map((saved) => {
        const product = result.products.find((entry) => entry.id === saved.id)
        return product ? { ...product, quantity: saved.quantity } : null
      })
      .filter(Boolean)
    setCart(restoredCart)
    setDataReady(true)
  }

  const handleLogin = async (email, password) => {
    setLoginBusy(true)
    setAuthError('')
    try {
      const normalizedEmail = String(email).trim().toLowerCase()
      const savedEmails = JSON.parse(localStorage.getItem('cashierhub.savedEmails') || '[]')
      const nextSavedEmails = [
        normalizedEmail,
        ...(Array.isArray(savedEmails) ? savedEmails : []).filter((savedEmail) => savedEmail !== normalizedEmail),
      ].slice(0, 10)
      localStorage.setItem('cashierhub.lastEmail', normalizedEmail)
      localStorage.setItem('cashierhub.savedEmails', JSON.stringify(nextSavedEmails))
      const authIdentifier = toSupabaseAuthIdentifier(normalizedEmail)
      const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({ email: authIdentifier, password })
      if (signInError) throw signInError
      const profile = await getProfile(authData.user.id)
      if (profile.account_status === 'pending') {
        setUser({
          id: profile.id,
          username: profile.display_name || profile.username || profile.email,
          displayName: profile.display_name || '',
          email: profile.email,
          role: profile.role === 'worker' ? 'cashier' : 'admin',
          cloudRole: profile.role,
          cloudSession: true,
          organizationId: profile.organization_id,
          accountStatus: profile.account_status,
        })
        return
      }
      if (profile.account_status !== 'approved') {
        await supabase.auth.signOut()
        setAuthError('This account is not active.')
        return
      }
      if (profile.role !== 'super_admin' && !subscriptionIsCurrent(await getCloudSubscription(profile))) {
        await supabase.auth.signOut()
        setRenewalRequired(true)
        return
      }
      const appRole = profile.role === 'worker' ? 'cashier' : 'admin'
      await refreshData(profile)
      setUser({
        id: profile.id,
        username: profile.display_name || profile.username || profile.email,
        displayName: profile.display_name || '',
        email: profile.email,
        role: appRole,
        cloudRole: profile.role,
        mustChangePassword: profile.must_change_password,
        cloudSession: true,
        organizationId: profile.organization_id,
        accountStatus: profile.account_status,
      })
      if (profile.must_change_password) setForcedPasswordChange(true)
    } catch (loginError) {
      if (loginError.locked) setRenewalRequired(true)
      const code = loginError.code || loginError.error_code
      if (code === 'email_not_confirmed' || /email not confirmed/i.test(loginError.message || '')) {
        setAuthError('Email address is not confirmed. Confirm your address in Supabase Authentication > Users, or disable email confirmation in Supabase Authentication > Providers > Email.')
      } else if (code === 'invalid_credentials' || /invalid login credentials|invalid credentials/i.test(loginError.message || '')) {
        setAuthError('Email or password is wrong.')
      } else {
        setAuthError(loginError.message || 'Could not sign in.')
      }
    } finally {
      setLoginBusy(false)
    }
  }

  const handleRegister = async ({ email, password, accountType, companyName, fullName }) => {
    setLoginBusy(true)
    setAuthError('')
    try {
      const normalizedEmail = String(email).trim().toLowerCase()
      const savedEmails = JSON.parse(localStorage.getItem('cashierhub.savedEmails') || '[]')
      const nextSavedEmails = [
        normalizedEmail,
        ...(Array.isArray(savedEmails) ? savedEmails : []).filter((savedEmail) => savedEmail !== normalizedEmail),
      ].slice(0, 10)
      localStorage.setItem('cashierhub.lastEmail', normalizedEmail)
      localStorage.setItem('cashierhub.savedEmails', JSON.stringify(nextSavedEmails))
      const { error: signUpError } = await supabase.auth.signUp({
        email: toSupabaseAuthIdentifier(normalizedEmail),
        password,
        options: {
          data: {
            account_type: accountType,
            company_name: companyName,
            username: String(fullName || '').trim(),
            display_name: String(fullName || '').trim(),
          },
        },
      })
      if (signUpError) throw signUpError
      return true
    } catch (registerError) {
      setAuthError(registerError.message || 'Could not create the account.')
      return false
    } finally {
      setLoginBusy(false)
    }
  }

  const playClick = (event) => {
    const interactive = event.target.closest('button, input[type="range"], select')
    if (!settings.sound || !interactive) return
    playInterfaceSound()
  }

  const playInterfaceSound = () => {
    if (!settings.sound) return
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) return
    if (!audioContext.current) audioContext.current = new AudioContextClass()
    const context = audioContext.current
    if (context.state === 'suspended') context.resume()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const now = context.currentTime
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(640, now)
    oscillator.frequency.exponentialRampToValueAtTime(420, now + 0.055)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.095)
  }

  const showToast = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }

  const setPersistedSetting = async (key, value) => {
    setError('')
    try {
      if (user.cloudSession && user.cloudRole === 'super_admin') {
        localStorage.setItem(`cashierhub.superadmin.setting.${key}`, String(value))
        setData((current) => ({ ...current, settings: { ...current.settings, [key]: key === 'sound' ? value !== 'false' : value } }))
        if (key === 'currency') setCurrency(value)
        return
      }
      if (user.cloudSession) {
        if (!user.organizationId) return
        await setCloudSetting(user, key, value)
        setData((current) => ({ ...current, settings: { ...current.settings, [key]: value } }))
        if (key === 'currency') setCurrency(value)
        return
      }
      const next = await api.setSetting({ key, value })
      setData((current) => ({ ...current, settings: next }))
      if (key === 'currency') setCurrency(value)
    } catch (settingError) {
      setError(settingError.message || 'Could not save setting.')
    }
  }

  const savePrinterSettings = async (printerSettings) => {
    setError('')
    try {
      let printer
      if (user.cloudSession) {
        if (user.organizationId) await setCloudPrinterSettings(user, printerSettings)
        printer = await api.setLocalPrinterSettings(printerSettings)
      } else {
        printer = await api.setPrinterSettings(printerSettings)
      }
      setData((current) => ({ ...current, settings: { ...current.settings, printer } }))
      showToast('Printer settings saved.')
      return true
    } catch (settingError) {
      setError(settingError.message || 'Could not save printer settings.')
      return false
    }
  }

  const addToCart = (product) => {
    const price = currency === 'USD' ? product.priceUsd : product.priceLb
    if (price == null) {
      showToast(`Set the ${currency === 'USD' ? 'USD' : 'LB'} price for ${product.name} first.`)
      return
    }
    const currentQuantity = cart.find((item) => item.id === product.id)?.quantity || 0
    if (product.stockTracked && currentQuantity >= product.stock) {
      showToast(`Only ${product.stock} ${product.name} available in stock.`)
      return
    }
    setCart((current) => {
      const found = current.find((item) => item.id === product.id)
      if (found) return current.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item)
      return [...current, { ...product, quantity: 1 }]
    })
  }

  const changeQuantity = (id, delta) => {
    const product = products.find((entry) => entry.id === id)
    const current = cart.find((entry) => entry.id === id)
    if (delta > 0 && current && product?.stockTracked && current.quantity >= product.stock) {
      showToast(`Only ${product.stock} ${product.name} available in stock.`)
      return
    }
    setCart((items) => items
      .map((item) => item.id === id ? { ...item, quantity: item.quantity + delta } : item)
      .filter((item) => item.quantity > 0))
  }

  const chargeOrder = async () => {
    setBusy(true)
    setError('')
    try {
      const result = user.cloudSession
        ? await checkoutCloud(user, cart.map(({ id, quantity }) => ({ id, quantity })), currency, paymentMethod, selectedOrganizationId)
        : await api.checkout({
            items: cart.map(({ id, quantity }) => ({ id, quantity })),
            currency,
            paymentMethod,
          })
      if (user.cloudSession && settings.printer?.enabled) {
        try {
          await api.printReceipt({ ...result.receipt, cashier: user.displayName || '—' }, settings.printer)
        } catch (printError) {
          result.printError = printError.message || 'The receipt could not be printed.'
        }
      }
      setCart([])
      if (user.cloudSession) {
        await refreshData(await getProfile(user.id))
      } else {
        setData((current) => ({
          ...current,
          products: result.products,
          orders: result.orders,
          reports: result.reports || current.reports,
        }))
      }
      showToast(`Order #${result.receipt.id} charged: ${formatMoney(result.receipt.total, currency)}`)
      if (result.printError) setError(`Order #${result.receipt.id} was completed, but the receipt could not be printed: ${result.printError}`)
    } catch (checkoutError) {
      setError(checkoutError.message || 'Could not complete the order.')
      try {
        if (user.cloudSession) {
          await refreshData(await getProfile(user.id))
        } else {
          const refreshed = await api.loadData()
          setData(refreshed)
        }
      } catch (refreshError) {
        setError(`${checkoutError.message} ${refreshError.message}`)
      }
    } finally {
      setBusy(false)
    }
  }

  const changeSection = (nextSection) => {
    if (nextSection === 'reports' || nextSection === 'products' || nextSection === 'team' || nextSection === 'printer' || nextSection === 'subscription') {
      if (!isAdmin && nextSection !== 'settings') return
    }
    setSection(nextSection)
    if (nextSection === 'printer' && isAdmin) refreshPrinters()
    setError('')
  }

  const saveProduct = async (product) => {
    setError('')
    try {
      if (user.cloudSession) {
        await saveCloudProduct({ ...user, organizationId: user.organizationId || selectedOrganizationId }, product)
        await refreshData(await getProfile(user.id))
        setShowProductForm(false)
        setEditingProduct(null)
        showToast(product.id ? 'Product updated.' : 'Product added.')
        return
      }
      const result = await api.saveProduct(product)
      setData((current) => ({ ...current, products: result.products, categories: result.categories, categoryRecords: result.categoryRecords, reports: result.reports }))
      setShowProductForm(false)
      setEditingProduct(null)
      showToast(product.id ? 'Product updated.' : 'Product added.')
    } catch (saveError) {
      setError(saveError.message || 'Could not save product.')
      throw saveError
    }
  }

  const saveCategory = async (categoryInput) => {
    setError('')
    try {
      if (user.cloudSession) {
        await saveCloudCategory({ ...user, organizationId: user.organizationId || selectedOrganizationId }, categoryInput.name, categoryInput.id)
        await refreshData(await getProfile(user.id))
        setCategory('All')
        setShowCategoryForm(false)
        setEditingCategory(null)
        showToast(categoryInput.id ? 'Section name updated.' : 'Section added.')
        return
      }
      const result = await api.saveCategory(categoryInput)
      setData((current) => ({ ...current, ...result }))
      setCategory('All')
      setShowCategoryForm(false)
      setEditingCategory(null)
      showToast(categoryInput.id ? 'Section name updated.' : 'Section added.')
    } catch (saveError) {
      setError(saveError.message || 'Could not save section.')
      throw saveError
    }
  }

  const removeCategory = async (record) => {
    const message = record.productCount
      ? `Delete "${record.name}"? Its ${record.productCount} product(s) will be moved to Uncategorized.`
      : `Delete "${record.name}"?`
    if (!window.confirm(message)) return
    try {
      if (user.cloudSession) {
        await deleteCloudCategory({ ...user, organizationId: user.organizationId || selectedOrganizationId }, record.id)
        await refreshData(await getProfile(user.id))
        setCategory('All')
        showToast('Section deleted.')
        return
      }
      const result = await api.deleteCategory(record.id)
      setData((current) => ({ ...current, ...result }))
      setCategory('All')
      showToast('Section deleted.')
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete section.')
    }
  }

  const changeAccountPreference = (key, value) => {
    const nextValue = Math.min(100, Math.max(0, Math.round(Number(value))))
    setAccountPreferences((current) => ({ ...current, [key]: nextValue }))
    if (user.cloudSession && user.organizationId) {
      setCloudPreference(user, key, nextValue).catch((preferenceError) => {
        setError(preferenceError.message || 'Could not save your display preference.')
      })
      return
    }
    if (user.cloudSession) {
      localStorage.setItem(`cashierhub.preference.${user.id}.${key}`, String(nextValue))
      return
    }
    api.setUserPreference({ key, value: nextValue }).catch((preferenceError) => {
      setError(preferenceError.message || 'Could not save your display preference.')
    })
  }

  const removeProduct = async (product) => {
    if (!window.confirm(`Remove "${product.name}" from the menu? Existing order history will be kept.`)) return
    try {
      if (user.cloudSession) {
        await deleteCloudProduct({ ...user, organizationId: user.organizationId || selectedOrganizationId }, product.id)
        await refreshData(await getProfile(user.id))
        showToast('Product removed from the menu.')
        return
      }
      const result = await api.deleteProduct(product.id)
      setData((current) => ({ ...current, products: result.products, reports: result.reports }))
      showToast('Product removed from the menu.')
    } catch (deleteError) {
      setError(deleteError.message || 'Could not remove product.')
    }
  }

  const archiveOrder = async (order) => {
    if (!window.confirm(`Move order #${order.id} to the archive?`)) return
    try {
      if (user.cloudSession) {
        const { error } = await supabase.rpc('archive_order', { target_order_id: order.id })
        if (error) throw error
        await refreshData(await getProfile(user.id))
        showToast(`Order #${order.id} moved to the archive.`)
        return
      }
      const result = await api.archiveOrder(order.id)
      setData((current) => ({ ...current, ...result }))
      showToast(`Order #${order.id} moved to the archive.`)
    } catch (archiveError) {
      setError(archiveError.message || 'Could not archive this order.')
    }
  }

  const deleteArchivedOrder = async (order) => {
    if (!window.confirm(`Permanently delete archived order #${order.id}? This cannot be undone.`)) return
    try {
      if (user.cloudSession) {
        const { error: deleteError } = await supabase.rpc('delete_archived_order', { target_order_id: order.id })
        if (deleteError) throw deleteError
        await refreshData(await getProfile(user.id))
        showToast(`Archived order #${order.id} permanently deleted.`)
        return
      }
      const result = await api.deleteArchivedOrder(order.id)
      setData((current) => ({ ...current, ...result }))
      showToast(`Archived order #${order.id} permanently deleted.`)
    } catch (deleteError) {
      setError(deleteError.message || 'Could not permanently delete this order.')
    }
  }

  const reviewCashier = async (id, decision, subscriptionStart, subscriptionEnd) => {
    try {
      if (user.cloudSession) {
        const { error: reviewError } = await supabase.rpc('review_account', {
          target_user_id: id,
          decision,
          starts_at: subscriptionStart || null,
          ends_at: subscriptionEnd || null,
        })
        if (reviewError) throw reviewError
        await refreshData(await getProfile(user.id))
        showToast(decision === 'approved' ? 'Account approved.' : 'Account rejected.')
        return
      }
      const users = await api.reviewCashier({ id, decision, subscriptionStart, subscriptionEnd })
      setData((current) => ({ ...current, users }))
      showToast(decision === 'approved' ? 'Cashier account approved.' : 'Cashier account rejected.')
    } catch (reviewError) {
      setError(reviewError.message || 'Could not update account request.')
    }
  }

  const deleteUser = async (id, username, role) => {
    const companyWarning = user.cloudSession && user.cloudRole === 'super_admin' && role === 'admin'
      ? ' This also deletes the company, its workers, and its cloud data.'
      : ''
    if (!window.confirm(`Delete user "${username}"?${companyWarning} This cannot be undone.`)) return
    try {
      if (user.cloudSession) {
        await deleteCloudAccount(id)
        await refreshData(await getProfile(user.id))
      } else {
        const users = await api.deleteUser(id)
        setData((current) => ({ ...current, users }))
      }
      showToast(`User "${username}" deleted.`)
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete user.')
    }
  }

  const sendPasswordReset = async (account) => {
    try {
      const { data: resetData, error: resetError } = await supabase.rpc('reset_account_password', {
        target_user_id: account.id,
      })
      if (resetError) throw resetError
      if (!resetData?.temporaryPassword) throw new Error('The password reset service returned no temporary password.')
      setResetCredentials({
        name: resetData.name || account.name || account.username || 'User',
        email: resetData.email || account.email,
        password: resetData.temporaryPassword,
      })
    } catch (resetError) {
      setError(resetError.message || 'Could not reset this account password.')
    }
  }

  const saveRecoveredPassword = async (password) => {
    const { error: passwordError } = await supabase.auth.updateUser({ password })
    if (passwordError) throw passwordError
    await supabase.auth.signOut()
    setPasswordRecovery(false)
    setAuthError('Password updated. Sign in with the new password.')
  }

  const inviteWorker = async (email) => {
    const { error: inviteError } = await supabase.rpc('invite_worker', { worker_email: email })
    if (inviteError) throw inviteError
    showToast(`Invitation recorded for ${email}. They can sign up using that email.`)
  }

  const changePassword = async (event) => {
    event.preventDefault()
    setError('')
    const form = event.currentTarget
    const formData = new FormData(form)
    const currentPassword = formData.get('currentPassword')
    const newPassword = formData.get('newPassword')
    const confirmPassword = formData.get('confirmPassword')
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }
    try {
      if (user.cloudSession) {
        const { error: passwordError } = await supabase.auth.updateUser({ password: newPassword })
        if (passwordError) throw passwordError
        const { error: profileError } = await supabase.rpc('complete_password_change')
        if (profileError) throw profileError
      } else {
        await api.changePassword({ currentPassword, newPassword })
      }
      setUser((current) => ({ ...current, mustChangePassword: false }))
      setForcedPasswordChange(false)
      setShowPasswordForm(false)
      showToast('Password updated.')
      form.reset()
    } catch (passwordError) {
      setError(passwordError.message || 'Could not update password.')
    }
  }

  const logout = async () => {
    await supabase.auth.signOut()
    await api.logout()
    setDataReady(false)
    setData(null)
    setCart([])
    setAccountPreferences(DEFAULT_ACCOUNT_PREFERENCES)
    setUser(null)
    setSection('pos')
    setForcedPasswordChange(false)
  }

  const checkPendingStatus = async () => {
    setPendingCheckBusy(true)
    try {
      const profile = await getProfile(user.id)
      if (profile.account_status !== 'approved') {
        setAuthError(profile.account_status === 'rejected' || profile.account_status === 'disabled'
          ? 'This account is not active. Contact the CashierHub administrator.'
          : 'Your account is still waiting for super-admin approval.')
        return
      }
      if (profile.role !== 'super_admin' && !subscriptionIsCurrent(await getCloudSubscription(profile))) {
        await supabase.auth.signOut()
        setRenewalRequired(true)
        return
      }
      await refreshData(profile)
      setUser({
        id: profile.id,
        username: profile.display_name || profile.username || profile.email,
        displayName: profile.display_name || '',
        email: profile.email,
        role: profile.role === 'worker' ? 'cashier' : 'admin',
        cloudRole: profile.role,
        mustChangePassword: profile.must_change_password,
        cloudSession: true,
        organizationId: profile.organization_id,
        accountStatus: profile.account_status,
      })
      setAuthError('')
      if (profile.must_change_password) setForcedPasswordChange(true)
    } catch (checkError) {
      setAuthError(checkError.message || 'Could not check account status.')
    } finally {
      setPendingCheckBusy(false)
    }
  }

  if (passwordRecovery) return <PasswordRecoveryScreen onSave={saveRecoveredPassword} />

  if (!api?.isDesktop) {
    return <main className="desktop-required"><div className="brand-mark">C<span>H</span></div><h1>Open CashierHub desktop app</h1><p>Sign-in and saved cashier data are available in the Electron app.</p></main>
  }

  if (!authReady) return <LoadingScreen />

  if (renewalRequired) {
    return (
      <main className="desktop-required">
        <div className="brand-mark">C<span>H</span></div>
        <h1>Account renewal required</h1>
        <p>To renew your account, please contact the administrator or pay the amount due.</p>
        <button className="secondary-button" onClick={() => setRenewalRequired(false)}>Back to sign in</button>
      </main>
    )
  }

  if (!user) {
    return <div onClickCapture={playClick}><LoginScreen onLogin={handleLogin} onRegister={handleRegister} busy={loginBusy} error={authError} setError={setAuthError} /></div>
  }

  if (user.cloudSession && user.accountStatus === 'pending') {
    const worker = user.cloudRole === 'worker'
    return <main className="desktop-required pending-access"><div className="brand-mark">C<span>H</span></div><p className="eyebrow">ACCOUNT REQUEST</p><h1>Waiting for approval</h1><p>{worker ? user.organizationId ? 'Your company invitation is recorded. The CashierHub super admin must approve your account before you can use the app.' : 'Your worker account is pending. A company must invite your email, then the super admin will approve access.' : 'Your company account is pending super-admin approval. The yearly company plan is $39, and approval activates your subscription.'}</p>{authError && <div className="inline-alert error">{authError}</div>}<div className="pending-actions"><button className="primary-button" onClick={checkPendingStatus} disabled={pendingCheckBusy}>{pendingCheckBusy && <Spinner label="Checking approval status" />}<span>{pendingCheckBusy ? 'Checking…' : 'Check approval status'}</span></button><button className="secondary-button" onClick={logout}>Sign out</button></div></main>
  }

  if (!dataReady) return <LoadingScreen label="Loading your CashierHub data…" />

  const navItems = [
    { id: 'pos', label: 'Point of sale', icon: 'pos' },
    { id: 'orders', label: 'Orders', icon: 'orders' },
    ...(isAdmin ? [
      { id: 'reports', label: 'Reports', icon: 'reports' },
      { id: 'products', label: 'Products', icon: 'products' },
      { id: 'team', label: 'Users', icon: 'team' },
      ...(user.cloudRole === 'company_admin' ? [{ id: 'subscription', label: 'Subscription', icon: 'settings' }] : []),
      { id: 'printer', label: 'Printer', icon: 'printer' },
    ] : []),
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ]

  return (
    <div className="app-shell" onClickCapture={playClick}>
      <aside className="sidebar">
        <div className="brand-mark">C<span>H</span></div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <button key={item.id} className={`nav-button ${section === item.id ? 'active' : ''}`} onClick={() => changeSection(item.id)} title={item.label} aria-label={item.label}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-user" title={`${user.username} — ${user.role}`}>
          <div className={`avatar ${user.role}`}>{user.role === 'admin' ? 'AD' : 'CA'}</div>
          <span>{user.role}</span>
        </div>
      </aside>

      <main className={`main-content ${section === 'pos' ? 'pos-content' : ''}`}>
        <header className="topbar">
          <div>
            <p className="eyebrow">{todayLabel}</p>
            <h1>{getSectionTitle(section)}</h1>
          </div>
          <div className="top-actions">
            {section === 'pos' && <label className="search-box"><Icon name="search" size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products (typos OK)" /></label>}
            <button className="secondary-button compact-button app-action-button" onClick={refreshApp} disabled={refreshBusy}>{refreshBusy && <Spinner label="Refreshing CashierHub" />}<span>{refreshBusy ? 'Refreshing…' : 'Refresh page'}</span></button>
            <button className="secondary-button compact-button app-action-button" onClick={checkForUpdate} disabled={updateCheckBusy}>{updateCheckBusy && <Spinner label="Checking for updates" />}<span>{updateCheckBusy ? 'Checking…' : 'Check for update'}</span></button>
            <div className="currency-switch" aria-label="Display currency">
              {['USD', 'LB'].map((choice) => <button key={choice} className={currency === choice ? 'selected' : ''} onClick={() => setPersistedSetting('currency', choice)}>{choice}</button>)}
            </div>
            <button className="icon-button" title={settings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setPersistedSetting('theme', settings.theme === 'dark' ? 'light' : 'dark')}>
              <Icon name={settings.theme === 'dark' ? 'sun' : 'moon'} size={18} />
            </button>
          </div>
        </header>

        {updatePromptOpen && <div className="modal-backdrop update-backdrop" role="presentation"><section className="modal-card update-card" role="dialog" aria-modal="true" aria-labelledby="update-title"><div className="modal-heading"><div><p className="eyebrow">CASHIERHUB UPDATE</p><h2 id="update-title">A new version is available</h2></div><button className="icon-button" onClick={() => setUpdatePromptOpen(false)} aria-label="Close update notice"><Icon name="close" size={18} /></button></div><p className="update-copy">{updateStatus.state === 'downloaded' ? `Version ${updateStatus.version || ''} is ready to install. CashierHub will restart to apply the update.` : updateStatus.state === 'downloading' ? `Version ${updateStatus.version || ''} is downloading (${updateStatus.percent || 0}%). You can keep using CashierHub.` : `Version ${updateStatus.version || ''} is available and is downloading in the background.`}</p>{updateStatus.state !== 'downloaded' && <Spinner label="Downloading update" size={22} />}<div className="pending-actions"><button className="secondary-button" onClick={() => setUpdatePromptOpen(false)}>Later</button><button className="primary-button" onClick={installUpdate} disabled={updateStatus.state !== 'downloaded'}>{updateStatus.state === 'downloaded' ? 'Restart and update' : <><Spinner label="Downloading update" />Downloading update…</>}</button></div></section></div>}

        {error && <div className="inline-alert error page-alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error"><Icon name="close" size={16} /></button></div>}

        {section === 'pos' && (
          <div className="pos-workspace">
            <section className="menu-area">
              <div className="section-heading">
                <div><p className="eyebrow">YOUR MENU</p><h2>Choose items</h2></div>
                <div className="heading-actions">
                  <span className="muted-count">{filteredProducts.length} items</span>
                  {isAdmin && canManageProducts && <button className="secondary-button compact-button" onClick={() => setSection('products')}>Manage products</button>}
                </div>
              </div>
              <div className="categories">
                {['All', ...categories].map((item) => <button key={item} className={`category ${category === item ? 'active' : ''}`} onClick={() => setCategory(item)}>{item}{item === 'All' && <span>{products.length}</span>}</button>)}
              </div>
              <section className="product-grid" aria-label="Available products">
                {filteredProducts.map((product) => {
                  const price = currency === 'USD' ? product.priceUsd : product.priceLb
                  const count = cart.find((entry) => entry.id === product.id)?.quantity || 0
                  return (
                    <button className="product-card" key={product.id} onClick={() => addToCart(product)} disabled={(product.stockTracked && product.stock < 1) || price == null} title={price == null ? `Set the ${currency} price in Products` : ''}>
                      {count > 0 && <span className="product-quantity">{count}</span>}
                      <div className="product-art" style={{ backgroundColor: product.imageUrl ? 'var(--surface-alt)' : 'var(--surface-soft)' }}>
                        {product.imageUrl ? <img src={product.imageUrl} alt="" loading="lazy" decoding="async" style={{ objectFit: product.imageFit || 'cover' }} /> : <span className="product-placeholder">{product.category?.slice(0, 1) || 'P'}</span>}
                      </div>
                      <div className="product-details"><div><h3>{product.name}</h3><p>{product.category || 'Uncategorized'} · {product.stockTracked ? `${product.stock} left` : 'Available'}</p></div><strong>{formatMoney(price, currency)}</strong></div>
                    </button>
                  )
                })}
                {filteredProducts.length === 0 && <div className="empty-state"><h3>No close matches found</h3><p>Try another product name or clear the search.</p>{search && <button className="secondary-button compact-button" onClick={() => setSearch('')}>Clear search</button>}</div>}
              </section>
            </section>

            <aside className="order-panel">
              <div className="order-header"><div><p className="eyebrow">CURRENT ORDER</p><h2>New sale</h2></div><span className="order-count">{cart.reduce((sum, item) => sum + item.quantity, 0)} items</span></div>
              <div className="order-meta"><span>Cashier</span><strong>{user.username}</strong></div>
              <div className="cart-list">
                {cart.length === 0 ? <div className="empty-cart"><span>＋</span><h3>Start an order</h3><p>Choose products from the menu.</p></div> : cart.map((item) => {
                  const price = currency === 'USD' ? item.priceUsd : item.priceLb
                  return (
                    <div className="cart-item" key={item.id}>
                      <div className="cart-thumb">{item.imageUrl ? <img src={item.imageUrl} alt="" style={{ objectFit: item.imageFit || 'cover' }} /> : <span>{item.category?.slice(0, 1) || 'P'}</span>}</div>
                      <div className="cart-info"><h3>{item.name}</h3><p>{formatMoney(price, currency)}</p></div>
                      <div className="quantity-control"><button onClick={() => changeQuantity(item.id, -1)} aria-label={`Decrease ${item.name}`}><Icon name="minus" size={13} /></button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.id, 1)} aria-label={`Increase ${item.name}`}><Icon name="plus" size={13} /></button></div>
                      <strong>{formatMoney((Number(price) || 0) * item.quantity, currency)}</strong>
                    </div>
                  )
                })}
              </div>
              <div className="order-footer">
                <button className="clear-button" onClick={() => setCart([])} disabled={!cart.length}><Icon name="trash" size={16} /> Clear order</button>
                <div className="totals"><div className="grand-total"><span>Total</span><strong>{formatMoney(total, currency)}</strong></div></div>
                <div className="payment-options">{PAYMENT_METHODS.map((method) => <button key={method} className={paymentMethod === method ? 'selected' : ''} onClick={() => setPaymentMethod(method)}>{method === 'Card' ? <Icon name="card" size={16} /> : <span className="payment-dot" />}{method}</button>)}</div>
                <button className="checkout-button" onClick={chargeOrder} disabled={!cart.length || busy || (user.cloudRole === 'super_admin' && !selectedOrganizationId)}>{busy && <Spinner label="Processing order" />}<span>{busy ? 'Processing…' : `Charge ${formatMoney(total, currency)}`}</span><span>→</span></button>
              </div>
            </aside>
          </div>
        )}

        {section === 'orders' && <OrdersView orders={data?.orders || []} archivedOrders={data?.archivedOrders || []} isAdmin={isAdmin} onArchive={archiveOrder} onDeleteArchived={deleteArchivedOrder} />}
        {section === 'reports' && isAdmin && <ReportsView reports={data?.reports} orders={data?.orders || []} profile={user} isCloud={!!user.cloudSession} />}
        {section === 'products' && isAdmin && (canManageProducts
          ? <ProductsView products={products} categories={categoryRecords} organizations={isSuperAdmin ? organizations : []} selectedOrganizationId={selectedOrganizationId} onSelectOrganization={(id) => { setSelectedOrganizationId(id); setCategory('All') }} onAdd={() => { setEditingProduct(null); setShowProductForm(true) }} onEdit={(product) => { setEditingProduct(product); setShowProductForm(true) }} onDelete={removeProduct} onAddCategory={() => { setEditingCategory(null); setShowCategoryForm(true) }} onEditCategory={(record) => { setEditingCategory(record); setShowCategoryForm(true) }} onDeleteCategory={removeCategory} />
          : <section className="page-section"><div className="section-heading"><div><p className="eyebrow">MENU MANAGEMENT</p><h2>Products & inventory</h2></div></div><div className="content-card"><h3>Choose a company account to manage products</h3><p className="muted-copy">Products belong to a company. Sign in with that company’s administrator account to add, edit, and remove products.</p></div></section>)}
        {section === 'team' && isAdmin && <TeamView users={data?.users || []} onReview={reviewCashier} onDelete={deleteUser} onInvite={inviteWorker} onResetPassword={sendPasswordReset} canInvite={user.cloudRole === 'company_admin'} superAdmin={user.cloudRole === 'super_admin'} protectedUserId={user.id} />}
        {section === 'subscription' && user.cloudRole === 'company_admin' && <SubscriptionView subscription={data?.subscription} />}
        {section === 'settings' && <SettingsView settings={settings} user={user} preferences={accountPreferences} onPreference={changeAccountPreference} onSetting={setPersistedSetting} onPasswordChange={() => setShowPasswordForm(true)} onLogout={logout} onInteract={playInterfaceSound} />}
        {section === 'printer' && isAdmin && <PrinterView settings={settings.printer || DEFAULT_PRINTER_SETTINGS} printers={printers} printersBusy={printersBusy} printersError={printersError} onRefresh={refreshPrinters} onSave={savePrinterSettings} />}
      </main>

      {showProductForm && <ProductForm product={editingProduct} categories={categories} isCloud={!!user.cloudSession} onClose={() => { setShowProductForm(false); setEditingProduct(null) }} onSave={saveProduct} />}
      {showCategoryForm && <CategoryForm category={editingCategory} onClose={() => { setShowCategoryForm(false); setEditingCategory(null) }} onSave={saveCategory} />}
      {showPasswordForm && <PasswordForm forced={forcedPasswordChange} error={error} onClose={() => setShowPasswordForm(false)} onSubmit={changePassword} />}
      {forcedPasswordChange && !showPasswordForm && <PasswordForm forced error={error} onClose={() => {}} onSubmit={changePassword} />}
      {resetCredentials && <TemporaryPasswordModal credentials={resetCredentials} onClose={() => setResetCredentials(null)} />}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
    </div>
  )
}

function OrdersView({ orders, archivedOrders, isAdmin, onArchive, onDeleteArchived }) {
  const [showArchive, setShowArchive] = useState(false)
  const visibleOrders = showArchive ? archivedOrders : orders

  return (
    <section className="page-section">
      <div className="section-heading">
        <div><p className="eyebrow">SALES RECORD</p><h2>{showArchive ? 'Order archive' : 'Recent orders'}</h2></div>
        <div className="heading-actions">
          <div className="orders-view-toggle">
            <button className={!showArchive ? 'selected' : ''} onClick={() => setShowArchive(false)}>Recent orders</button>
            <button className={showArchive ? 'selected' : ''} onClick={() => setShowArchive(true)}>Archive</button>
          </div>
          <span className="muted-count">{visibleOrders.length} {showArchive ? 'archived' : 'completed'}</span>
        </div>
      </div>
      <div className="table-card">
        {visibleOrders.length === 0 ? <div className="empty-state"><h3>{showArchive ? 'Archive is empty' : 'No completed orders yet'}</h3><p>{showArchive ? 'Orders you archive will stay here until permanently deleted.' : 'Charged sales will appear here.'}</p></div> : (
          <div className="table-scroll"><table><thead><tr><th>ORDER</th><th>ITEMS</th><th>CASHIER</th><th>PAYMENT</th><th>DATE</th><th className="align-right">TOTAL</th><th className="align-right">ACTION</th></tr></thead><tbody>
            {visibleOrders.map((order) => <tr key={order.id}><td className="order-number">#{order.id}</td><td className="order-items-cell">{order.items || `${order.lineCount} items`}</td><td>{order.cashier || '—'}</td><td><span className="status-pill">{order.paymentMethod}</span></td><td>{new Date(`${order.createdAt.replace(' ', 'T')}Z`).toLocaleString()}</td><td className="align-right bold-cell">{formatMoney(order.total, order.currency)}</td><td className="align-right">{showArchive ? (isAdmin && <button className="table-action danger-action" onClick={() => onDeleteArchived(order)}>Delete permanently</button>) : <button className="table-action danger-action" onClick={() => onArchive(order)}>Archive</button>}</td></tr>)}
          </tbody></table></div>
        )}
      </div>
      {showArchive && !isAdmin && <p className="page-footnote">Only an administrator can permanently delete archived orders.</p>}
    </section>
  )
}

function ReportsView({ reports, orders, profile, isCloud }) {
  const [selectedDate, setSelectedDate] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const [period, setPeriod] = useState('day')
  const [chartCurrency, setChartCurrency] = useState('USD')
  const [reportData, setReportData] = useState(reports)
  const [reportError, setReportError] = useState('')

  useEffect(() => {
    let active = true
    // Start the request as a separate statement. A leading `(` after
    // `let active = true` gets parsed as a call on the boolean value.
    const reportRequest = isCloud
      ? getCloudReports(profile, selectedDate, period)
      : api.getReports({ date: selectedDate, period })
    reportRequest.then((result) => {
        if (!active) return
        setReportData(result)
        setReportError('')
      })
      .catch((error) => { if (active) setReportError(error.message || 'Could not load this report.') })
    return () => { active = false }
  }, [isCloud, period, profile, reports, selectedDate])

  const report = reportData || reports || {}
  const allSales = report.sales || []
  const todaySales = report.today || []
  const summary = report.summary || { orders: 0, itemCount: 0, byCurrency: [], items: [] }
  const totalOrders = allSales.reduce((sum, item) => sum + item.orders, 0)
  const selectedDateLabel = new Date(`${selectedDate}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  return (
    <section className="page-section">
      <div className="section-heading"><div><p className="eyebrow">BUSINESS OVERVIEW</p><h2>Sales reports</h2></div></div>
      {reportError && <div className="inline-alert error report-alert">{reportError}</div>}
      <div className="metric-grid">
        <article className="metric-card"><span>Completed orders</span><strong>{totalOrders}</strong><small>All recorded sales</small></article>
        <article className="metric-card"><span>Products in menu</span><strong>{report.inventory?.products || 0}</strong><small>{report.inventory?.stock || 0} tracked units in stock</small></article>
        <article className="metric-card"><span>Today's orders</span><strong>{todaySales.reduce((sum, item) => sum + item.orders, 0)}</strong><small>Since local midnight</small></article>
      </div>
      <div className="report-summary-heading"><div><p className="eyebrow">DAILY SUMMARY</p><h3>{selectedDateLabel}</h3></div><span>Totals exclude archived orders</span></div>
      <div className="daily-summary-grid">
        <article className="metric-card"><span>Orders</span><strong>{summary.orders}</strong><small>Completed on this day</small></article>
        <article className="metric-card"><span>Items sold</span><strong>{summary.itemCount}</strong><small>Total units across all orders</small></article>
        {['USD', 'LB'].map((code) => {
          const currencySales = summary.byCurrency.find((entry) => entry.currency === code)
          return <article className="metric-card" key={code}><span>Sales in {code}</span><strong>{formatMoney(currencySales?.total || 0, code)}</strong><small>{currencySales?.orders || 0} orders</small></article>
        })}
      </div>
      <article className="content-card sales-chart-card">
        <div className="report-panel-heading">
          <div><h3>Sales trends</h3><p>Daily, weekly, or monthly sales through the selected date.</p></div>
          <div className="report-controls">
            <div className="report-period-toggle" aria-label="Chart period">
              {[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(([value, label]) => <button key={value} className={period === value ? 'selected' : ''} onClick={() => setPeriod(value)}>{label}</button>)}
            </div>
            <label className="report-date-label">Summary day<input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} /></label>
            <div className="currency-switch report-currency-toggle" aria-label="Chart currency">
              {['USD', 'LB'].map((code) => <button key={code} className={chartCurrency === code ? 'selected' : ''} onClick={() => setChartCurrency(code)}>{code}</button>)}
            </div>
          </div>
        </div>
        <SalesChart points={report.chart?.points || []} currency={chartCurrency} period={period} />
      </article>
      <div className="report-grid report-detail-grid">
        <article className="content-card daily-items-card">
          <div className="report-panel-heading"><div><h3>Items sold on {selectedDateLabel}</h3><p>Quantity and sales value for each product.</p></div><span className="soft-count">{summary.items.length} products</span></div>
          {summary.items.length === 0 ? <p className="muted-copy">No completed sales for this date.</p> : (
            <div className="table-scroll"><table><thead><tr><th>PRODUCT</th><th>QTY SOLD</th><th className="align-right">USD SALES</th><th className="align-right">LB SALES</th></tr></thead><tbody>
              {summary.items.map((item) => <tr key={`${item.id}-${item.name}`}><td className="bold-cell">{item.name}</td><td>{item.quantity}</td><td className="align-right">{formatMoney(item.sales.USD, 'USD')}</td><td className="align-right">{formatMoney(item.sales.LB, 'LB')}</td></tr>)}
            </tbody></table></div>
          )}
        </article>
        <article className="content-card"><h3>Sales by currency</h3>{['USD', 'LB'].map((code) => {
          const all = allSales.find((entry) => entry.currency === code)
          const today = todaySales.find((entry) => entry.currency === code)
          return <div className="currency-report" key={code}><div><span className="currency-badge">{code}</span><strong>{formatMoney(all?.total || 0, code)}</strong></div><p>{all?.orders || 0} total orders · {formatMoney(today?.total || 0, code)} today</p></div>
        })}</article>
      </div>
      <div className="report-grid report-activity-grid">
        <article className="content-card"><h3>Recent activity</h3><div className="activity-list">{orders.slice(0, 5).map((order) => <div className="activity-row" key={order.id}><span className="activity-mark"><Icon name="orders" size={16} /></span><div><strong>Order #{order.id}</strong><p>{order.cashier || 'Cashier'} · {new Date(`${order.createdAt.replace(' ', 'T')}Z`).toLocaleDateString()}</p></div><b>{formatMoney(order.total, order.currency)}</b></div>)}{orders.length === 0 && <p className="muted-copy">No sales recorded yet.</p>}</div></article>
      </div>
    </section>
  )
}

function SalesChart({ points, currency, period }) {
  const width = 760
  const height = 230
  const left = 44
  const right = 12
  const top = 14
  const baseline = 178
  const plotWidth = width - left - right
  const values = points.map((point) => point.sales[currency] || 0)
  const max = Math.max(1, ...values)
  const slotWidth = points.length ? plotWidth / points.length : plotWidth
  const barWidth = Math.min(44, slotWidth * 0.52)

  return (
    <div className="sales-chart-wrap">
      <div className="sales-chart-total"><strong>{formatMoney(values.reduce((sum, value) => sum + value, 0), currency)}</strong><span>Selected range</span></div>
      <svg className="sales-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${period} sales in ${currency}`}>
        {[0, 0.5, 1].map((fraction) => {
          const y = top + (baseline - top) * fraction
          return <line key={fraction} x1={left} x2={width - right} y1={y} y2={y} stroke="var(--line)" strokeDasharray={fraction === 1 ? undefined : '3 5'} />
        })}
        {points.map((point, index) => {
          const value = point.sales[currency] || 0
          const barHeight = (value / max) * (baseline - top)
          const x = left + slotWidth * index + (slotWidth - barWidth) / 2
          const y = baseline - barHeight
          return (
            <g key={point.date}>
              <rect x={x} y={y} width={barWidth} height={barHeight} rx="4" fill="var(--green)" opacity={value ? 0.9 : 0.14}>
                <title>{point.label}: {formatMoney(value, currency)}</title>
              </rect>
              <text x={left + slotWidth * index + slotWidth / 2} y="202" textAnchor="middle" fill="var(--muted)">{point.label}</text>
            </g>
          )
        })}
      </svg>
      {values.every((value) => value === 0) && <p className="chart-empty">No sales in this range.</p>}
    </div>
  )
}

function ProductsView({ products, categories, organizations = [], selectedOrganizationId, onSelectOrganization, onAdd, onEdit, onDelete, onAddCategory, onEditCategory, onDeleteCategory }) {
  const productRows = Array.isArray(products) ? products : []
  const categoryRows = Array.isArray(categories) ? categories.filter((record) => record && typeof record.name === 'string') : []
  return (
    <section className="page-section">
      <div className="section-heading"><div><p className="eyebrow">MENU MANAGEMENT</p><h2>Products & inventory</h2>{organizations.length > 0 && <label className="field-label">Company<select value={selectedOrganizationId || ''} onChange={(event) => onSelectOrganization(event.target.value)}>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>}</div><div className="heading-actions"><button className="secondary-button compact-button" onClick={onAddCategory} disabled={!selectedOrganizationId && organizations.length > 0}><Icon name="plus" size={16} /> Add section</button><button className="primary-button compact-button" onClick={onAdd} disabled={!selectedOrganizationId && organizations.length > 0}><Icon name="plus" size={17} /> Add product</button></div></div>
      <div className="table-card">
        {productRows.length === 0 ? <div className="empty-state"><h3>Your menu is empty</h3><p>Add products to start taking orders.</p><button className="primary-button compact-button" onClick={onAdd}>Add first product</button></div> : <div className="table-scroll"><table><thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>USD PRICE</th><th>LB PRICE</th><th>STOCK</th><th className="align-right">ACTIONS</th></tr></thead><tbody>
          {productRows.map((product) => <tr key={product.id}><td><div className="product-table-name"><span className="mini-product-image">{product.imageUrl ? <img src={product.imageUrl} alt="" style={{ objectFit: product.imageFit || 'cover' }} /> : String(product.category || 'P').slice(0, 1)}</span><strong>{product.name || 'Unnamed product'}</strong></div></td><td>{product.category || 'Uncategorized'}</td><td>{formatMoney(product.priceUsd, 'USD')}</td><td>{formatMoney(product.priceLb, 'LB')}</td><td>{product.stockTracked ? <span className={product.stock < 6 ? 'stock-low' : ''}>{product.stock}</span> : <span className="muted-copy">Not tracked</span>}</td><td className="align-right"><button className="table-action" onClick={() => onEdit(product)}>Edit</button><button className="table-action danger-action" onClick={() => onDelete(product)}>Remove</button></td></tr>)}
        </tbody></table></div>}
      </div>
      <div className="content-card category-management">
        <div className="subsection-heading"><div><h3>Menu sections</h3><p>Group products into sections such as coffee, candy, or bar.</p></div><span className="soft-count">{categoryRows.length}</span></div>
        {categoryRows.length === 0 ? <p className="muted-copy">No sections yet. Add one to organize your products.</p> : <div className="category-list">{categoryRows.map((record) => <div className="category-row" key={record.id}><div className="category-symbol">{record.name.slice(0, 1).toUpperCase()}</div><div className="category-row-name"><strong>{record.name}</strong><span>{record.productCount} product{record.productCount === 1 ? '' : 's'}</span></div><button className="table-action" onClick={() => onEditCategory(record)}>Rename</button><button className="table-action danger-action" onClick={() => onDeleteCategory(record)}>Delete</button></div>)}</div>}
      </div>
      <p className="page-footnote">Leave stock quantity empty for unlimited stock. Enter a whole number to track inventory and reduce it as orders are completed. Changing or removing a product won't alter completed order history.</p>
    </section>
  )
}

function SubscriptionView({ subscription }) {
  const expiresAt = subscription?.expires_at
  const isExpired = expiresAt ? subscriptionHasExpired(subscription) : false
  const status = isExpired ? 'Expired' : subscription?.status || 'Waiting for approval'
  return (
    <section className="page-section">
      <div className="section-heading">
        <div><p className="eyebrow">YEARLY COMPANY PLAN</p><h2>CashierHub subscription</h2></div>
        <span className="muted-count">$39 / year</span>
      </div>
      <div className="content-card">
        <h3>Subscription status: {status}</h3>
        {subscription?.starts_at && <p><strong>Started:</strong> {formatAccountDate(subscription.starts_at, 'UTC')}</p>}
        {expiresAt && <p><strong>Access until:</strong> {formatAccountDate(expiresAt, 'UTC')}</p>}
        {!expiresAt && <p>Your paid subscription period will appear here after the Admin accepts your account.</p>}
        <h3>Fast. Simple. Ready for the counter.</h3>
        <ul>
          <li>Fast cashier workflow</li>
          <li>Easy-to-use point of sale</li>
          <li>Company account management</li>
          <li>Free worker accounts invited to your company</li>
        </ul>
        <p><strong>Subscription activation:</strong> contact Khaled Jammal.</p>
        <p>Email: <a href="mailto:khaledjammal2020@gmail.com">khaledjammal2020@gmail.com</a></p>
        <p>Phone: <a href="tel:+96170975519">+961 70 975 519</a></p>
      </div>
    </section>
  )
}

function subscriptionHasExpired(subscription) {
  return new Date(subscription.expires_at).getTime() < Date.now()
}

function TeamView({ users, onReview, onDelete, onInvite, onResetPassword, canInvite, superAdmin, protectedUserId }) {
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteError, setInviteError] = useState('')
  const [approvalDates, setApprovalDates] = useState({})
  const pending = users.filter((entry) => entry.status === 'pending')
  const active = users.filter((entry) => entry.status === 'approved')
  const toDateInput = (date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  const defaultApprovalDates = (id) => {
    const existing = approvalDates[id]
    if (existing) return existing
    const start = new Date()
    const end = new Date(start)
    end.setFullYear(end.getFullYear() + 1)
    return { start: toDateInput(start), end: toDateInput(end) }
  }
  const setApprovalDate = (id, key, value) => {
    setApprovalDates((current) => ({
      ...current,
      [id]: { ...defaultApprovalDates(id), ...current[id], [key]: value },
    }))
  }
  const approve = (account) => {
    const dates = defaultApprovalDates(account.id)
    onReview(account.id, 'approved', dates.start, dates.end)
  }
  const submitInvite = async (event) => {
    event.preventDefault()
    setInviteError('')
    try {
      await onInvite(inviteEmail)
      setInviteEmail('')
    } catch (error) {
      setInviteError(error.message || 'Could not invite this worker.')
    }
  }
  return (
    <section className="page-section">
      <div className="section-heading"><div><p className="eyebrow">{superAdmin ? 'APPLICATION SUPER ADMIN' : 'USER MANAGEMENT'}</p><h2>{superAdmin ? 'Super admin dashboard' : 'Users'}</h2></div><span className="muted-count">{pending.length} awaiting review</span></div>
      {canInvite && <div className="content-card"><h3>Invite a worker</h3><p>Worker accounts are free and remain pending until invited.</p><form onSubmit={submitInvite}><label className="field-label">Worker email<input type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} required /></label>{inviteError && <div className="inline-alert error">{inviteError}</div>}<button className="primary-button compact-button" type="submit">Invite worker</button></form></div>}
      {superAdmin && <div className="content-card">
        <h3>Access requests</h3>
        {pending.length === 0 ? <p className="muted-copy">No pending account requests.</p> : <div className="request-list">{pending.map((account) => {
          const companyRequest = account.role === 'admin'
          const linkedWorkerRequest = account.role === 'cashier' && Boolean(account.organizationId)
          const dates = companyRequest ? defaultApprovalDates(account.id) : null
          return (
            <div className="request-row" key={account.id}>
              <div className="request-avatar">{account.username.slice(0, 1).toUpperCase()}</div>
              <div className="request-person"><strong>{account.username}</strong><span>{companyRequest ? 'Company administrator · $39 yearly plan' : linkedWorkerRequest ? 'Worker invited by a company · waiting for super-admin approval' : 'New worker account · not linked to a company yet'} · requested {new Date(`${account.createdAt.replace(' ', 'T')}Z`).toLocaleDateString()}</span></div>
              {companyRequest && <><label className="field-label">Start date<input type="date" value={dates.start} onChange={(event) => setApprovalDate(account.id, 'start', event.target.value)} /></label><label className="field-label">End date<input type="date" value={dates.end} onChange={(event) => setApprovalDate(account.id, 'end', event.target.value)} /></label><button className="approve-button" onClick={() => approve(account)}><Icon name="check" size={15} /> Accept</button><button className="reject-button" onClick={() => onReview(account.id, 'rejected')}><Icon name="close" size={15} /> Reject</button></>}
              {linkedWorkerRequest && <button className="approve-button" onClick={() => onReview(account.id, 'approved')}><Icon name="check" size={15} /> Accept worker</button>}
            </div>
          )
        })}</div>}
      </div>}
      {superAdmin && <div className="content-card staff-card"><h3>Approved users <span className="soft-count">{active.length}</span></h3>{active.length ? active.map((account) => <div className="staff-row" key={account.id}><div className="request-avatar">{(account.name && account.name !== '—' ? account.name : account.username).slice(0, 1).toUpperCase()}</div><div className="request-person"><strong>{account.name || '—'}</strong><span>{account.role === 'admin' ? account.companyName || 'Company administrator' : 'Cashier/worker'}{account.subscriptionEndsAt ? ` · Access until ${formatAccountDate(account.subscriptionEndsAt, 'UTC')}` : ''}</span></div><span className="status-pill approved-pill">{account.subscriptionStatus || 'Active'}</span>{account.id !== protectedUserId && account.role !== 'super_admin' && <button className="table-action danger-action" onClick={() => onDelete(account.id, account.name || account.username, account.role)}>Delete</button>}</div>) : <p className="muted-copy">No users approved yet.</p>}</div>}
      <div className="content-card staff-card">
        <h3>{superAdmin ? 'All users' : 'Invited users'} <span className="soft-count">{(superAdmin ? users.filter((account) => account.id !== protectedUserId) : users.filter((account) => account.role === 'cashier')).length}</span></h3>
        {(superAdmin ? users.filter((account) => account.id !== protectedUserId) : users.filter((account) => account.role === 'cashier')).map((account) => (
          <div className="staff-row" key={`all-${account.id}`}>
            <div className="request-avatar">{(account.name && account.name !== '—' ? account.name : account.username).slice(0, 1).toUpperCase()}</div>
            <div className="request-person">
              <strong>{superAdmin ? account.name || '—' : account.name || account.username}</strong>
              {superAdmin ? <><span>Name: {account.name || '—'} · Username: {account.username || '—'}</span><span>Email: {account.email || '—'} · Role: {account.role === 'admin' ? 'Company admin' : account.role === 'cashier' ? 'Worker' : 'Super admin'}</span><span>Created: {formatAccountDate(account.createdAt)}{account.companyName ? ` · Company: ${account.companyName}` : ''}</span>{account.subscriptionEndsAt && <span>Subscription: {account.subscriptionStatus} · Until {formatAccountDate(account.subscriptionEndsAt, 'UTC')}</span>}</> : <span>{account.role === 'admin' ? `Company administrator${account.companyName ? ` · ${account.companyName}` : ''}` : 'Worker'}</span>}
            </div>
            <span className="status-pill">{account.status}</span>
            {superAdmin && account.email && account.email !== '—' && <button className="table-action" onClick={() => onResetPassword(account)}>Reset password</button>}
            <button className="table-action danger-action" onClick={() => onDelete(account.id, account.name || account.username, account.role)}>Delete</button>
          </div>
        ))}
      </div>
    </section>
  )
}

function SizePreference({ label, description, value, onChange, onInteract }) {
  return (
    <label className="size-preference">
      <span className="size-preference-heading"><strong>{label}</strong><output>{value}%</output></span>
      <span className="size-preference-description">{description}</span>
      <input type="range" min="0" max="100" step="1" value={value} onChange={(event) => onChange(Number(event.target.value))} onPointerDown={onInteract} onKeyDown={onInteract} aria-label={label} />
      <span className="range-labels"><span>Smaller</span><span>Default</span><span>Bigger</span></span>
    </label>
  )
}

function SettingsView({ settings, user, preferences, onPreference, onSetting, onPasswordChange, onLogout, onInteract }) {
  return (
    <section className="page-section settings-page">
      <div className="section-heading"><div><p className="eyebrow">PREFERENCES</p><h2>App settings</h2></div></div>
      <article className="content-card settings-card">
        <h3>Display sizes</h3><p>Adjust your workspace. These choices are saved to your account only.</p>
        <div className="size-preference-grid">
          <SizePreference label="Product images" description="Change the size of product photos in their frames." value={preferences.imageSize} onChange={(value) => onPreference('imageSize', value)} onInteract={onInteract} />
          <SizePreference label="Font size" description="Make labels and text smaller or larger." value={preferences.fontSize} onChange={(value) => onPreference('fontSize', value)} onInteract={onInteract} />
          <SizePreference label="Toolbar size" description="Resize the navigation toolbar and its controls." value={preferences.toolbarSize} onChange={(value) => onPreference('toolbarSize', value)} onInteract={onInteract} />
        </div>
      </article>
      <article className="content-card settings-card">
        <h3>Appearance</h3><p>Choose a comfortable look for your counter.</p>
        <div className="settings-options"><button className={settings.theme === 'light' ? 'setting-choice selected' : 'setting-choice'} onClick={() => onSetting('theme', 'light')}><Icon name="sun" /> Light</button><button className={settings.theme === 'dark' ? 'setting-choice selected' : 'setting-choice'} onClick={() => onSetting('theme', 'dark')}><Icon name="moon" /> Dark</button></div>
      </article>
      <article className="content-card settings-card">
        <h3>Currency and sound</h3><p>Currency is a display preference. Product prices are entered separately in USD and LB.</p>
        <div className="setting-line"><div><strong>Display currency</strong><span>Choose which price column to use at checkout.</span></div><div className="currency-switch"><button className={settings.currency === 'USD' ? 'selected' : ''} onClick={() => onSetting('currency', 'USD')}>USD</button><button className={settings.currency === 'LB' ? 'selected' : ''} onClick={() => onSetting('currency', 'LB')}>LB</button></div></div>
        <div className="setting-line"><div><strong>Soft click sounds</strong><span>Play a subtle sound for buttons and resizable controls.</span></div><button className={`toggle ${settings.sound ? 'on' : ''}`} onClick={() => onSetting('sound', settings.sound ? 'false' : 'true')} onPointerDown={settings.sound ? onInteract : undefined} aria-label="Toggle click sounds"><span /></button></div>
      </article>
      <article className="content-card settings-card account-settings">
        <h3>Account</h3><div className="account-info"><div className={`avatar ${user.role}`}>{user.role === 'admin' ? 'AD' : 'CA'}</div><div><strong>{user.username}</strong><span>{user.role === 'admin' ? 'Administrator' : 'Cashier'}</span></div></div>
        <div className="account-buttons"><button className="secondary-button" onClick={onPasswordChange}>Change password</button><button className="secondary-button logout-button" onClick={onLogout}><Icon name="logout" size={16} /> Sign out</button></div>
      </article>
    </section>
  )
}

function PrinterView({ settings, printers, printersBusy, printersError, onRefresh, onSave }) {
  const [draft, setDraft] = useState(settings)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testError, setTestError] = useState('')
  const [testNotice, setTestNotice] = useState('')
  const selectedPrinterAvailable = printers.some((printer) => printer.name === draft.printerName)
  const selectedPrinter = printers.find((printer) => printer.name === draft.printerName)

  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    const saved = await onSave(draft)
    setSaving(false)
    if (saved) setTestNotice('')
  }
  const testPrint = async () => {
    setTesting(true)
    setTestError('')
    setTestNotice('')
    try {
      const saved = await onSave(draft)
      if (!saved) return
      await api.testPrinter(draft)
      setTestNotice('Test receipt sent to the printer.')
    } catch (printerError) {
      setTestError(printerError.message || 'Could not print the test receipt.')
    } finally {
      setTesting(false)
    }
  }
  const footerLine1 = draft.footerLine1.replace(/\{company\}/g, draft.companyName || 'Company name')

  return (
    <section className="page-section settings-page printer-page">
      <div className="section-heading"><div><p className="eyebrow">RECEIPTS</p><h2>Printer setup</h2></div></div>
      <article className="content-card settings-card">
        <h3>Printer connection</h3>
        <p>Choose a printer installed on this computer. Connecting a printer is optional; checkout continues normally when automatic printing is off.</p>
        <div className="printer-connection-row">
          <label className="printer-field"><span>Available printers</span>
            <select value={draft.printerName} onChange={(event) => {
              const printerName = event.target.value
              setDraft((current) => ({ ...current, printerName, enabled: printerName ? current.enabled : false }))
            }}>
              <option value="">No printer selected</option>
              {draft.printerName && !selectedPrinterAvailable && <option value={draft.printerName}>{draft.printerName} (unavailable)</option>}
              {printers.map((printer) => <option key={printer.name} value={printer.name}>{printer.displayName || printer.name}{printer.isDefault ? ' (default)' : ''}</option>)}
            </select>
          </label>
          <button className="secondary-button printer-refresh" type="button" onClick={onRefresh} disabled={printersBusy}>{printersBusy && <Spinner label="Checking printers" />}<span>{printersBusy ? 'Checking…' : 'Refresh printers'}</span></button>
        </div>
        <div className={`printer-status ${selectedPrinterAvailable ? 'available' : 'unavailable'}`}>
          <span className="printer-status-dot" />
          {printersBusy ? <><Spinner label="Checking installed printers" />Checking installed printers…</> : selectedPrinterAvailable ? `Available to Windows: ${selectedPrinter.displayName || selectedPrinter.name}` : 'No selected printer is currently available.'}
        </div>
        {printersError && <div className="inline-alert error">{printersError}</div>}
        <div className="setting-line printer-auto-setting">
          <div><strong>Automatically print receipts</strong><span>Print each completed sale without opening a print dialog.</span></div>
          <button
            className={`toggle ${draft.enabled ? 'on' : ''}`}
            type="button"
            role="switch"
            aria-checked={draft.enabled}
            aria-label="Automatically print receipts"
            disabled={!draft.enabled && !draft.printerName}
            onClick={() => update('enabled', !draft.enabled)}
          ><span /></button>
        </div>
        <div className="printer-actions">
          <button className="primary-button" type="button" onClick={submit} disabled={saving}>{saving && <Spinner label="Saving printer settings" />}<span>{saving ? 'Saving…' : 'Save printer settings'}</span></button>
          <button className="secondary-button" type="button" onClick={testPrint} disabled={testing || saving || !selectedPrinterAvailable}>{(testing || saving) && <Spinner label="Printing test receipt" />}<span>{testing ? 'Printing…' : 'Save and print test receipt'}</span></button>
        </div>
        {testError && <div className="inline-alert error">{testError}</div>}
        {testNotice && <div className="inline-alert success">{testNotice}</div>}
      </article>

      <form onSubmit={submit}>
        <article className="content-card settings-card">
          <h3>Receipt paper and company</h3>
          <p>Set the roll width and customize the company name and closing message.</p>
          <div className="receipt-fields">
            <label className="printer-field"><span>Paper width</span>
              <select value={draft.paperWidth} onChange={(event) => update('paperWidth', event.target.value)}>
                <option value="58mm">58 mm thermal paper</option>
                <option value="80mm">80 mm thermal paper</option>
              </select>
            </label>
            <label className="printer-field"><span>Company name</span><input value={draft.companyName} onChange={(event) => update('companyName', event.target.value)} maxLength={80} required /></label>
            <label className="printer-field"><span>Thank-you line</span><input value={draft.footerLine1} onChange={(event) => update('footerLine1', event.target.value)} maxLength={160} /></label>
            <label className="printer-field"><span>Closing line</span><input value={draft.footerLine2} onChange={(event) => update('footerLine2', event.target.value)} maxLength={160} /></label>
          </div>
          <p className="printer-hint">Use <code>{'{company}'}</code> in the thank-you line to insert your company name.</p>
        </article>

        <article className="content-card settings-card">
          <h3>Receipt details</h3>
          <p>Choose which details appear. Items include quantity and the price in the sale currency; totals use each product’s separately configured USD and LB prices.</p>
          <div className="receipt-option-grid">
            {[
              ['showDate', 'Date and time'],
              ['showOrderId', 'Receipt ID'],
              ['showPaymentMethod', 'Payment method'],
              ['showCashier', 'Cashier name'],
              ['showItems', 'Purchased items and line prices'],
              ['showTotalLb', 'Total in LB'],
              ['showTotalUsd', 'Total in USD'],
            ].map(([key, label]) => (
              <label className="receipt-option" key={key}>
                <input type="checkbox" checked={draft[key]} onChange={(event) => update(key, event.target.checked)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </article>

        <article className="content-card settings-card">
          <h3>Receipt preview</h3>
          <p>Sample layout; real receipts use the completed order’s values.</p>
          <div className={`receipt-preview ${draft.paperWidth === '58mm' ? 'narrow' : ''}`}>
            <strong className="receipt-preview-company">{draft.companyName || 'Company name'}</strong>
            {draft.showDate && <div className="receipt-preview-line"><span>Date</span><span>Sample date and time</span></div>}
            {draft.showOrderId && <div className="receipt-preview-line"><span>Receipt ID</span><span>#123</span></div>}
            {draft.showCashier && <div className="receipt-preview-line"><span>Cashier</span><span>Cashier name</span></div>}
            {draft.showPaymentMethod && <div className="receipt-preview-line"><span>Payment</span><span>Credit</span></div>}
            {draft.showItems && <div className="receipt-preview-items"><div><span>Sample item × 2</span><span>$3.00</span></div></div>}
            {(draft.showTotalLb || draft.showTotalUsd) && <div className="receipt-preview-totals">
              {draft.showTotalLb && <div className="receipt-preview-line"><strong>Total in LB</strong><strong>LB 300,000</strong></div>}
              {draft.showTotalUsd && <div className="receipt-preview-line"><strong>Total in USD</strong><strong>$6.00</strong></div>}
            </div>}
            <div className="receipt-preview-footer">{footerLine1}<br />{draft.footerLine2}</div>
          </div>
        </article>
        <div className="printer-save-footer"><button className="primary-button" type="submit" disabled={saving}>{saving && <Spinner label="Saving receipt template" />}<span>{saving ? 'Saving…' : 'Save receipt template'}</span></button></div>
      </form>
    </section>
  )
}

function ProductForm({ product, categories, isCloud, onClose, onSave }) {
  const [imageUrl, setImageUrl] = useState(product?.imageUrl || '')
  const [imageFit, setImageFit] = useState(product?.imageFit || 'cover')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)

  const chooseImage = async () => {
    setImageBusy(true)
    try {
      const selected = await api.selectProductImage({ cloud: isCloud })
      if (selected) setImageUrl(selected)
    } catch (imageError) {
      setError(imageError.message || 'Could not select an image.')
    } finally {
      setImageBusy(false)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const payload = {
      id: product?.id,
      name: form.get('name'),
      category: form.get('category'),
      priceUsd: form.get('priceUsd'),
      priceLb: form.get('priceLb'),
      stock: String(form.get('stock') || '').trim() || null,
      trackStock: String(form.get('stock') || '').trim() !== '',
      imageUrl,
      imageFit,
    }
    try {
      await onSave(payload)
    } catch (saveError) {
      setError(saveError.message || 'Could not save product.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="modal-card product-modal" onSubmit={submit}>
        <div className="modal-heading"><div><p className="eyebrow">MENU MANAGEMENT</p><h2>{product ? 'Edit product' : 'Add a product'}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <div className="product-form-grid">
          <label className="field-label">Product name<input name="name" defaultValue={product?.name || ''} required maxLength={100} /></label>
          <label className="field-label">Category<input name="category" list="category-options" defaultValue={product?.category || ''} required maxLength={40} placeholder="e.g. Candy, Bar, Coffee" /><datalist id="category-options">{categories.map((name) => <option key={name} value={name} />)}</datalist></label>
          <label className="field-label">Price in USD<input name="priceUsd" type="number" min="0" step="0.01" defaultValue={product?.priceUsd ?? ''} required /></label>
          <label className="field-label">Price in LB<input name="priceLb" type="number" min="0" step="1" defaultValue={product?.priceLb ?? ''} placeholder="Enter separate LB price" /></label>
          <label className="field-label">Stock quantity (optional)<input name="stock" type="number" min="0" step="1" defaultValue={product?.stockTracked ? product.stock : ''} placeholder="Leave empty for unlimited" /></label>
          <div className="field-label image-field">Product image
            <div className="image-picker">
              <div className="image-frame">{imageUrl ? <img src={imageUrl} alt="Product preview" style={{ objectFit: imageFit }} /> : <span className="image-empty"><Icon name="image" size={24} /></span>}</div>
              <div className="image-picker-actions"><button className="secondary-button" type="button" onClick={chooseImage} disabled={imageBusy}>{imageBusy && <Spinner label="Choosing image" />}<span>{imageBusy ? 'Loading…' : imageUrl ? 'Change image' : 'Choose image'}</span></button>{imageUrl && <button className="text-button" type="button" onClick={() => setImageUrl('')}>Remove photo</button>}</div>
            </div>
            <div className="image-fit-control"><span>Fit photo in the square frame</span><div><button type="button" className={imageFit === 'cover' ? 'selected' : ''} onClick={() => setImageFit('cover')}>Fill frame</button><button type="button" className={imageFit === 'contain' ? 'selected' : ''} onClick={() => setImageFit('contain')}>Fit entire photo</button></div></div>
          </div>
        </div>
        {error && <div className="inline-alert error">{error}</div>}
        <div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving && <Spinner label="Saving product" />}<span>{saving ? 'Saving…' : product ? 'Save changes' : 'Add product'}</span></button></div>
      </form>
    </div>
  )
}

function CategoryForm({ category, onClose, onSave }) {
  const [name, setName] = useState(category?.name || '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onSave({ id: category?.id, name })
    } catch (saveError) {
      setError(saveError.message || 'Could not save section.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="modal-card category-modal" onSubmit={submit}>
        <div className="modal-heading"><div><p className="eyebrow">MENU ORGANIZATION</p><h2>{category ? 'Rename section' : 'Add a section'}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <label className="field-label">Section name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} required minLength={1} maxLength={40} placeholder="e.g. Candy, Bar, Coffee" /></label>
        {error && <div className="inline-alert error">{error}</div>}
        <div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving && <Spinner label="Saving section" />}<span>{saving ? 'Saving…' : category ? 'Save name' : 'Add section'}</span></button></div>
      </form>
    </div>
  )
}

function PasswordForm({ forced, error, onClose, onSubmit }) {
  return (
    <div className="modal-backdrop password-backdrop">
      <form className="modal-card password-modal" onSubmit={onSubmit}>
        <div className="modal-heading"><div><p className="eyebrow">{forced ? 'SECURE YOUR ACCOUNT' : 'ACCOUNT'}</p><h2>{forced ? 'Change your starter password' : 'Change password'}</h2></div>{!forced && <button className="icon-button" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>}</div>
        <p className="modal-description">{forced ? 'Set a new password before continuing. Use at least 8 characters.' : 'Your new password must be at least 8 characters.'}</p>
        <label className="field-label">Current password<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
        <label className="field-label">New password<input name="newPassword" type="password" autoComplete="new-password" minLength={8} required /></label>
        <label className="field-label">Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required /></label>
        {error && <div className="inline-alert error">{error}</div>}
        <div className="modal-actions">{!forced && <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>}<button className="primary-button" type="submit">Update password</button></div>
      </form>
    </div>
  )
}

function PasswordRecoveryScreen({ onSave }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async (event) => {
    event.preventDefault()
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave(password)
    } catch (saveError) {
      setError(saveError.message || 'Could not update the password.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <main className="desktop-required pending-access">
      <div className="brand-mark">C<span>H</span></div>
      <p className="eyebrow">ACCOUNT RECOVERY</p>
      <h1>Set a new password</h1>
      <form className="password-recovery-form" onSubmit={submit}>
        <label className="field-label">New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required /></label>
        <label className="field-label">Confirm new password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required /></label>
        {error && <div className="inline-alert error">{error}</div>}
        <button className="primary-button" type="submit" disabled={saving}>{saving && <Spinner label="Updating password" />}<span>{saving ? 'Saving…' : 'Update password'}</span></button>
      </form>
    </main>
  )
}

function TemporaryPasswordModal({ credentials, onClose }) {
  const [copied, setCopied] = useState(false)
  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(credentials.password)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="modal-backdrop password-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-card password-modal">
        <div className="modal-heading"><div><p className="eyebrow">PASSWORD RESET</p><h2>Temporary password created</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <p className="modal-description">Give this password to {credentials.name} at {credentials.email}. They will have to choose a new password after signing in. This temporary password is shown only until you close this window.</p>
        <label className="field-label">Temporary password<input value={credentials.password} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
        <div className="modal-actions"><button className="secondary-button" type="button" onClick={copyPassword}>{copied ? 'Copied' : 'Copy password'}</button><button className="primary-button" type="button" onClick={onClose}>Done</button></div>
      </section>
    </div>
  )
}

export default App
