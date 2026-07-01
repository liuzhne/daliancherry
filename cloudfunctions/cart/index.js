// 购物车：用户只能管理自己的 cart_items，列表返回商品/SKU 快照。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

function normalizeQty(qty) {
  const n = Number(qty)
  if (!Number.isInteger(n) || n < 1) return 0
  return n
}

function canUseMemberPrice(user) {
  return !!(user && user.memberLevel && user.memberLevel !== 'normal')
}

function decorateSkuPrice(sku, user) {
  if (!sku) return sku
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

async function getUser(openid) {
  return db.collection('users')
    .where({ openid })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
}

exports.main = async (event = {}, context) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  const action = event.action || 'list'
  if (action === 'list') return listCart(OPENID)
  if (action === 'add') return addCart(OPENID, event)
  if (action === 'update') return updateCart(OPENID, event)
  if (action === 'remove') return removeCart(OPENID, event)
  if (action === 'clear') return clearCart(OPENID)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function listCart(openid) {
  const user = await getUser(openid)
  const rows = await db.collection('cart_items')
    .where({ userId: openid })
    .orderBy('updatedAt', 'desc')
    .limit(50)
    .get()
    .then(r => r.data || [])

  const skuIds = Array.from(new Set(rows.map(item => item.skuId).filter(Boolean)))
  const skuMap = {}
  const productMap = {}
  const batchMap = {}

  if (skuIds.length > 0) {
    const skus = await db.collection('skus')
      .where({ _id: _.in(skuIds) })
      .limit(50)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    skus.forEach(sku => {
      skuMap[sku._id] = sku
    })

    const spuIds = Array.from(new Set(skus.map(sku => sku.spuId).filter(Boolean)))
    if (spuIds.length > 0) {
      const products = await db.collection('products')
        .where({ _id: _.in(spuIds) })
        .limit(50)
        .get()
        .then(r => r.data || [])
        .catch(() => [])
      products.forEach(product => {
        productMap[product._id] = product
      })
    }

    const batchIds = Array.from(new Set(skus.map(sku => sku.batchId).filter(Boolean)))
    if (batchIds.length > 0) {
      const batches = await db.collection('presale_batches')
        .where({ _id: _.in(batchIds) })
        .limit(50)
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
    list: rows.map(item => {
      const sku = decorateSkuPrice(skuMap[item.skuId] || null, user)
      const product = sku ? productMap[sku.spuId] || null : null
      const batch = sku && sku.batchId ? batchMap[sku.batchId] || null : null
      const availableStock = sku
        ? (sku.batchId ? (batch ? batch.quotaStock : 0) : sku.stock)
        : 0
      const available = !!(sku && product && product.onSale && availableStock > 0 && (!sku.batchId || (batch && batch.status === 'active')))
      return {
        ...item,
        sku,
        product,
        batch,
        available,
        availableStock
      }
    })
  }
}

async function addCart(openid, event) {
  const skuId = String(event.skuId || '').trim()
  const qty = normalizeQty(event.qty || 1)
  if (!skuId || qty < 1) return { ok: false, msg: 'BAD_PARAMS' }

  const sku = await db.collection('skus').doc(skuId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!sku) return { ok: false, msg: 'SKU_NOT_FOUND' }

  const product = await db.collection('products').doc(sku.spuId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!product || !product.onSale) return { ok: false, msg: 'OFF_SALE' }

  if (sku.batchId) {
    const batch = await db.collection('presale_batches').doc(sku.batchId).get()
      .then(r => r.data)
      .catch(() => null)
    if (!batch || batch.status !== 'active' || batch.quotaStock < qty) return { ok: false, msg: 'STOCK_NOT_ENOUGH' }
  } else if (sku.stock < qty) {
    return { ok: false, msg: 'STOCK_NOT_ENOUGH' }
  }

  const existed = await db.collection('cart_items')
    .where({ userId: openid, skuId })
    .limit(1)
    .get()
    .then(r => r.data[0])
    .catch(() => null)

  if (existed) {
    const nextQty = (existed.qty || 0) + qty
    if (sku.limitPerUser && nextQty > sku.limitPerUser) return { ok: false, msg: 'OVER_LIMIT' }
    await db.collection('cart_items').doc(existed._id).update({
      data: {
        qty: nextQty,
        updatedAt: db.serverDate()
      }
    })
    return { ok: true, cartItemId: existed._id, qty: nextQty }
  }

  if (sku.limitPerUser && qty > sku.limitPerUser) return { ok: false, msg: 'OVER_LIMIT' }
  const added = await db.collection('cart_items').add({
    data: {
      userId: openid,
      skuId,
      qty,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })
  return { ok: true, cartItemId: added._id, qty }
}

async function updateCart(openid, event) {
  const cartItemId = String(event.cartItemId || '').trim()
  const qty = normalizeQty(event.qty)
  if (!cartItemId || qty < 1) return { ok: false, msg: 'BAD_PARAMS' }

  const item = await db.collection('cart_items').doc(cartItemId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!item) return { ok: false, msg: 'CART_ITEM_NOT_FOUND' }
  if (item.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }

  const sku = await db.collection('skus').doc(item.skuId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!sku) return { ok: false, msg: 'SKU_NOT_FOUND' }
  if (sku.limitPerUser && qty > sku.limitPerUser) return { ok: false, msg: 'OVER_LIMIT' }

  await db.collection('cart_items').doc(cartItemId).update({
    data: {
      qty,
      updatedAt: db.serverDate()
    }
  })
  return { ok: true, cartItemId, qty }
}

async function removeCart(openid, event) {
  const ids = Array.isArray(event.cartItemIds)
    ? event.cartItemIds
    : [event.cartItemId]
  const cartItemIds = ids.map(id => String(id || '').trim()).filter(Boolean).slice(0, 50)
  if (cartItemIds.length === 0) return { ok: false, msg: 'BAD_PARAMS' }

  await Promise.all(cartItemIds.map(async id => {
    const item = await db.collection('cart_items').doc(id).get()
      .then(r => r.data)
      .catch(() => null)
    if (item && item.userId === openid) {
      await db.collection('cart_items').doc(id).remove()
    }
  }))
  return { ok: true, removed: cartItemIds.length }
}

async function clearCart(openid) {
  await db.collection('cart_items').where({ userId: openid }).remove()
  return { ok: true }
}
