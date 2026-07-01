const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const ADMIN_STATUS = ['pending', 'approved', 'rejected']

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

function shouldCheckSecurity() {
  return process.env.ENABLE_REVIEW_SECURITY_CHECK === 'true'
}

function imageContentType(fileID) {
  const lower = String(fileID || '').split('?')[0].toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  return 'image/jpeg'
}

async function checkText(content) {
  if (!shouldCheckSecurity() || !content) return { skipped: !shouldCheckSecurity() }
  const result = await cloud.openapi.security.msgSecCheck({
    content,
    version: 2,
    scene: 2
  })
  const suggest = result && result.result && result.result.suggest
  if (suggest === 'risky') {
    const err = new Error('TEXT_RISKY')
    err.securityResult = result.result
    throw err
  }
  return { checked: true, result: result.result || null }
}

async function checkImages(images) {
  if (!shouldCheckSecurity()) return { skipped: true }
  for (const fileID of images) {
    const file = await cloud.downloadFile({ fileID })
    const result = await cloud.openapi.security.imgSecCheck({
      media: {
        contentType: imageContentType(fileID),
        value: file.fileContent
      }
    })
    const suggest = result && result.result && result.result.suggest
    if (suggest === 'risky') {
      const err = new Error('IMAGE_RISKY')
      err.securityResult = result.result
      throw err
    }
  }
  return { checked: true, imageCount: images.length }
}

function normalizeRating(value) {
  const rating = Number(value)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return 0
  return rating
}

exports.main = async (event = {}, context) => {
  const action = event.action || 'productList'
  if (action === 'adminList') return adminList(event)
  if (action === 'adminUpdate') return adminUpdate(event)

  const { OPENID } = cloud.getWXContext()
  if (action === 'productList') return productList(event)
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  if (action === 'create') return createReview(OPENID, event)
  if (action === 'myList') return myList(OPENID, event)
  if (action === 'orderReview') return orderReview(OPENID, event)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function createReview(openid, event) {
  const orderId = String(event.orderId || '').trim()
  const skuId = String(event.skuId || '').trim()
  const rating = normalizeRating(event.rating)
  const content = String(event.content || '').trim().slice(0, 500)
  const images = Array.isArray(event.images)
    ? event.images.map(item => String(item || '').trim()).filter(Boolean).slice(0, 6)
    : []

  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }
  if (!skuId) return { ok: false, msg: 'SKU_ID_REQUIRED' }
  if (!rating) return { ok: false, msg: 'BAD_RATING' }
  if (!content && images.length === 0) return { ok: false, msg: 'CONTENT_REQUIRED' }

  const order = await db.collection('orders').doc(orderId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!order) return { ok: false, msg: 'ORDER_NOT_FOUND' }
  if (order.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }
  if (order.status !== 'done') return { ok: false, msg: 'ORDER_NOT_DONE' }

  const item = (order.items || []).find(row => row.skuId === skuId)
  if (!item) return { ok: false, msg: 'SKU_NOT_IN_ORDER' }

  const existed = await db.collection('reviews')
    .where({ orderId, skuId, userId: openid })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
  if (existed) return { ok: false, msg: 'REVIEW_EXISTS' }

  let security = null
  try {
    const text = await checkText(content)
    const image = await checkImages(images)
    security = { text, image }
  } catch (e) {
    return { ok: false, msg: e.message || 'SECURITY_CHECK_FAILED' }
  }

  const snapshot = item.snapshot || {}
  const auditStatus = shouldCheckSecurity() ? 'approved' : 'approved'
  const added = await db.collection('reviews').add({
    data: {
      orderId,
      skuId,
      spuId: snapshot.spuId || '',
      userId: openid,
      rating,
      content,
      images,
      auditStatus,
      security,
      itemSnapshot: snapshot,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })

  return { ok: true, reviewId: added._id, auditStatus }
}

async function productList(event) {
  const spuId = String(event.spuId || '').trim()
  if (!spuId) return { ok: false, msg: 'SPU_ID_REQUIRED' }
  const reviews = await db.collection('reviews')
    .where({ spuId, auditStatus: 'approved' })
    .orderBy('createdAt', 'desc')
    .limit(20)
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, list: reviews.map(maskReviewUser), summary: reviewSummary(reviews) }
}

async function myList(openid, event) {
  const where = { userId: openid }
  if (event.orderId) where.orderId = String(event.orderId).trim()
  const reviews = await db.collection('reviews')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, list: reviews }
}

async function orderReview(openid, event) {
  const orderId = String(event.orderId || '').trim()
  const skuId = String(event.skuId || '').trim()
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }
  const where = { orderId, userId: openid }
  if (skuId) where.skuId = skuId
  const reviews = await db.collection('reviews')
    .where(where)
    .limit(20)
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, list: reviews }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const status = String(event.auditStatus || '').trim()
  const where = {}
  if (status) where.auditStatus = status
  const reviews = await db.collection('reviews')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(100)
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, list: reviews }
}

async function adminUpdate(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const reviewId = String(event.reviewId || '').trim()
  const auditStatus = String(event.auditStatus || '').trim()
  const auditNote = String(event.auditNote || '').trim().slice(0, 200)
  if (!reviewId || !ADMIN_STATUS.includes(auditStatus)) return { ok: false, msg: 'BAD_PARAMS' }

  await db.collection('reviews').doc(reviewId).update({
    data: {
      auditStatus,
      auditNote,
      auditedAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })
  await writeAdminLog('review.audit', 'review', reviewId, {
    auditStatus,
    hasAuditNote: !!auditNote
  })
  return { ok: true, reviewId, auditStatus }
}

function maskReviewUser(review) {
  return {
    ...review,
    userId: review.userId ? `${String(review.userId).slice(0, 4)}***` : ''
  }
}

function reviewSummary(reviews) {
  const total = reviews.length
  if (total === 0) return { total: 0, avgRating: 0 }
  const sum = reviews.reduce((acc, item) => acc + (item.rating || 0), 0)
  return { total, avgRating: Math.round((sum / total) * 10) / 10 }
}
