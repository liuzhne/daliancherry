const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const ORDER_STATUSES = ['pending', 'deposit_paid', 'paid', 'shipped', 'done', 'aftersale', 'refunded', 'canceled']
const AFTERSALE_STATUSES = ['pending', 'approved', 'reshipping', 'paid', 'rejected']
const REFUND_STATUSES = ['succeeded', 'pending', 'failed']
const REVIEW_STATUSES = ['pending', 'approved', 'rejected']
const GIFTCARD_STATUSES = ['pending_payment', 'active', 'redeemed', 'disabled', 'expired', 'refunded', 'refund_pending']
const PAID_ORDER_STATUSES = ['paid', 'shipped', 'done']
const ORDER_SAMPLE_LIMIT = 1000

function checkAdmin(adminKey) {
  if (!process.env.ADMIN_KEY) return 'ADMIN_KEY_NOT_CONFIGURED'
  if (adminKey !== process.env.ADMIN_KEY) return 'NO_PERMISSION'
  return ''
}

function toDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  if (value.$date) return new Date(value.$date)
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function chinaDateKey(value) {
  const date = toDate(value)
  if (!date) return ''
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function todayKey() {
  return chinaDateKey(new Date())
}

function countBy(list, field, knownStatuses) {
  const result = {}
  knownStatuses.forEach(status => {
    result[status] = 0
  })
  list.forEach(item => {
    const key = item[field] || 'unknown'
    result[key] = (result[key] || 0) + 1
  })
  return result
}

function sumFen(list, predicate) {
  return list.reduce((total, item) => {
    if (predicate && !predicate(item)) return total
    return total + Number(item.payAmountFen || 0)
  }, 0)
}

function sumAmountFen(list, predicate) {
  return list.reduce((total, item) => {
    if (predicate && !predicate(item)) return total
    return total + Number(item.amountFen || 0)
  }, 0)
}

async function safeGet(collection, options = {}) {
  try {
    let query = db.collection(collection)
    if (options.where) query = query.where(options.where)
    if (options.orderBy) query = query.orderBy(options.orderBy.field, options.orderBy.direction)
    if (options.limit) query = query.limit(options.limit)
    const res = await query.get()
    return res.data || []
  } catch (e) {
    return []
  }
}

async function safeCount(collection, where) {
  try {
    let query = db.collection(collection)
    if (where) query = query.where(where)
    const res = await query.count()
    return res.total || 0
  } catch (e) {
    return 0
  }
}

function firstOrderItem(order) {
  return (order.items || [])[0] || {}
}

function snapshotTitle(snapshot) {
  return snapshot.title || [snapshot.variety, snapshot.grade, snapshot.pack].filter(Boolean).join(' ') || '订单商品'
}

function specText(snapshot) {
  return [snapshot.grade, snapshot.pack].filter(Boolean).join(' / ')
}

function formatRecentOrder(order) {
  const first = firstOrderItem(order)
  const snapshot = first.snapshot || {}
  return {
    _id: order._id,
    status: order.status,
    type: order.type || 'stock',
    payAmountFen: Number(order.payAmountFen || 0),
    amountFen: Number(order.amountFen || 0),
    discountFen: Number(order.discountFen || 0),
    giftcardDeductFen: Number(order.giftcardDeductFen || 0),
    itemTitle: snapshotTitle(snapshot),
    itemSpec: specText(snapshot),
    itemQty: first.qty || 0,
    contactName: order.addressSnapshot && order.addressSnapshot.name || '',
    createdAt: order.createdAt
  }
}

function buildInventory(products, skus, batches) {
  const productMap = {}
  products.forEach(product => {
    productMap[product._id] = product
  })

  const batchMap = {}
  batches.forEach(batch => {
    batchMap[batch._id] = batch
  })

  const skuCount = skus.length
  let stockSkuCount = 0
  let presaleSkuCount = 0
  let stockQty = 0
  let activeBatchCount = 0
  let activeBatchQuota = 0
  const lowStockSkus = []

  batches.forEach(batch => {
    if (batch.status === 'active') {
      activeBatchCount += 1
      activeBatchQuota += Number(batch.quotaStock || 0)
    }
  })

  skus.forEach(sku => {
    const product = productMap[sku.spuId] || {}
    const title = product.title || product.variety || sku.spuId || '商品'
    const spec = specText(sku)
    if (sku.batchId) {
      presaleSkuCount += 1
      const batch = batchMap[sku.batchId]
      const quota = batch ? Number(batch.quotaStock || 0) : 0
      if (batch && batch.status === 'active' && quota <= 10) {
        lowStockSkus.push({
          skuId: sku._id,
          title,
          spec,
          stock: quota,
          stockType: 'presale',
          batchName: batch.wave || sku.batchId
        })
      }
    } else {
      stockSkuCount += 1
      const stock = Number(sku.stock || 0)
      stockQty += stock
      if (stock <= 10) {
        lowStockSkus.push({
          skuId: sku._id,
          title,
          spec,
          stock,
          stockType: 'stock',
          batchName: ''
        })
      }
    }
  })

  return {
    productCount: products.length,
    onSaleProductCount: products.filter(item => item.onSale).length,
    skuCount,
    stockSkuCount,
    presaleSkuCount,
    stockQty,
    activeBatchCount,
    activeBatchQuota,
    lowStockSkuCount: lowStockSkus.length,
    lowStockSkus: lowStockSkus.slice(0, 8)
  }
}

function buildMemberSummary(users) {
  const levels = countBy(users, 'memberLevel', ['normal', 'silver', 'gold', 'black'])
  const points = users.reduce((total, user) => total + Number(user.points || 0), 0)
  const paidAmountFen = users.reduce((total, user) => total + Number(user.paidAmountFen || 0), 0)
  return {
    sampleUserCount: users.length,
    levels,
    points,
    paidAmountFen
  }
}

function buildReviewSummary(reviews) {
  const approved = reviews.filter(item => item.auditStatus === 'approved')
  const ratingSum = approved.reduce((total, item) => total + Number(item.rating || 0), 0)
  return {
    status: countBy(reviews, 'auditStatus', REVIEW_STATUSES),
    approvedAverageRating: approved.length > 0 ? Number((ratingSum / approved.length).toFixed(1)) : 0
  }
}

exports.main = async (event = {}) => {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const [
    orders,
    aftersales,
    reviews,
    refunds,
    giftcards,
    products,
    skus,
    batches,
    coupons,
    userCoupons,
    users,
    totalOrders,
    totalUsers
  ] = await Promise.all([
    safeGet('orders', { orderBy: { field: 'createdAt', direction: 'desc' }, limit: ORDER_SAMPLE_LIMIT }),
    safeGet('aftersales', { orderBy: { field: 'createdAt', direction: 'desc' }, limit: 500 }),
    safeGet('reviews', { orderBy: { field: 'createdAt', direction: 'desc' }, limit: 500 }),
    safeGet('refunds', { orderBy: { field: 'createdAt', direction: 'desc' }, limit: 500 }),
    safeGet('giftcards', { orderBy: { field: 'createdAt', direction: 'desc' }, limit: 500 }),
    safeGet('products', { orderBy: { field: 'sales', direction: 'desc' }, limit: 100 }),
    safeGet('skus', { limit: 500 }),
    safeGet('presale_batches', { limit: 100 }),
    safeGet('coupons', { limit: 100 }),
    safeGet('user_coupons', { limit: 1000 }),
    safeGet('users', { limit: 1000 }),
    safeCount('orders'),
    safeCount('users')
  ])

  const dayKey = todayKey()
  const todayOrders = orders.filter(order => chinaDateKey(order.createdAt) === dayKey)
  const paidOrders = orders.filter(order => PAID_ORDER_STATUSES.includes(order.status))
  const aftersaleStatus = countBy(aftersales, 'status', AFTERSALE_STATUSES)
  const refundStatus = countBy(refunds, 'status', REFUND_STATUSES)
  const todayRefunds = refunds.filter(refund => chinaDateKey(refund.createdAt || refund.updatedAt) === dayKey)
  const reviewSummary = buildReviewSummary(reviews)
  const giftcardStatus = countBy(giftcards, 'status', GIFTCARD_STATUSES)
  const userCouponStatus = countBy(userCoupons, 'status', ['unused', 'used', 'expired'])

  return {
    ok: true,
    generatedAt: new Date(),
    sampleLimit: ORDER_SAMPLE_LIMIT,
    summary: {
      totalOrders,
      sampledOrders: orders.length,
      todayOrders: todayOrders.length,
      paidOrderCount: paidOrders.length,
      revenueFen: sumFen(orders, order => PAID_ORDER_STATUSES.includes(order.status)),
      todayRevenueFen: sumFen(todayOrders, order => PAID_ORDER_STATUSES.includes(order.status)),
      pendingPayCount: orders.filter(order => order.status === 'pending').length,
      pendingShipCount: orders.filter(order => order.status === 'paid').length,
      shippedCount: orders.filter(order => order.status === 'shipped').length,
      pendingAftersaleCount: aftersaleStatus.pending || 0,
      refundCount: refunds.length,
      refundAmountFen: sumAmountFen(refunds, refund => refund.status !== 'failed'),
      pendingReviewCount: reviewSummary.status.pending || 0,
      totalUsers
    },
    orderStatus: countBy(orders, 'status', ORDER_STATUSES),
    aftersaleStatus,
    refundStatus,
    reviewStatus: reviewSummary.status,
    giftcardStatus,
    couponStatus: userCouponStatus,
    reviewSummary,
    giftcardSummary: {
      issuedCount: giftcards.length,
      redeemedCount: giftcardStatus.redeemed || 0,
      activeCount: giftcardStatus.active || 0
    },
    couponSummary: {
      templateCount: coupons.length,
      activeTemplateCount: coupons.filter(item => item.status === 'active').length,
      claimedCount: userCoupons.length,
      unusedCount: userCouponStatus.unused || 0,
      usedCount: userCouponStatus.used || 0
    },
    refundSummary: {
      count: refunds.length,
      succeededCount: refundStatus.succeeded || 0,
      pendingCount: refundStatus.pending || 0,
      failedCount: refundStatus.failed || 0,
      amountFen: sumAmountFen(refunds, refund => refund.status !== 'failed'),
      todayCount: todayRefunds.length,
      todayAmountFen: sumAmountFen(todayRefunds, refund => refund.status !== 'failed')
    },
    inventory: buildInventory(products, skus, batches),
    memberSummary: buildMemberSummary(users),
    recentOrders: orders.slice(0, 6).map(formatRecentOrder),
    recentAftersales: aftersales.slice(0, 3).map(item => ({
      _id: item._id,
      status: item.status,
      reason: item.reason || '',
      createdAt: item.createdAt,
      orderId: item.orderId
    })),
    recentReviews: reviews.slice(0, 3).map(item => ({
      _id: item._id,
      auditStatus: item.auditStatus,
      rating: item.rating || 0,
      itemTitle: item.itemSnapshot && snapshotTitle(item.itemSnapshot) || '订单商品',
      createdAt: item.createdAt
    }))
  }
}
