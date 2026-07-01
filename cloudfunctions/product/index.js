// 商品：C 端列表/详情；运营端商品、SKU 与库存维护。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

function checkAdmin(adminKey) {
  if (!process.env.ADMIN_KEY) return 'ADMIN_KEY_NOT_CONFIGURED'
  if (adminKey !== process.env.ADMIN_KEY) return 'NO_PERMISSION'
  return ''
}

async function writeAdminLog(action, targetType, targetId, detail) {
  const cleaned = {}
  Object.keys(detail || {}).forEach(key => {
    if (detail[key] !== undefined) cleaned[key] = detail[key]
  })
  return db.collection('admin_logs').add({
    data: {
      action,
      targetType,
      targetId,
      detail: cleaned,
      operator: 'admin',
      source: 'mini_admin',
      createdAt: db.serverDate()
    }
  }).catch(() => null)
}

function optionalBool(value) {
  if (value === true || value === false) return value
  return undefined
}

function optionalInt(value, min, max) {
  if (value === undefined || value === null || value === '') return undefined
  const n = Number(value)
  if (!Number.isInteger(n)) return null
  if (min != null && n < min) return null
  if (max != null && n > max) return null
  return n
}

function canUseMemberPrice(user) {
  return !!(user && user.memberLevel && user.memberLevel !== 'normal')
}

function decorateSkuPrice(sku, user) {
  const base = Number(sku.priceFen || 0)
  const member = Number(sku.memberPriceFen || 0)
  const effective = canUseMemberPrice(user) && member > 0 && member < base ? member : base
  return {
    ...sku,
    effectivePriceFen: effective,
    memberDiscountFen: Math.max(0, base - effective),
    effectiveMemberLevel: user && user.memberLevel ? user.memberLevel : 'normal'
  }
}

async function getCurrentUser() {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return null
  return db.collection('users')
    .where({ openid: OPENID })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
}

exports.main = async (event, context) => {
  const action = event.action || 'list'
  if (action === 'adminList') return adminList(event)
  if (action === 'adminUpdateProduct') return adminUpdateProduct(event)
  if (action === 'adminUpdateSku') return adminUpdateSku(event)
  if (action === 'adminUpdateBatch') return adminUpdateBatch(event)

  if (action === 'list') {
    const { variety, presaleOnly } = event
    const where = { onSale: true }
    if (variety) where.variety = variety
    if (presaleOnly) where.isPresale = true
    const res = await db.collection('products')
      .where(where)
      .orderBy('sales', 'desc')
      .limit(50)
      .get()
    return { ok: true, list: res.data }
  }

  if (action === 'detail') {
    const { spuId } = event
    if (!spuId) return { ok: false, msg: 'SPU_ID_REQUIRED' }
    const spu = await db.collection('products').doc(spuId).get()
      .then(r => r.data).catch(() => null)
    if (!spu) return { ok: false, msg: 'NOT_FOUND' }

    const user = await getCurrentUser()
    const skus = (await db.collection('skus').where({ spuId }).get()).data
      .map(sku => decorateSkuPrice(sku, user))
    let batch = null
    if (spu.isPresale) {
      const b = await db.collection('presale_batches')
        .where({ spuId, status: 'active' }).get()
      batch = b.data[0] || null
    }
    return { ok: true, spu, skus, batch, memberLevel: user && user.memberLevel ? user.memberLevel : 'normal' }
  }

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const products = await db.collection('products')
    .orderBy('sales', 'desc')
    .limit(100)
    .get()
    .then(r => r.data || [])

  const spuIds = products.map(item => item._id).filter(Boolean)
  const skuMap = {}
  const batchMap = {}

  if (spuIds.length > 0) {
    const skus = await db.collection('skus')
      .where({ spuId: _.in(spuIds) })
      .limit(200)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    skus.forEach(sku => {
      if (!skuMap[sku.spuId]) skuMap[sku.spuId] = []
      skuMap[sku.spuId].push(sku)
    })

    const batchIds = Array.from(new Set(skus.map(sku => sku.batchId).filter(Boolean)))
    if (batchIds.length > 0) {
      const batches = await db.collection('presale_batches')
        .where({ _id: _.in(batchIds) })
        .limit(100)
        .get()
        .then(r => r.data || [])
        .catch(() => [])
      batches.forEach(batch => {
        batchMap[batch._id] = batch
      })
    }
  }

  return {
    ok: true,
    list: products.map(product => ({
      ...product,
      skus: (skuMap[product._id] || []).map(sku => ({
        ...sku,
        batch: sku.batchId ? batchMap[sku.batchId] || null : null
      }))
    }))
  }
}

async function adminUpdateProduct(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const spuId = String(event.spuId || '').trim()
  if (!spuId) return { ok: false, msg: 'SPU_ID_REQUIRED' }

  const data = { updatedAt: db.serverDate() }
  const onSale = optionalBool(event.onSale)
  if (onSale !== undefined) data.onSale = onSale

  const minPriceFen = optionalInt(event.minPriceFen, 0, 99999999)
  if (minPriceFen === null) return { ok: false, msg: 'BAD_PARAMS' }
  if (minPriceFen !== undefined) data.minPriceFen = minPriceFen

  if (Object.keys(data).length === 1) return { ok: false, msg: 'BAD_PARAMS' }

  await db.collection('products').doc(spuId).update({ data })
  await writeAdminLog('product.update', 'product', spuId, {
    onSale: data.onSale,
    minPriceFen: data.minPriceFen
  })
  return { ok: true, spuId }
}

async function adminUpdateSku(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const skuId = String(event.skuId || '').trim()
  if (!skuId) return { ok: false, msg: 'SKU_ID_REQUIRED' }

  const data = { updatedAt: db.serverDate() }
  const fields = ['priceFen', 'marketPriceFen', 'memberPriceFen', 'stock', 'limitPerUser']
  for (const field of fields) {
    const value = optionalInt(event[field], 0, 99999999)
    if (value === null) return { ok: false, msg: 'BAD_PARAMS' }
    if (value !== undefined) data[field] = value
  }

  if (Object.keys(data).length === 1) return { ok: false, msg: 'BAD_PARAMS' }
  await db.collection('skus').doc(skuId).update({ data })
  await writeAdminLog('sku.update', 'sku', skuId, {
    priceFen: data.priceFen,
    marketPriceFen: data.marketPriceFen,
    memberPriceFen: data.memberPriceFen,
    stock: data.stock,
    limitPerUser: data.limitPerUser
  })
  return { ok: true, skuId }
}

async function adminUpdateBatch(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const batchId = String(event.batchId || '').trim()
  if (!batchId) return { ok: false, msg: 'BATCH_ID_REQUIRED' }

  const data = { updatedAt: db.serverDate() }
  const quotaStock = optionalInt(event.quotaStock, 0, 99999999)
  if (quotaStock === null) return { ok: false, msg: 'BAD_PARAMS' }
  if (quotaStock !== undefined) data.quotaStock = quotaStock

  if (event.status) {
    const status = String(event.status).trim()
    if (!['active', 'closed'].includes(status)) return { ok: false, msg: 'BAD_PARAMS' }
    data.status = status
  }

  if (Object.keys(data).length === 1) return { ok: false, msg: 'BAD_PARAMS' }
  await db.collection('presale_batches').doc(batchId).update({ data })
  await writeAdminLog('batch.update', 'presale_batch', batchId, {
    quotaStock: data.quotaStock,
    status: data.status
  })
  return { ok: true, batchId }
}
