// 下单：事务内校验库存并原子扣减（现货扣 skus.stock / 预售扣 batch.quotaStock），创建订单
// 注意：金额单位为「分」。支付在后续 pay 云函数对接微信支付。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const DEFAULT_SHIPPING_TEMPLATE = {
  name: '默认冷链运费',
  rules: [
    {
      name: '全国冷链',
      regions: ['*'],
      firstWeightJin: 3,
      firstFeeFen: 1200,
      extraWeightJin: 1,
      extraFeeFen: 300,
      remoteSurchargeFen: 0,
      freeThresholdFen: 19800,
      memberFreeThresholdFen: {
        silver: 16800,
        gold: 12800,
        black: 0
      }
    }
  ]
}

function parseWeightJin(value) {
  const text = String(value || '').trim()
  const match = text.match(/(\d+(?:\.\d+)?)/)
  if (!match) return 1
  const n = Number(match[1])
  if (!Number.isFinite(n) || n <= 0) return 1
  if (/kg|KG|公斤|千克/.test(text)) return n * 2
  return n
}

function addressRegionText(address) {
  if (!address) return ''
  return [address.province, address.city, address.district].filter(Boolean).join(' ')
}

function regionMatches(address, regions) {
  if (!Array.isArray(regions) || regions.length === 0) return false
  if (regions.includes('*')) return true
  const text = addressRegionText(address)
  return regions.some(region => {
    const value = String(region || '').trim()
    return value && (text.includes(value) || value.includes(address.province))
  })
}

function pickShippingRule(template, address) {
  const rules = Array.isArray(template && template.rules) ? template.rules : []
  return rules.find(rule => regionMatches(address, rule.regions)) || rules.find(rule => {
    return Array.isArray(rule.regions) && rule.regions.includes('*')
  }) || DEFAULT_SHIPPING_TEMPLATE.rules[0]
}

function memberFreeThreshold(rule, memberLevel) {
  const map = rule.memberFreeThresholdFen || {}
  const value = map[memberLevel]
  return value == null ? Number(rule.freeThresholdFen || 0) : Number(value)
}

function calcFreight(amountFen, address, orderItems, user, template) {
  const totalWeightJin = orderItems.reduce((sum, item) => {
    const snapshot = item.snapshot || {}
    return sum + parseWeightJin(snapshot.weight || snapshot.pack) * (item.qty || 0)
  }, 0)
  const rule = pickShippingRule(template || DEFAULT_SHIPPING_TEMPLATE, address || {})
  const memberLevel = user && user.memberLevel ? user.memberLevel : 'normal'
  const freeThresholdFen = memberFreeThreshold(rule, memberLevel)
  if (freeThresholdFen >= 0 && amountFen >= freeThresholdFen) {
    return {
      freightFen: 0,
      freeShipping: true,
      freeThresholdFen,
      ruleName: rule.name || '冷链运费',
      totalWeightJin,
      remoteSurchargeFen: Number(rule.remoteSurchargeFen || 0)
    }
  }

  const firstWeight = Math.max(0.1, Number(rule.firstWeightJin || 1))
  const extraWeight = Math.max(0.1, Number(rule.extraWeightJin || 1))
  const overWeight = Math.max(0, totalWeightJin - firstWeight)
  const extraSteps = Math.ceil(overWeight / extraWeight)
  const freightFen = Number(rule.firstFeeFen || 0) +
    extraSteps * Number(rule.extraFeeFen || 0) +
    Number(rule.remoteSurchargeFen || 0)

  return {
    freightFen: Math.max(0, freightFen),
    freeShipping: false,
    freeThresholdFen,
    ruleName: rule.name || '冷链运费',
    totalWeightJin,
    remoteSurchargeFen: Number(rule.remoteSurchargeFen || 0)
  }
}

function todayString() {
  const date = new Date(Date.now() + 8 * 60 * 60 * 1000)
  return date.toISOString().slice(0, 10)
}

function isCouponActive(coupon, today) {
  if (!coupon || coupon.status !== 'active') return false
  if (coupon.validFrom && coupon.validFrom > today) return false
  if (coupon.validTo && coupon.validTo < today) return false
  return true
}

function isGiftcardExpired(card) {
  if (!card || !card.expiresAt) return false
  return card.expiresAt < todayString()
}

function canUseMemberPrice(user) {
  return !!(user && user.memberLevel && user.memberLevel !== 'normal')
}

function effectivePriceFen(sku, user) {
  const base = Number(sku.priceFen || 0)
  const member = Number(sku.memberPriceFen || 0)
  if (canUseMemberPrice(user) && member > 0 && member < base) return member
  return base
}

function isDepositBatch(batch) {
  const payType = String(batch && batch.payType || '').trim()
  return payType === '定金' || payType.toLowerCase() === 'deposit'
}

function depositFenForLine(lineAmountFen, qty, batch) {
  const perItemDepositFen = Number(batch && batch.depositFen || 0)
  if (perItemDepositFen > 0) return Math.min(lineAmountFen, perItemDepositFen * qty)
  const rate = Number(batch && (batch.depositRate || batch.depositPercent) || 20)
  const safeRate = Number.isFinite(rate) && rate > 0 && rate < 100 ? rate : 20
  return Math.max(1, Math.min(lineAmountFen, Math.round(lineAmountFen * safeRate / 100)))
}

async function getOrCreateUser(openid) {
  const existed = await db.collection('users')
    .where({ openid })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
  if (existed) return existed

  await db.collection('users').add({
    data: {
      openid,
      unionid: '',
      nickName: '樱桃用户',
      avatarUrl: '',
      phone: '',
      memberLevel: 'normal',
      points: 0,
      paidAmountFen: 0,
      paidOrderCount: 0,
      createdAt: db.serverDate()
    }
  })
  return db.collection('users')
    .where({ openid })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
}

async function loadShippingTemplate() {
  return db.collection('shipping_templates')
    .where({ status: 'active' })
    .orderBy('sort', 'asc')
    .limit(1)
    .get()
    .then(r => r.data[0] || DEFAULT_SHIPPING_TEMPLATE)
    .catch(() => DEFAULT_SHIPPING_TEMPLATE)
}

function normalizeQty(qty) {
  const n = Number(qty)
  if (!Number.isInteger(n) || n < 1) return 0
  return n
}

function normalizeItems(event) {
  const rawItems = Array.isArray(event.items)
    ? event.items
    : [{ skuId: event.skuId, qty: event.qty || 1 }]
  const map = {}
  rawItems.forEach(item => {
    const skuId = String((item && item.skuId) || '').trim()
    const qty = normalizeQty(item && item.qty)
    if (!skuId || qty < 1) return
    map[skuId] = (map[skuId] || 0) + qty
  })
  return Object.keys(map).slice(0, 20).map(skuId => ({ skuId, qty: map[skuId] }))
}

function normalizeAddress(address) {
  if (!address || typeof address !== 'object') return null
  const normalized = {
    name: String(address.name || '').trim(),
    phone: String(address.phone || '').trim(),
    province: String(address.province || '').trim(),
    city: String(address.city || '').trim(),
    district: String(address.district || '').trim(),
    detail: String(address.detail || '').trim()
  }
  if (!normalized.name || !normalized.phone || !normalized.detail) return null
  return normalized
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { giftMessage = '' } = event
  const itemsInput = normalizeItems(event)
  const address = normalizeAddress(event.address)
  const cartItemIds = Array.isArray(event.cartItemIds)
    ? event.cartItemIds.map(id => String(id || '').trim()).filter(Boolean).slice(0, 50)
    : []
  const userCouponId = String(event.userCouponId || '').trim()
  const giftcardId = String(event.giftcardId || '').trim()

  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }
  if (itemsInput.length === 0) return { ok: false, msg: 'BAD_PARAMS' }
  if (!address) return { ok: false, msg: 'NO_ADDRESS' }

  try {
    const user = await getOrCreateUser(OPENID)
    const shippingTemplate = await loadShippingTemplate()
    const result = await db.runTransaction(async transaction => {
      const orderItems = []
      let originAmountFen = 0
      let amountFen = 0
      let memberDiscountFen = 0
      let depositAmountFen = 0
      let depositItemCount = 0
      const types = new Set()
      const batchIds = new Set()

      for (const input of itemsInput) {
        const { skuId, qty } = input
        const sku = await transaction.collection('skus').doc(skuId).get()
          .then(r => r.data)
          .catch(() => null)
        if (!sku) throw new Error('SKU_NOT_FOUND')
        if (sku.limitPerUser && qty > sku.limitPerUser) throw new Error('OVER_LIMIT')

        const product = await transaction.collection('products').doc(sku.spuId).get()
          .then(r => r.data)
          .catch(() => null)
        if (!product) throw new Error('PRODUCT_NOT_FOUND')
        if (!product.onSale) throw new Error('OFF_SALE')

        const isPresale = !!sku.batchId
        types.add(isPresale ? 'presale' : 'stock')
        if (sku.batchId) batchIds.add(sku.batchId)

        // 库存校验 + 原子扣减
        if (isPresale) {
          const batch = await transaction.collection('presale_batches').doc(sku.batchId).get()
            .then(r => r.data)
            .catch(() => null)
          if (!batch || batch.status !== 'active') throw new Error('BATCH_CLOSED')
          if (batch.quotaStock < qty) throw new Error('STOCK_NOT_ENOUGH')
          await transaction.collection('presale_batches').doc(sku.batchId).update({
            data: { quotaStock: _.inc(-qty) }
          })
          sku.batchSnapshot = {
            batchId: sku.batchId,
            wave: batch.wave || '',
            shipStart: batch.shipStart || '',
            shipEnd: batch.shipEnd || '',
            payType: batch.payType || '全款',
            depositRate: Number(batch.depositRate || batch.depositPercent || 0),
            depositFen: Number(batch.depositFen || 0)
          }
        } else {
          if (sku.stock < qty) throw new Error('STOCK_NOT_ENOUGH')
          await transaction.collection('skus').doc(skuId).update({
            data: { stock: _.inc(-qty) }
          })
        }

        const priceFen = effectivePriceFen(sku, user)
        const originalLineFen = (sku.priceFen || 0) * qty
        const lineAmountFen = priceFen * qty
        originAmountFen += originalLineFen
        amountFen += lineAmountFen
        memberDiscountFen += Math.max(0, originalLineFen - lineAmountFen)
        const itemDepositFen = isDepositBatch(sku.batchSnapshot)
          ? depositFenForLine(lineAmountFen, qty, sku.batchSnapshot)
          : 0
        if (itemDepositFen > 0) {
          depositAmountFen += itemDepositFen
          depositItemCount += 1
        }
        orderItems.push({
          skuId,
          qty,
          priceFen,
          originalPriceFen: sku.priceFen || 0,
          memberPriceFen: sku.memberPriceFen || 0,
          memberDiscountFen: Math.max(0, originalLineFen - lineAmountFen),
          lineAmountFen,
          depositFen: itemDepositFen,
          batchId: sku.batchId || null,
          batchSnapshot: sku.batchSnapshot || null,
          snapshot: {
            spuId: sku.spuId,
            title: product.title,
            variety: product.variety,
            cover: product.cover || '',
            grade: sku.grade,
            gradeMm: sku.gradeMm,
            pack: sku.pack,
            weight: sku.weight,
            isGift: !!sku.isGift,
            originalPriceFen: sku.priceFen || 0,
            memberPriceFen: sku.memberPriceFen || 0
          }
        })
      }

      const shippingQuote = calcFreight(amountFen, address, orderItems, user, shippingTemplate)
      const freightFen = shippingQuote.freightFen
      const isDepositOrder = depositItemCount > 0
      if (isDepositOrder && (types.size !== 1 || !types.has('presale') || batchIds.size !== 1 || depositItemCount !== orderItems.length)) {
        throw new Error('DEPOSIT_MIXED_UNSUPPORTED')
      }
      if (isDepositOrder && (userCouponId || giftcardId)) {
        throw new Error('DEPOSIT_DISCOUNT_UNSUPPORTED')
      }
      let discountFen = 0
      let couponSnapshot = null
      if (userCouponId && !isDepositOrder) {
        const userCoupon = await transaction.collection('user_coupons').doc(userCouponId).get()
          .then(r => r.data)
          .catch(() => null)
        if (!userCoupon) throw new Error('COUPON_NOT_FOUND')
        if (userCoupon.userId !== OPENID || userCoupon.status !== 'unused') throw new Error('COUPON_NOT_AVAILABLE')

        const coupon = await transaction.collection('coupons').doc(userCoupon.couponId).get()
          .then(r => r.data)
          .catch(() => null)
        if (!isCouponActive(coupon, todayString())) throw new Error('COUPON_NOT_AVAILABLE')
        if (amountFen < (coupon.thresholdFen || 0)) throw new Error('COUPON_THRESHOLD_NOT_MET')

        discountFen = Math.min(coupon.amountFen || 0, amountFen)
        couponSnapshot = {
          couponId: userCoupon.couponId,
          title: coupon.title,
          thresholdFen: coupon.thresholdFen || 0,
          amountFen: coupon.amountFen || 0,
          discountFen
        }
      }
      let giftcardDeductFen = 0
      let giftcardNo = ''
      let giftcardSnapshot = null
      if (giftcardId && !isDepositOrder) {
        const giftcard = await transaction.collection('giftcards').doc(giftcardId).get()
          .then(r => r.data)
          .catch(() => null)
        if (!giftcard) throw new Error('GIFTCARD_NOT_FOUND')
        if (giftcard.ownerId !== OPENID) throw new Error('GIFTCARD_NOT_AVAILABLE')
        if (giftcard.type !== 'balance') throw new Error('GIFTCARD_TYPE_UNSUPPORTED')
        if (giftcard.status !== 'active' || isGiftcardExpired(giftcard)) throw new Error('GIFTCARD_NOT_AVAILABLE')
        const balanceFen = Number(giftcard.balanceFen || 0)
        if (balanceFen <= 0) throw new Error('GIFTCARD_EMPTY')

        const beforeGiftcardPayFen = Math.max(0, amountFen + freightFen - discountFen)
        giftcardDeductFen = Math.min(balanceFen, beforeGiftcardPayFen)
        if (giftcardDeductFen <= 0) throw new Error('GIFTCARD_NOT_NEEDED')
        giftcardNo = giftcard.cardNo || ''
        const balanceAfterFen = balanceFen - giftcardDeductFen
        giftcardSnapshot = {
          giftcardId,
          cardNo: giftcard.cardNo || '',
          title: giftcard.title || '礼品卡',
          balanceFen,
          deductFen: giftcardDeductFen,
          balanceAfterFen
        }
      }

      const totalDueFen = Math.max(0, amountFen + freightFen - discountFen - giftcardDeductFen)
      const finalPayAmountFen = isDepositOrder ? Math.max(0, totalDueFen - depositAmountFen) : 0
      const payAmountFen = isDepositOrder ? depositAmountFen : totalDueFen
      const type = types.size === 1 ? Array.from(types)[0] : 'mixed'
      const batchId = batchIds.size === 1 ? Array.from(batchIds)[0] : null

      const order = {
        userId: OPENID,
        items: orderItems,
        originAmountFen,
        amountFen, freightFen, discountFen, payAmountFen,
        giftcardDeductFen,
        giftcardId: giftcardId || null,
        giftcardNo,
        giftcardType: giftcardId ? 'balance' : '',
        giftcardSnapshot,
        memberDiscountFen,
        memberLevel: user && user.memberLevel ? user.memberLevel : 'normal',
        userCouponId: userCouponId || null,
        couponSnapshot,
        shippingQuote,
        addressSnapshot: address,
        type,
        batchId,
        presalePaymentMode: isDepositOrder ? 'deposit' : (type === 'presale' ? 'full' : ''),
        paymentStage: isDepositOrder ? 'deposit' : 'full',
        totalDueFen,
        depositAmountFen: isDepositOrder ? depositAmountFen : 0,
        depositPaidFen: 0,
        finalPayAmountFen,
        finalPaidFen: 0,
        finalStatus: isDepositOrder ? 'unpaid' : 'not_required',
        status: payAmountFen > 0 ? 'pending' : 'paid', // pending -> paid -> shipped -> done
        giftMessage: String(giftMessage || '').trim().slice(0, 80),
        paidAt: payAmountFen > 0 ? null : db.serverDate(),
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
      const added = await transaction.collection('orders').add({ data: order })
      if (userCouponId) {
        await transaction.collection('user_coupons').doc(userCouponId).update({
          data: {
            status: 'used',
            usedOrderId: added._id,
            usedAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        })
      }
      if (giftcardId && giftcardDeductFen > 0) {
        const balanceAfterFen = giftcardSnapshot ? giftcardSnapshot.balanceAfterFen : 0
        const nextStatus = balanceAfterFen > 0 ? 'active' : 'redeemed'
        await transaction.collection('giftcards').doc(giftcardId).update({
          data: {
            balanceFen: _.inc(-giftcardDeductFen),
            status: nextStatus,
            redeemLogs: _.push({
              type: 'order_deduct',
              orderId: added._id,
              userId: OPENID,
              amountFen: giftcardDeductFen,
              createdAt: new Date()
            }),
            updatedAt: db.serverDate()
          }
        })
        await transaction.collection('giftcard_logs').add({
          data: {
            giftcardId,
            cardNo: giftcardNo,
            userId: OPENID,
            orderId: added._id,
            type: 'order_deduct',
            cardType: 'balance',
            amountFen: giftcardDeductFen,
            balanceAfterFen,
            operator: 'user',
            source: 'createOrder',
            remark: '普通订单抵扣',
            createdAt: db.serverDate()
          }
        }).catch(() => null)
      }
      if (payAmountFen === 0) {
        await transaction.collection('payments').doc(`pay_${added._id}`).set({
          data: {
            orderId: added._id,
            userId: OPENID,
            amountFen: 0,
            status: 'paid',
            source: giftcardDeductFen > 0 ? 'giftcard_balance' : 'zero',
            paidAt: db.serverDate()
          }
        })
      }
      return {
        orderId: added._id,
        payAmountFen,
        freightFen,
        giftcardDeductFen,
        shippingQuote,
        type: order.type,
        status: order.status,
        presalePaymentMode: order.presalePaymentMode,
        depositAmountFen: order.depositAmountFen,
        finalPayAmountFen: order.finalPayAmountFen
      }
    })

    if (cartItemIds.length > 0) {
      await db.collection('cart_items')
        .where({ _id: _.in(cartItemIds), userId: OPENID })
        .remove()
        .catch(() => null)
    }

    return { ok: true, ...result }
  } catch (e) {
    return { ok: false, msg: e.message || 'CREATE_FAILED' }
  }
}
