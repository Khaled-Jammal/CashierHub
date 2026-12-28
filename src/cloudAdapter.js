import { supabase } from './supabaseClient.js'

const emptySettings = {
  currency: 'USD',
  theme: 'light',
  sound: true,
  printer: {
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
  },
}

const settingDefaults = {
  currency: 'USD',
  theme: 'light',
  sound: 'true',
  printerEnabled: 'false',
  printerName: '',
  receiptPaperWidth: '80mm',
  receiptCompanyName: 'CashierHub',
  receiptFooterLine1: 'Thank you for choosing {company}',
  receiptFooterLine2: 'We hope to see you again soon :)',
  receiptShowDate: 'true',
  receiptShowOrderId: 'true',
  receiptShowPaymentMethod: 'true',
  receiptShowCashier: 'true',
  receiptShowItems: 'true',
  receiptShowTotalLb: 'true',
  receiptShowTotalUsd: 'true',
}

function settingValue(rows, key) {
  return rows.find((row) => row.setting_key === key)?.setting_value ?? settingDefaults[key]
}

function booleanSetting(rows, key) {
  return settingValue(rows, key) !== 'false'
}

function organizationIdOf(profile) {
  return profile?.organization_id ?? profile?.organizationId ?? null
}

function roleOf(profile) {
  return profile?.cloudRole ?? profile?.role
}

async function fetchAll(query) {
  const rows = []
  for (let start = 0; ; start += 1000) {
    const { data, error } = await query.range(start, start + 999)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < 1000) return { data: rows, error: null }
  }
}

export async function getProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id,email,username,display_name,role,account_status,must_change_password,organization_id')
    .eq('id', userId)
    .single()
  if (error) throw error
  return data
}

export async function getCloudSubscription(profile) {
  if (roleOf(profile) === 'super_admin' || !organizationIdOf(profile)) return null
  const { data, error } = await supabase
    .from('subscriptions')
    .select('status,starts_at,expires_at')
    .eq('organization_id', organizationIdOf(profile))
    .maybeSingle()
  if (error) throw error
  return data
}

export async function loadCloudData(profile) {
  if (profile.role === 'super_admin') {
    const [usersResult, organizationsResult, categoriesResult, productsResult, subscriptionsResult] = await Promise.all([
      fetchAll(supabase.from('profiles').select('id,email,username,display_name,role,account_status,organization_id,created_at').order('created_at', { ascending: false })),
      fetchAll(supabase.from('organizations').select('id,name').order('name')),
      fetchAll(supabase.from('categories').select('id,organization_id,name')),
      fetchAll(supabase.from('products').select('id,organization_id,name,price,price_lbp,stock,category_id,image_path,image_fit,is_active,stock_tracked').eq('is_active', true).order('name')),
      fetchAll(supabase.from('subscriptions').select('organization_id,status,starts_at,expires_at')),
    ])
    for (const result of [usersResult, organizationsResult, categoriesResult, productsResult, subscriptionsResult]) if (result.error) throw result.error
    const categoryById = new Map((categoriesResult.data || []).map((entry) => [entry.id, entry]))
    const organizationById = new Map((organizationsResult.data || []).map((entry) => [entry.id, entry.name]))
    const subscriptionByOrganizationId = new Map((subscriptionsResult.data || []).map((entry) => [entry.organization_id, entry]))
    const productRows = productsResult.data || []
    const categoryRows = categoriesResult.data || []
    return {
      products: productRows.map((product) => ({
        id: product.id,
        organizationId: product.organization_id,
        name: product.name,
        priceUsd: Number(product.price),
        priceLb: product.price_lbp == null ? null : Number(product.price_lbp),
        stock: product.stock,
        stockTracked: product.stock_tracked,
        active: product.is_active,
        imageUrl: product.image_path,
        imageFit: product.image_fit,
        category: categoryById.get(product.category_id)?.name || null,
      })),
      categories: [...new Set(categoryRows.map((entry) => entry.name))],
      categoryRecords: categoryRows.map((entry) => ({ id: entry.id, organizationId: entry.organization_id, name: entry.name, productCount: productRows.filter((product) => product.category_id === entry.id).length })),
      organizations: organizationsResult.data || [],
      settings: emptySettings,
      preferences: { imageSize: 50, fontSize: 50, toolbarSize: 50 },
      draft: { items: [], currency: 'USD', paymentMethod: 'Card' },
      orders: [],
      archivedOrders: [],
      reports: null,
      users: (usersResult.data || []).map((entry) => ({
        id: entry.id,
        name: entry.display_name || '—',
        username: entry.username || '—',
        email: entry.email || '—',
        role: entry.role === 'company_admin' ? 'admin' : entry.role === 'worker' ? 'cashier' : entry.role,
        status: entry.account_status,
        createdAt: entry.created_at,
        organizationId: entry.organization_id,
        companyName: organizationById.get(entry.organization_id) || '',
        subscriptionStatus: subscriptionByOrganizationId.get(entry.organization_id)?.status || null,
        subscriptionStartsAt: subscriptionByOrganizationId.get(entry.organization_id)?.starts_at || null,
        subscriptionEndsAt: subscriptionByOrganizationId.get(entry.organization_id)?.expires_at || null,
      })),
    }
  }

  if (!profile.organization_id) throw new Error('This account is not attached to an organization.')

  const [categoriesResult, productsResult, settingsResult, preferencesResult, draftResult, ordersResult, usersResult, subscriptionResult] = await Promise.all([
    fetchAll(supabase.from('categories').select('id,name').eq('organization_id', profile.organization_id).order('name')),
    fetchAll(supabase.from('products').select('id,name,price,price_lbp,stock,category_id,image_path,image_fit,is_active,stock_tracked').eq('organization_id', profile.organization_id).eq('is_active', true).order('name')),
    supabase.from('settings').select('setting_key,setting_value').eq('organization_id', profile.organization_id),
    supabase.from('user_preferences').select('preference_key,preference_value').eq('organization_id', profile.organization_id).eq('user_id', profile.id),
    supabase.from('draft_carts').select('items_json,currency,payment_method').eq('organization_id', profile.organization_id).eq('user_id', profile.id).maybeSingle(),
    fetchAll(supabase.from('orders').select('id,total,status,currency,payment_method,archived,created_at,user_id,order_items(id,product_id,product_name,quantity,price)').eq('organization_id', profile.organization_id).order('created_at', { ascending: false })),
    fetchAll(supabase.from('profiles').select('id,username,display_name,email,role,account_status,created_at').eq('organization_id', profile.organization_id).order('created_at', { ascending: false })),
    supabase.from('subscriptions').select('status,starts_at,expires_at').eq('organization_id', profile.organization_id).maybeSingle(),
  ])

  for (const result of [categoriesResult, productsResult, settingsResult, preferencesResult, draftResult, ordersResult, usersResult, subscriptionResult]) {
    if (result.error) throw result.error
  }

  const categories = categoriesResult.data || []
  const categoryById = new Map(categories.map((category) => [category.id, category.name]))
  const products = (productsResult.data || []).map((product) => ({
    id: product.id,
    name: product.name,
    priceUsd: Number(product.price),
    priceLb: product.price_lbp == null ? null : Number(product.price_lbp),
    stock: product.stock,
    stockTracked: product.stock_tracked,
    active: product.is_active,
    imageUrl: product.image_path,
    imageFit: product.image_fit,
    category: categoryById.get(product.category_id) || null,
  }))

  const settingsRows = settingsResult.data || []
  const settings = {
    currency: settingValue(settingsRows, 'currency'),
    theme: settingValue(settingsRows, 'theme'),
    sound: booleanSetting(settingsRows, 'sound'),
    printer: {
      enabled: false,
      printerName: '',
      paperWidth: settingValue(settingsRows, 'receiptPaperWidth'),
      companyName: settingValue(settingsRows, 'receiptCompanyName'),
      footerLine1: settingValue(settingsRows, 'receiptFooterLine1'),
      footerLine2: settingValue(settingsRows, 'receiptFooterLine2'),
      showDate: booleanSetting(settingsRows, 'receiptShowDate'),
      showOrderId: booleanSetting(settingsRows, 'receiptShowOrderId'),
      showPaymentMethod: booleanSetting(settingsRows, 'receiptShowPaymentMethod'),
      showCashier: booleanSetting(settingsRows, 'receiptShowCashier'),
      showItems: booleanSetting(settingsRows, 'receiptShowItems'),
      showTotalLb: booleanSetting(settingsRows, 'receiptShowTotalLb'),
      showTotalUsd: booleanSetting(settingsRows, 'receiptShowTotalUsd'),
    },
  }

  const preferences = { imageSize: 50, fontSize: 50, toolbarSize: 50 }
  for (const row of preferencesResult.data || []) preferences[row.preference_key] = row.preference_value

  const draftRow = draftResult.data
  const draft = {
    items: Array.isArray(draftRow?.items_json) ? draftRow.items_json : [],
    currency: draftRow?.currency || settings.currency,
    paymentMethod: draftRow?.payment_method || 'Card',
  }

  const usernameById = new Map((usersResult.data || []).map((entry) => [entry.id, entry.display_name || '—']))
  const allOrders = (ordersResult.data || []).map((order) => ({
    id: order.id,
    total: Number(order.total),
    status: order.status,
    currency: order.currency,
    paymentMethod: order.payment_method,
    archived: order.archived,
    createdAt: order.created_at,
    cashier: usernameById.get(order.user_id) || '—',
    lines: (order.order_items || []).map((item) => ({
      id: item.product_id || 0,
      name: item.product_name || 'Deleted product',
      quantity: item.quantity,
      price: Number(item.price),
    })),
    items: (order.order_items || []).map((item) => `${item.product_name || 'Item'} × ${item.quantity}`).join(', '),
    lineCount: (order.order_items || []).length,
  }))

  const users = profile.role === 'company_admin' ? (usersResult.data || []).map((entry) => ({
      id: entry.id,
      name: entry.display_name || '—',
      username: entry.username || '—',
      email: entry.email || '—',
      role: entry.role === 'company_admin' ? 'admin' : entry.role === 'worker' ? 'cashier' : entry.role,
      status: entry.account_status,
      createdAt: entry.created_at,
    })) : []

  return {
    products,
    categories: categories.map((category) => category.name),
    categoryRecords: categories.map((category) => ({
      id: category.id,
      name: category.name,
      productCount: products.filter((product) => product.category === category.name).length,
    })),
    settings,
    subscription: subscriptionResult.data || null,
    preferences,
    draft,
    orders: allOrders.filter((order) => !order.archived),
    archivedOrders: allOrders.filter((order) => order.archived),
    reports: null,
    users,
  }
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function addDays(date, count) {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}

export async function getCloudReports(profile, selectedDate, period) {
  if (roleOf(profile) === 'worker') throw new Error('Reports are available to administrators only.')
  const organizationId = organizationIdOf(profile)
  if (!organizationId && roleOf(profile) !== 'super_admin') {
    return { sales: [], today: [], inventory: { products: 0, stock: 0 }, summary: { orders: 0, itemCount: 0, byCurrency: [], items: [] }, chart: { period, points: [] } }
  }
  let ordersQuery = supabase.from('orders').select('id,total,currency,status,archived,created_at,order_items(product_id,product_name,quantity,price)').eq('status', 'completed')
  let productsQuery = supabase.from('products').select('id,stock,stock_tracked').eq('is_active', true)
  if (organizationId) {
    ordersQuery = ordersQuery.eq('organization_id', organizationId)
    productsQuery = productsQuery.eq('organization_id', organizationId)
  }
  const [ordersResult, productsResult] = await Promise.all([
    fetchAll(ordersQuery),
    fetchAll(productsQuery),
  ])
  if (ordersResult.error) throw ordersResult.error
  if (productsResult.error) throw productsResult.error

  const keyForOrder = (order) => dateKey(new Date(order.created_at))
  const orders = ordersResult.data || []
  const activeOrders = orders.filter((order) => !order.archived)
  const groupSales = (rows) => ['USD', 'LB'].map((currency) => {
    const matches = rows.filter((order) => order.currency === currency)
    return { currency, orders: matches.length, total: matches.reduce((sum, order) => sum + Number(order.total), 0) }
  })
  const todayKey = dateKey(new Date())
  const dayOrders = activeOrders.filter((order) => keyForOrder(order) === selectedDate)
  const today = groupSales(activeOrders.filter((order) => keyForOrder(order) === todayKey))
  const sales = groupSales(activeOrders)

  const itemGroups = new Map()
  for (const order of dayOrders) {
    for (const line of order.order_items || []) {
      const id = line.product_id || 0
      const name = line.product_name || 'Deleted product'
      const key = `${id}:${name}`
      const item = itemGroups.get(key) || { id, name, quantity: 0, sales: { USD: 0, LB: 0 } }
      item.quantity += Number(line.quantity)
      item.sales[order.currency] += Number(line.price) * Number(line.quantity)
      itemGroups.set(key, item)
    }
  }
  const byCurrency = groupSales(dayOrders)
  const summary = {
    orders: dayOrders.length,
    itemCount: [...itemGroups.values()].reduce((sum, item) => sum + item.quantity, 0),
    byCurrency,
    items: [...itemGroups.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
  }

  const selected = new Date(`${selectedDate}T00:00:00`)
  let slots
  if (period === 'day') {
    slots = Array.from({ length: 7 }, (_, index) => addDays(selected, index - 6))
  } else if (period === 'week') {
    const weekStart = addDays(selected, -selected.getDay())
    slots = Array.from({ length: 8 }, (_, index) => addDays(weekStart, (index - 7) * 7))
  } else {
    slots = Array.from({ length: 12 }, (_, index) => new Date(selected.getFullYear(), selected.getMonth() + index - 11, 1))
  }
  const points = slots.map((date) => {
    const key = period === 'month' ? dateKey(date).slice(0, 7) : dateKey(date)
    const grouped = { USD: 0, LB: 0 }
    for (const order of activeOrders) {
      const orderKey = keyForOrder(order)
      const matches = period === 'month' ? orderKey.startsWith(key) : period === 'week'
        ? (() => { const d = new Date(`${orderKey}T00:00:00`); const s = addDays(date, 0); const e = addDays(s, 7); return d >= s && d < e })()
        : orderKey === key
      if (matches) grouped[order.currency] += Number(order.total)
    }
    return { key, label: date.toLocaleDateString('en', { month: 'short', day: 'numeric', ...(period === 'month' ? { year: '2-digit' } : {}) }), sales: grouped, orders: {} }
  })
  const inventory = (productsResult.data || []).reduce((result, product) => ({
    products: result.products + 1,
    stock: result.stock + (product.stock_tracked ? product.stock : 0),
  }), { products: 0, stock: 0 })
  return { sales, today, inventory, summary, chart: { period, points } }
}

export async function checkoutCloud(profile, items, currency, paymentMethod, organizationId = null) {
  const { data, error } = await supabase.rpc('checkout_order', {
    p_items: items,
    p_currency: currency,
    p_payment_method: paymentMethod,
    p_organization_id: roleOf(profile) === 'super_admin' ? organizationId : null,
  })
  if (error) throw error
  return data
}

export async function deleteCloudAccount(userId) {
  const { error } = await supabase.rpc('delete_account', { target_user_id: userId })
  if (error) throw error
}

export async function saveCloudProduct(profile, product) {
  const organizationId = organizationIdOf(profile)
  if (!organizationId || !['company_admin', 'super_admin'].includes(roleOf(profile))) {
    throw new Error('Sign in as an approved company administrator to manage products.')
  }
  let categoryId = product.categoryId || null
  if (!categoryId && product.category) {
    const categoryName = String(product.category).trim()
    const { data: category, error: categoryError } = await supabase
      .from('categories')
      .select('id')
      .eq('organization_id', organizationId)
      .eq('name', categoryName)
      .maybeSingle()
    if (categoryError) throw categoryError
    categoryId = category?.id || null
    if (!categoryId) {
      const { data: createdCategory, error: createCategoryError } = await supabase
        .from('categories')
        .insert({ organization_id: organizationId, name: categoryName })
        .select('id')
        .single()
      if (createCategoryError) throw createCategoryError
      categoryId = createdCategory.id
    }
  }
  let imagePath = product.imageUrl || null
  if (typeof imagePath === 'string' && imagePath.startsWith('data:')) {
    const match = imagePath.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/)
    if (!match) throw new Error('Choose a supported product image.')
    const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[match[1]]
    const bytes = Uint8Array.from(atob(match[2]), (character) => character.charCodeAt(0))
    if (bytes.byteLength > 10 * 1024 * 1024) throw new Error('Product images must be 10 MB or smaller.')
    const objectPath = `${organizationId}/${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await supabase.storage.from('product-images').upload(objectPath, bytes, {
      contentType: match[1],
      upsert: false,
    })
    if (uploadError) throw uploadError
    imagePath = supabase.storage.from('product-images').getPublicUrl(objectPath).data.publicUrl
  }
  const payload = {
    organization_id: organizationId,
    name: product.name,
    price: product.priceUsd,
    price_lbp: product.priceLb,
    stock: product.stock == null ? 0 : Number(product.stock),
    stock_tracked: product.stockTracked,
    category_id: categoryId,
    image_path: imagePath,
    image_fit: product.imageFit || 'cover',
  }
  const query = product.id
    ? supabase.from('products').update(payload).eq('id', product.id).eq('organization_id', organizationId).select('id').single()
    : supabase.from('products').insert(payload).select('id').single()
  const { data, error } = await query
  if (error) throw error
  return data
}

export async function deleteCloudProduct(profile, id) {
  const organizationId = organizationIdOf(profile)
  if (!organizationId || !['company_admin', 'super_admin'].includes(roleOf(profile))) throw new Error('Sign in as an approved company administrator to manage products.')
  const { error } = await supabase.from('products').delete().eq('id', id).eq('organization_id', organizationId)
  if (error) throw error
}

export async function saveCloudCategory(profile, name, id) {
  const organizationId = organizationIdOf(profile)
  if (!organizationId || !['company_admin', 'super_admin'].includes(roleOf(profile))) throw new Error('Sign in as an approved company administrator to manage product sections.')
  const payload = { organization_id: organizationId, name }
  const query = id
    ? supabase.from('categories').update(payload).eq('id', id).eq('organization_id', organizationId)
    : supabase.from('categories').insert(payload)
  const { error } = await query
  if (error) throw error
}

export async function deleteCloudCategory(profile, id) {
  const organizationId = organizationIdOf(profile)
  if (!organizationId || !['company_admin', 'super_admin'].includes(roleOf(profile))) throw new Error('Sign in as an approved company administrator to manage product sections.')
  const { error: updateError } = await supabase.from('products').update({ category_id: null }).eq('category_id', id).eq('organization_id', organizationId)
  if (updateError) throw updateError
  const { error } = await supabase.from('categories').delete().eq('id', id).eq('organization_id', organizationId)
  if (error) throw error
}

export async function setCloudSetting(profile, key, value) {
  const organizationId = organizationIdOf(profile)
  if (!organizationId) throw new Error('This account is not attached to a company.')
  const { error } = await supabase.from('settings').upsert({
    organization_id: organizationId,
    setting_key: key,
    setting_value: String(value),
  }, { onConflict: 'organization_id,setting_key' })
  if (error) throw error
}

export async function setCloudPreference(profile, key, value) {
  const organizationId = organizationIdOf(profile)
  if (!organizationId) throw new Error('This account is not attached to a company.')
  const { error } = await supabase.from('user_preferences').upsert({
    organization_id: organizationId,
    user_id: profile.id,
    preference_key: key,
    preference_value: value,
  }, { onConflict: 'organization_id,user_id,preference_key' })
  if (error) throw error
}

export async function setCloudPrinterSettings(profile, printer) {
  const organizationId = organizationIdOf(profile)
  if (!organizationId || roleOf(profile) !== 'company_admin') throw new Error('Sign in as an approved company administrator to manage receipt settings.')
  const values = {
    receiptPaperWidth: printer.paperWidth,
    receiptCompanyName: printer.companyName,
    receiptFooterLine1: printer.footerLine1,
    receiptFooterLine2: printer.footerLine2,
    receiptShowDate: printer.showDate,
    receiptShowOrderId: printer.showOrderId,
    receiptShowPaymentMethod: printer.showPaymentMethod,
    receiptShowCashier: printer.showCashier,
    receiptShowItems: printer.showItems,
    receiptShowTotalLb: printer.showTotalLb,
    receiptShowTotalUsd: printer.showTotalUsd,
  }
  const rows = Object.entries(values).map(([setting_key, value]) => ({
    organization_id: organizationId,
    setting_key,
    setting_value: String(value),
  }))
  const { error } = await supabase.from('settings').upsert(rows, { onConflict: 'organization_id,setting_key' })
  if (error) throw error
}
