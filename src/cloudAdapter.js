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

export async function getProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id,email,username,role,account_status,must_change_password,organization_id')
    .eq('id', userId)
    .single()
  if (error) throw error
  return data
}

export async function loadCloudData(profile) {
  if (profile.role === 'super_admin') {
    const { data: users, error: usersError } = await supabase
      .from('profiles')
      .select('id,email,username,role,account_status,organization_id,created_at')
      .order('created_at', { ascending: false })
    if (usersError) throw usersError
    return {
      products: [],
      categories: [],
      categoryRecords: [],
      settings: emptySettings,
      preferences: { imageSize: 50, fontSize: 50, toolbarSize: 50 },
      draft: { items: [], currency: 'USD', paymentMethod: 'Card' },
      orders: [],
      archivedOrders: [],
      reports: null,
      users: users.map((entry) => ({
        id: entry.id,
        username: entry.username || entry.email,
        role: entry.role === 'company_admin' ? 'admin' : entry.role === 'worker' ? 'cashier' : entry.role,
        status: entry.account_status,
        createdAt: entry.created_at,
      })),
    }
  }

  if (!profile.organization_id) throw new Error('This account is not attached to an organization.')

  const [categoriesResult, productsResult, settingsResult, preferencesResult, draftResult, ordersResult] = await Promise.all([
    supabase.from('categories').select('id,name').eq('organization_id', profile.organization_id).order('name'),
    supabase.from('products').select('id,name,price,price_lbp,stock,category_id,image_path,image_fit,is_active,stock_tracked').eq('organization_id', profile.organization_id).eq('is_active', true).order('name'),
    supabase.from('settings').select('setting_key,setting_value').eq('organization_id', profile.organization_id),
    supabase.from('user_preferences').select('preference_key,preference_value').eq('organization_id', profile.organization_id).eq('user_id', profile.id),
    supabase.from('draft_carts').select('items_json,currency,payment_method').eq('organization_id', profile.organization_id).eq('user_id', profile.id).maybeSingle(),
    supabase.from('orders').select('id,total,status,currency,payment_method,archived,created_at,user_id,order_items(id,product_id,product_name,quantity,price)').eq('organization_id', profile.organization_id).order('created_at', { ascending: false }),
  ])

  for (const result of [categoriesResult, productsResult, settingsResult, preferencesResult, draftResult, ordersResult]) {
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
      enabled: booleanSetting(settingsRows, 'printerEnabled') === false ? false : settingValue(settingsRows, 'printerEnabled') === 'true',
      printerName: settingValue(settingsRows, 'printerName'),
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

  const allOrders = (ordersResult.data || []).map((order) => ({
    id: order.id,
    total: Number(order.total),
    status: order.status,
    currency: order.currency,
    paymentMethod: order.payment_method,
    archived: order.archived,
    createdAt: order.created_at,
    items: (order.order_items || []).map((item) => `${item.product_name || 'Item'} × ${item.quantity}`).join(', '),
    lineCount: (order.order_items || []).length,
  }))

  let users = []
  if (profile.role === 'company_admin') {
    const { data, error } = await supabase
      .from('profiles')
      .select('id,email,username,role,account_status,created_at')
      .eq('organization_id', profile.organization_id)
      .order('created_at', { ascending: false })
    if (error) throw error
    users = data.map((entry) => ({
      id: entry.id,
      username: entry.username || entry.email,
      role: entry.role === 'company_admin' ? 'admin' : entry.role === 'worker' ? 'cashier' : entry.role,
      status: entry.account_status,
      createdAt: entry.created_at,
    }))
  }

  return {
    products,
    categories: categories.map((category) => category.name),
    categoryRecords: categories.map((category) => ({
      id: category.id,
      name: category.name,
      productCount: products.filter((product) => product.category === category.name).length,
    })),
    settings,
    preferences,
    draft,
    orders: allOrders.filter((order) => !order.archived),
    archivedOrders: allOrders.filter((order) => order.archived),
    reports: null,
    users,
  }
}

export async function checkoutCloud(profile, items, currency, paymentMethod) {
  const { data, error } = await supabase.rpc('checkout_order', {
    p_items: items,
    p_currency: currency,
    p_payment_method: paymentMethod,
  })
  if (error) throw error
  return data
}

export async function deleteCloudAccount(userId) {
  const { error } = await supabase.rpc('delete_account', { target_user_id: userId })
  if (error) throw error
}

export async function saveCloudProduct(profile, product) {
  let categoryId = product.categoryId || null
  if (!categoryId && product.category) {
    const { data: category } = await supabase
      .from('categories')
      .select('id')
      .eq('organization_id', profile.organization_id)
      .eq('name', product.category)
      .maybeSingle()
    categoryId = category?.id || null
  }
  const payload = {
    organization_id: profile.organization_id,
    name: product.name,
    price: product.priceUsd,
    price_lbp: product.priceLb,
    stock: product.stock,
    stock_tracked: product.stockTracked,
    category_id: categoryId,
    image_path: product.imageUrl || null,
    image_fit: product.imageFit || 'cover',
  }
  const query = product.id
    ? supabase.from('products').update(payload).eq('id', product.id).eq('organization_id', profile.organization_id).select('id').single()
    : supabase.from('products').insert(payload).select('id').single()
  const { data, error } = await query
  if (error) throw error
  return data
}

export async function deleteCloudProduct(profile, id) {
  const { error } = await supabase.from('products').delete().eq('id', id).eq('organization_id', profile.organization_id)
  if (error) throw error
}

export async function saveCloudCategory(profile, name, id) {
  const payload = { organization_id: profile.organization_id, name }
  const query = id
    ? supabase.from('categories').update(payload).eq('id', id).eq('organization_id', profile.organization_id)
    : supabase.from('categories').insert(payload)
  const { error } = await query
  if (error) throw error
}

export async function deleteCloudCategory(profile, id) {
  await supabase.from('products').update({ category_id: null }).eq('category_id', id).eq('organization_id', profile.organization_id)
  const { error } = await supabase.from('categories').delete().eq('id', id).eq('organization_id', profile.organization_id)
  if (error) throw error
}

export async function setCloudSetting(profile, key, value) {
  const { error } = await supabase.from('settings').upsert({
    organization_id: profile.organization_id,
    setting_key: key,
    setting_value: String(value),
  }, { onConflict: 'organization_id,setting_key' })
  if (error) throw error
}

export async function setCloudPreference(profile, key, value) {
  const { error } = await supabase.from('user_preferences').upsert({
    organization_id: profile.organization_id,
    user_id: profile.id,
    preference_key: key,
    preference_value: value,
  }, { onConflict: 'organization_id,user_id,preference_key' })
  if (error) throw error
}
