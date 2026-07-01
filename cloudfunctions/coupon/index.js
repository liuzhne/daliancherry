// 优惠券：模板领取、用户券列表、按订单金额筛选可用券。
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

function todayString() {
  const date = new Date(Date.now() + 8 * 60 * 60 * 1000)
  return date.toISOString().slice(0, 10)
}

function normalizeAmount(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) return 0
  return n
}

function normalizeStatus(value) {
  return value === 'closed' ? 'closed' : 'active'
}

function normalizeCoupon(event) {
  const title = String(event.title || '').trim().slice(0, 40)
  const thresholdFen = normalizeAmount(event.thresholdFen)
  const amountFen = normalizeAmount(event.amountFen)
  const validFrom = String(event.validFrom || '').trim().slice(0, 10)
  const validTo = String(event.validTo || '').trim().slice(0, 10)
  const totalStock = normalizeAmount(event.totalStock)
  const scope = String(event.scope || 'all').trim().slice(0, 30) || 'all'
  if (!title || amountFen <= 0 || !validFrom || !validTo || validFrom > validTo) return null
  return {
    title,
    type: 'amount',
    thresholdFen,
    amountFen,
    scope,
    status: normalizeStatus(event.status),
    validFrom,
    validTo,
    totalStock
  }
}

function isCouponActive(coupon, today) {
  if (!coupon || coupon.status !== 'active') return false
  if (coupon.validFrom && coupon.validFrom > today) return false
  if (coupon.validTo && coupon.validTo < today) return false
  return true
}

function discountFor(coupon, amountFen) {
  if (!coupon || amountFen < (coupon.thresholdFen || 0)) return 0
  return Math.min(coupon.amountFen || 0, amountFen)
}

exports.main = async (event = {}, context) => {
  const action = event.action || 'templates'
  if (action === 'adminList') return adminList(event)
  if (action === 'adminSave') return adminSave(event)

  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  if (action === 'templates') return templates(OPENID)
  if (action === 'claim') return claim(OPENID, event)
  if (action === 'my') return myCoupons(OPENID, event)
  if (action === 'available') return availableCoupons(OPENID, event)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const list = await db.collection('coupons')
    .orderBy('validTo', 'desc')
    .limit(100)
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, list }
}

async function adminSave(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const coupon = normalizeCoupon(event)
  if (!coupon) return { ok: false, msg: 'BAD_PARAMS' }
  const couponId = String(event.couponId || '').trim() || `coupon_${Date.now()}`
  const existed = await db.collection('coupons').doc(couponId).get()
    .then(r => r.data)
    .catch(() => null)
  const claimedCount = Number(existed && existed.claimedCount || 0)
  if (coupon.totalStock > 0 && coupon.totalStock < claimedCount) {
    return { ok: false, msg: 'STOCK_LT_CLAIMED' }
  }
  await db.collection('coupons').doc(couponId).set({
    data: {
      ...coupon,
      claimedCount,
      updatedAt: db.serverDate()
    }
  })
  await writeAdminLog('coupon.save', 'coupon', couponId, {
    title: coupon.title,
    status: coupon.status,
    thresholdFen: coupon.thresholdFen,
    amountFen: coupon.amountFen,
    totalStock: coupon.totalStock,
    validFrom: coupon.validFrom,
    validTo: coupon.validTo
  })
  return { ok: true, couponId }
}

async function templates(openid) {
  const today = todayString()
  const list = await db.collection('coupons')
    .where({
      status: 'active',
      validFrom: _.lte(today),
      validTo: _.gte(today)
    })
    .orderBy('thresholdFen', 'asc')
    .limit(50)
    .get()
    .then(r => r.data || [])

  const couponIds = list.map(item => item._id).filter(Boolean)
  const claimedMap = {}
  if (couponIds.length > 0) {
    const claimed = await db.collection('user_coupons')
      .where({ userId: openid, couponId: _.in(couponIds) })
      .limit(100)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    claimed.forEach(item => {
      claimedMap[item.couponId] = true
    })
  }

  return {
    ok: true,
    list: list.map(item => ({
      ...item,
      claimed: !!claimedMap[item._id]
    }))
  }
}

async function claim(openid, event) {
  const couponId = String(event.couponId || '').trim()
  if (!couponId) return { ok: false, msg: 'COUPON_ID_REQUIRED' }

  try {
    const result = await db.runTransaction(async transaction => {
      const coupon = await transaction.collection('coupons').doc(couponId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!coupon || !isCouponActive(coupon, todayString())) throw new Error('COUPON_NOT_AVAILABLE')
      if (coupon.totalStock && (coupon.claimedCount || 0) >= coupon.totalStock) throw new Error('COUPON_SOLD_OUT')

      const existed = await transaction.collection('user_coupons')
        .where({ userId: openid, couponId })
        .limit(1)
        .get()
        .then(r => r.data[0])
        .catch(() => null)
      if (existed) throw new Error('COUPON_ALREADY_CLAIMED')

      const added = await transaction.collection('user_coupons').add({
        data: {
          userId: openid,
          couponId,
          status: 'unused',
          claimedAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })
      await transaction.collection('coupons').doc(couponId).update({
        data: {
          claimedCount: _.inc(1),
          updatedAt: db.serverDate()
        }
      })
      return { userCouponId: added._id }
    })
    return { ok: true, ...result }
  } catch (e) {
    return { ok: false, msg: e.message || 'CLAIM_FAILED' }
  }
}

async function myCoupons(openid, event) {
  const status = String(event.status || '').trim()
  const where = { userId: openid }
  if (status) where.status = status
  const userCoupons = await db.collection('user_coupons')
    .where(where)
    .orderBy('claimedAt', 'desc')
    .limit(100)
    .get()
    .then(r => r.data || [])

  return { ok: true, list: await attachCoupons(userCoupons, 0) }
}

async function availableCoupons(openid, event) {
  const amountFen = normalizeAmount(event.amountFen)
  const userCoupons = await db.collection('user_coupons')
    .where({ userId: openid, status: 'unused' })
    .orderBy('claimedAt', 'desc')
    .limit(100)
    .get()
    .then(r => r.data || [])

  const list = await attachCoupons(userCoupons, amountFen)
  return {
    ok: true,
    list: list
      .filter(item => item.canUse)
      .sort((a, b) => b.discountFen - a.discountFen)
  }
}

async function attachCoupons(userCoupons, amountFen) {
  const couponIds = Array.from(new Set(userCoupons.map(item => item.couponId).filter(Boolean)))
  const couponMap = {}
  if (couponIds.length > 0) {
    const coupons = await db.collection('coupons')
      .where({ _id: _.in(couponIds) })
      .limit(100)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    coupons.forEach(coupon => {
      couponMap[coupon._id] = coupon
    })
  }

  const today = todayString()
  return userCoupons.map(item => {
    const coupon = couponMap[item.couponId] || null
    const active = isCouponActive(coupon, today)
    const discountFen = active ? discountFor(coupon, amountFen) : 0
    return {
      ...item,
      coupon,
      canUse: item.status === 'unused' && active && discountFen > 0,
      discountFen,
      reason: active ? (discountFen > 0 ? '' : '未达到使用门槛') : '优惠券不可用'
    }
  })
}
