const cloud = require('wx-server-sdk')
const crypto = require('crypto')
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

async function writeGiftcardLog(data) {
  return db.collection('giftcard_logs').add({
    data: {
      ...data,
      createdAt: db.serverDate()
    }
  }).catch(() => null)
}

function secretSalt() {
  return process.env.GIFTCARD_SECRET_SALT || process.env.ADMIN_KEY || 'zzx-giftcard'
}

function hashSecret(cardNo, secret) {
  return crypto
    .createHash('sha256')
    .update(`${cardNo}:${secret}:${secretSalt()}`)
    .digest('hex')
}

function randomDigits(length) {
  let text = ''
  while (text.length < length) {
    text += String(crypto.randomInt(0, 10))
  }
  return text
}

function randomSecret() {
  return crypto.randomBytes(4).toString('hex').toUpperCase()
}

function randomRefundNo() {
  return `GCR${new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(2, 10).replace(/-/g, '')}${randomDigits(8)}`
}

function randomShareToken() {
  return crypto.randomBytes(18)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function shareTokenId(token) {
  return `gcs_${crypto
    .createHash('sha256')
    .update(`share:${token}:${secretSalt()}`)
    .digest('hex')
    .slice(0, 32)}`
}

function secretCipherKey() {
  return crypto.createHash('sha256').update(secretSalt()).digest()
}

function encryptSecret(secret) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', secretCipherKey(), iv)
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join(':')
}

function decryptSecret(secretCipher) {
  try {
    const [ivText, tagText, encryptedText] = String(secretCipher || '').split(':')
    if (!ivText || !tagText || !encryptedText) return ''
    const decipher = crypto.createDecipheriv('aes-256-gcm', secretCipherKey(), Buffer.from(ivText, 'base64'))
    decipher.setAuthTag(Buffer.from(tagText, 'base64'))
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedText, 'base64')),
      decipher.final()
    ]).toString('utf8')
  } catch (e) {
    return ''
  }
}

function normalizeCardType(value) {
  return value === 'balance' ? 'balance' : 'sku_right'
}

function normalizeAmountFen(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n <= 0 || n > 99999999) return 0
  return n
}

function normalizeRefundMethod(value) {
  return value === 'wechat' ? 'wechat' : 'manual'
}

function maskCard(card) {
  if (!card) return null
  const { secretHash, secretCipher, ...safe } = card
  return {
    ...safe,
    secretHash: undefined,
    secretCipher: undefined,
    maskedCardNo: card.cardNo ? `${card.cardNo.slice(0, 4)} **** ${card.cardNo.slice(-4)}` : ''
  }
}

function maskPurchasedCard(card) {
  const safe = maskCard(card)
  if (!safe) return null
  const canShare = card.status === 'active' && !card.ownerId && card.secretCipher
  return {
    ...safe,
    canShare,
    secret: canShare ? decryptSecret(card.secretCipher) : ''
  }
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

function isExpired(card) {
  if (!card || !card.expiresAt) return false
  const today = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return card.expiresAt < today
}

function canRefundCard(card) {
  if (!card || card.status !== 'active') return false
  if (card.redeemedOrderId) return false
  if (card.refundNo || card.refundedAt) return false
  if (card.type === 'balance') return Number(card.balanceFen || 0) > 0
  return true
}

function refundableAmountFen(card) {
  if (!canRefundCard(card)) return 0
  if (card.type === 'balance') return Number(card.balanceFen || 0)
  return Number(card.initialAmountFen || card.initialBalanceFen || 0)
}

exports.main = async (event = {}, context) => {
  const action = event.action || 'my'
  if (action === 'adminIssue') return adminIssue(event)
  if (action === 'adminLogs') return adminLogs(event)
  if (action === 'adminList') return adminList(event)
  if (action === 'adminRefund') return adminRefund(event)
  if (action === 'adminReconcile') return adminReconcile(event)

  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  if (action === 'bind') return bindCard(OPENID, event)
  if (action === 'my') return myCards(OPENID)
  if (action === 'detail') return cardDetail(OPENID, event)
  if (action === 'redeem') return redeemCard(OPENID, event)
  if (action === 'createPurchaseOrder') return createPurchaseOrder(OPENID, event)
  if (action === 'createShare') return createShare(OPENID, event)
  if (action === 'claimShare') return claimShare(OPENID, event)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function adminIssue(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const cardType = normalizeCardType(event.cardType || event.type)
  const skuId = String(event.skuId || '').trim()
  const qty = Math.max(1, Math.min(20, Number(event.qty || 1)))
  const title = String(event.title || '').trim().slice(0, 40)
  const expiresAt = String(event.expiresAt || '').trim()
  const note = String(event.note || '').trim().slice(0, 120)
  const amountFen = normalizeAmountFen(event.amountFen)
  if (cardType === 'sku_right' && !skuId) return { ok: false, msg: 'SKU_ID_REQUIRED' }
  if (cardType === 'sku_right' && !Number.isInteger(qty)) return { ok: false, msg: 'BAD_PARAMS' }
  if (cardType === 'balance' && !amountFen) return { ok: false, msg: 'BAD_AMOUNT' }

  let sku = null
  let product = null
  if (cardType === 'sku_right') {
    sku = await db.collection('skus').doc(skuId).get()
      .then(r => r.data)
      .catch(() => null)
    if (!sku) return { ok: false, msg: 'SKU_NOT_FOUND' }
    product = await db.collection('products').doc(sku.spuId).get()
      .then(r => r.data)
      .catch(() => null)
    if (!product) return { ok: false, msg: 'PRODUCT_NOT_FOUND' }
  }

  const cardNo = `GC${new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(2, 10).replace(/-/g, '')}${randomDigits(8)}`
  const secret = randomSecret()
  const card = {
    cardNo,
    secretHash: hashSecret(cardNo, secret),
    type: cardType,
    status: 'active',
    buyerId: 'admin',
    ownerId: '',
    title: title || (cardType === 'balance' ? `真正鲜储值卡 ¥${(amountFen / 100).toFixed(2)}` : `${product.title} ${sku.grade} ${sku.pack}`),
    skuId: cardType === 'sku_right' ? skuId : '',
    qty: cardType === 'sku_right' ? qty : 0,
    balanceFen: cardType === 'balance' ? amountFen : 0,
    initialBalanceFen: cardType === 'balance' ? amountFen : 0,
    skuSnapshot: cardType === 'sku_right' ? {
      spuId: sku.spuId,
      title: product.title,
      variety: product.variety,
      cover: product.cover || '',
      grade: sku.grade,
      gradeMm: sku.gradeMm,
      pack: sku.pack,
      weight: sku.weight,
      isGift: !!sku.isGift,
      priceFen: sku.priceFen || 0
    } : null,
    redeemLogs: [],
    expiresAt,
    note,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  }
  const added = await db.collection('giftcards').add({ data: card })
  await writeGiftcardLog({
    giftcardId: added._id,
    cardNo,
    type: 'issue',
    cardType,
    amountFen: cardType === 'balance' ? amountFen : 0,
    balanceAfterFen: cardType === 'balance' ? amountFen : 0,
    qty: cardType === 'sku_right' ? qty : 0,
    operator: 'admin',
    source: 'mini_admin',
    remark: '运营发卡'
  })
  await writeAdminLog('giftcard.issue', 'giftcard', added._id, {
    cardNo,
    cardType,
    skuId: cardType === 'sku_right' ? skuId : undefined,
    qty: cardType === 'sku_right' ? qty : undefined,
    amountFen: cardType === 'balance' ? amountFen : undefined,
    title: card.title,
    expiresAt
  })
  return {
    ok: true,
    giftcardId: added._id,
    card: maskCard({ _id: added._id, ...card }),
    secret
  }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const status = String(event.status || '').trim()
  const cardType = String(event.cardType || event.type || '').trim()
  const cardNo = String(event.cardNo || '').trim().toUpperCase()
  const where = {}
  if (status) where.status = status
  if (cardType) where.type = cardType
  if (cardNo) where.cardNo = cardNo

  const list = await db.collection('giftcards')
    .where(where)
    .orderBy('updatedAt', 'desc')
    .limit(Math.min(100, Math.max(1, Number(event.limit || 50))))
    .get()
    .then(r => r.data || [])
    .catch(() => [])

  return {
    ok: true,
    list: list.map(card => ({
      ...maskCard(card),
      refundable: canRefundCard(card),
      refundableAmountFen: refundableAmountFen(card)
    }))
  }
}

async function adminRefund(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const giftcardId = String(event.giftcardId || '').trim()
  const reason = String(event.reason || '').trim().slice(0, 120)
  const method = normalizeRefundMethod(event.method)
  if (!giftcardId) return { ok: false, msg: 'CARD_ID_REQUIRED' }
  if (!reason) return { ok: false, msg: 'REASON_REQUIRED' }
  if (method === 'wechat' && process.env.REFUND_ENABLED !== 'true') {
    return { ok: false, msg: 'WECHAT_REFUND_NOT_CONFIGURED' }
  }

  try {
    let result = null
    await db.runTransaction(async transaction => {
      const card = await transaction.collection('giftcards').doc(giftcardId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!card) throw new Error('CARD_NOT_FOUND')
      if (!canRefundCard(card)) throw new Error('CARD_NOT_REFUNDABLE')

      const requestedAmountFen = normalizeAmountFen(event.refundAmountFen)
      const defaultAmountFen = refundableAmountFen(card)
      const refundAmountFen = requestedAmountFen || defaultAmountFen
      if (!refundAmountFen || refundAmountFen <= 0) throw new Error('BAD_AMOUNT')
      if (card.type === 'balance' && refundAmountFen > Number(card.balanceFen || 0)) {
        throw new Error('REFUND_GT_BALANCE')
      }

      const refundNo = randomRefundNo()
      const refundId = `refund_giftcard_${giftcardId}`
      const userId = card.ownerId || (card.buyerId === 'admin' ? '' : card.buyerId) || ''
      const purchaseOrderId = card.purchaseOrderId || ''
      const orderPayAmountFen = Number(card.initialBalanceFen || card.balanceFen || 0)
      const refundStatus = method === 'wechat' ? 'pending' : 'succeeded'

      await transaction.collection('giftcards').doc(giftcardId).update({
        data: {
          status: method === 'wechat' ? 'refund_pending' : 'refunded',
          balanceFen: card.type === 'balance' ? 0 : Number(card.balanceFen || 0),
          refundNo,
          refundAmountFen,
          refundMethod: method,
          refundReason: reason,
          refundedAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })

      await transaction.collection('refunds').doc(refundId).set({
        data: {
          refundNo,
          orderId: purchaseOrderId,
          aftersaleId: '',
          giftcardId,
          cardNo: card.cardNo || '',
          userId,
          amountFen: refundAmountFen,
          method,
          reason,
          status: refundStatus,
          source: 'giftcard',
          operator: 'admin',
          orderPayAmountFen,
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })

      if (purchaseOrderId) {
        const orderUpdate = {
          giftcardRefundNo: refundNo,
          giftcardRefundAmountFen: refundAmountFen,
          giftcardRefundAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
        if (refundAmountFen >= Number(card.initialBalanceFen || 0)) {
          orderUpdate.status = method === 'wechat' ? 'aftersale' : 'refunded'
        }
        await transaction.collection('orders').doc(purchaseOrderId).update({ data: orderUpdate }).catch(() => null)
      }

      await transaction.collection('giftcard_logs').add({
        data: {
          giftcardId,
          cardNo: card.cardNo || '',
          userId,
          orderId: purchaseOrderId,
          type: method === 'wechat' ? 'refund_pending' : 'refund',
          cardType: card.type || '',
          amountFen: refundAmountFen,
          balanceAfterFen: card.type === 'balance' ? 0 : Number(card.balanceFen || 0),
          qty: 0,
          operator: 'admin',
          source: 'mini_admin',
          remark: reason,
          createdAt: db.serverDate()
        }
      }).catch(() => null)

      result = { giftcardId, refundId, refundNo, refundAmountFen, status: refundStatus }
    })

    await db.collection('giftcard_shares')
      .where({ giftcardId, status: 'active' })
      .update({
        data: {
          status: 'expired',
          expireReason: 'giftcard_refunded',
          updatedAt: db.serverDate()
        }
      })
      .catch(() => null)

    await writeAdminLog('giftcard.refund', 'giftcard', giftcardId, {
      refundNo: result.refundNo,
      refundAmountFen: result.refundAmountFen,
      method,
      reason
    })

    return { ok: true, ...result }
  } catch (e) {
    return { ok: false, msg: e.message || 'REFUND_FAILED' }
  }
}

async function adminReconcile(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const [cards, logs, refunds] = await Promise.all([
    db.collection('giftcards')
      .orderBy('createdAt', 'desc')
      .limit(1000)
      .get()
      .then(r => r.data || [])
      .catch(() => []),
    db.collection('giftcard_logs')
      .orderBy('createdAt', 'desc')
      .limit(1000)
      .get()
      .then(r => r.data || [])
      .catch(() => []),
    db.collection('refunds')
      .where({ source: 'giftcard' })
      .orderBy('createdAt', 'desc')
      .limit(200)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
  ])

  const statusCount = {}
  const typeCount = {}
  cards.forEach(card => {
    const status = card.status || 'unknown'
    const type = card.type || 'unknown'
    statusCount[status] = (statusCount[status] || 0) + 1
    typeCount[type] = (typeCount[type] || 0) + 1
  })

  const sumLogs = type => logs
    .filter(log => log.type === type)
    .reduce((total, log) => total + Number(log.amountFen || 0), 0)
  const balanceCards = cards.filter(card => card.type === 'balance')
  const availableBalanceCards = balanceCards.filter(card => ['active', 'refund_pending'].includes(card.status))
  const refundAmountFen = refunds
    .filter(refund => refund.status !== 'failed')
    .reduce((total, refund) => total + Number(refund.amountFen || 0), 0)

  return {
    ok: true,
    summary: {
      cardCount: cards.length,
      statusCount,
      typeCount,
      issuedAmountFen: balanceCards.reduce((total, card) => total + Number(card.initialBalanceFen || 0), 0),
      remainingBalanceFen: availableBalanceCards.reduce((total, card) => total + Number(card.balanceFen || 0), 0),
      purchaseIssuedFen: sumLogs('purchase_issue'),
      adminIssuedFen: logs
        .filter(log => log.type === 'issue' && log.cardType === 'balance')
        .reduce((total, log) => total + Number(log.amountFen || 0), 0),
      orderDeductFen: sumLogs('order_deduct'),
      cancelReturnFen: sumLogs('order_cancel_return') + sumLogs('order_timeout_return'),
      redeemedFen: sumLogs('redeem'),
      refundedFen: refundAmountFen,
      refundCount: refunds.length
    },
    recentRefunds: refunds.slice(0, 20)
  }
}

async function bindCard(openid, event) {
  const cardNo = String(event.cardNo || '').trim().toUpperCase()
  const secret = String(event.secret || '').trim().toUpperCase()
  if (!cardNo || !secret) return { ok: false, msg: 'BAD_PARAMS' }

  try {
    const found = await db.collection('giftcards')
      .where({ cardNo })
      .limit(1)
      .get()
      .then(r => r.data[0] || null)
      .catch(() => null)
    if (!found) return { ok: false, msg: 'CARD_NOT_FOUND' }

    let bound = null
    await db.runTransaction(async transaction => {
      const card = await transaction.collection('giftcards').doc(found._id).get()
        .then(r => r.data)
        .catch(() => null)
      if (!card) throw new Error('CARD_NOT_FOUND')
      if (card.secretHash !== hashSecret(cardNo, secret)) throw new Error('CARD_SECRET_INVALID')
      if (card.status !== 'active') throw new Error('CARD_NOT_ACTIVE')
      if (isExpired(card)) throw new Error('CARD_EXPIRED')
      if (card.ownerId && card.ownerId !== openid) throw new Error('CARD_BOUND')

      if (!card.ownerId) {
        await transaction.collection('giftcards').doc(found._id).update({
          data: {
            ownerId: openid,
            boundAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        })
        await transaction.collection('giftcard_logs').add({
          data: {
            giftcardId: found._id,
            cardNo: card.cardNo,
            userId: openid,
            type: 'bind',
            cardType: card.type || '',
            amountFen: 0,
            balanceAfterFen: Number(card.balanceFen || 0),
            operator: 'user',
            source: 'mini_user',
            remark: '用户绑定',
            createdAt: db.serverDate()
          }
        }).catch(() => null)
        card.ownerId = openid
      }
      card._id = found._id
      bound = card
    })
    return { ok: true, card: maskCard(bound) }
  } catch (e) {
    return { ok: false, msg: e.message || 'BIND_FAILED' }
  }
}

async function myCards(openid) {
  const [cards, purchased] = await Promise.all([
    db.collection('giftcards')
      .where({ ownerId: openid })
      .orderBy('updatedAt', 'desc')
      .limit(50)
      .get()
      .then(r => r.data || [])
      .catch(() => []),
    db.collection('giftcards')
      .where({ buyerId: openid, purchaseSource: 'user_purchase' })
      .orderBy('updatedAt', 'desc')
      .limit(50)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
  ])
  const cardIds = cards.map(card => card._id).filter(Boolean)
  const logMap = {}
  if (cardIds.length > 0) {
    const logs = await db.collection('giftcard_logs')
      .where({ giftcardId: _.in(cardIds), userId: openid })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    logs.forEach(log => {
      if (!logMap[log.giftcardId]) logMap[log.giftcardId] = []
      if (logMap[log.giftcardId].length < 3) logMap[log.giftcardId].push(log)
    })
  }
  return {
    ok: true,
    list: cards.map(card => ({
      ...maskCard(card),
      recentLogs: logMap[card._id] || []
    })),
    purchased: purchased.map(maskPurchasedCard)
  }
}

async function createPurchaseOrder(openid, event) {
  const amountFen = normalizeAmountFen(event.amountFen)
  const giftMessage = String(event.giftMessage || '').trim().slice(0, 80)
  if (!amountFen) return { ok: false, msg: 'BAD_AMOUNT' }

  try {
    const result = await db.runTransaction(async transaction => {
      const cardNo = `GC${new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(2, 10).replace(/-/g, '')}${randomDigits(8)}`
      const secret = randomSecret()
      const title = `真正鲜储值卡 ¥${(amountFen / 100).toFixed(2)}`
      const card = {
        cardNo,
        secretHash: hashSecret(cardNo, secret),
        secretCipher: encryptSecret(secret),
        type: 'balance',
        status: 'pending_payment',
        buyerId: openid,
        ownerId: '',
        purchaseSource: 'user_purchase',
        purchaseOrderId: '',
        title,
        skuId: '',
        qty: 0,
        balanceFen: 0,
        initialBalanceFen: amountFen,
        skuSnapshot: null,
        redeemLogs: [],
        expiresAt: '',
        note: '用户购买储值卡',
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
      const addedCard = await transaction.collection('giftcards').add({ data: card })
      const item = {
        skuId: `giftcard_balance_${amountFen}`,
        qty: 1,
        priceFen: amountFen,
        originalPriceFen: amountFen,
        memberPriceFen: 0,
        memberDiscountFen: 0,
        batchId: null,
        snapshot: {
          spuId: 'giftcard',
          title,
          variety: '储值卡',
          cover: '',
          grade: '电子卡',
          gradeMm: '',
          pack: `¥${(amountFen / 100).toFixed(2)}`,
          weight: '0斤',
          isGift: true,
          originalPriceFen: amountFen,
          memberPriceFen: 0
        }
      }
      const order = {
        userId: openid,
        items: [item],
        originAmountFen: amountFen,
        amountFen,
        freightFen: 0,
        discountFen: 0,
        payAmountFen: amountFen,
        giftcardDeductFen: 0,
        giftcardId: addedCard._id,
        giftcardNo: cardNo,
        giftcardType: 'balance',
        giftcardSnapshot: {
          giftcardId: addedCard._id,
          cardNo,
          title,
          balanceFen: 0,
          deductFen: 0,
          balanceAfterFen: amountFen
        },
        memberDiscountFen: 0,
        memberLevel: 'normal',
        userCouponId: null,
        couponSnapshot: null,
        shippingQuote: {
          freightFen: 0,
          freeShipping: true,
          ruleName: '电子卡',
          totalWeightJin: 0
        },
        addressSnapshot: {
          name: '电子礼品卡',
          phone: '',
          province: '',
          city: '',
          district: '',
          detail: '支付成功后生成卡号和卡密'
        },
        type: 'giftcard_purchase',
        batchId: null,
        status: 'pending',
        giftMessage,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
      const addedOrder = await transaction.collection('orders').add({ data: order })
      await transaction.collection('giftcards').doc(addedCard._id).update({
        data: {
          purchaseOrderId: addedOrder._id,
          updatedAt: db.serverDate()
        }
      })
      return {
        orderId: addedOrder._id,
        giftcardId: addedCard._id,
        payAmountFen: amountFen
      }
    })
    return { ok: true, ...result }
  } catch (e) {
    return { ok: false, msg: e.message || 'PURCHASE_FAILED' }
  }
}

async function cardDetail(openid, event) {
  const giftcardId = String(event.giftcardId || '').trim()
  if (!giftcardId) return { ok: false, msg: 'CARD_ID_REQUIRED' }
  const card = await db.collection('giftcards').doc(giftcardId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!card) return { ok: false, msg: 'CARD_NOT_FOUND' }
  if (card.ownerId !== openid) return { ok: false, msg: 'NO_PERMISSION' }
  const logs = await db.collection('giftcard_logs')
    .where({ giftcardId, userId: openid })
    .orderBy('createdAt', 'desc')
    .limit(20)
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, card: maskCard(card), logs }
}

async function createShare(openid, event) {
  const giftcardId = String(event.giftcardId || '').trim()
  if (!giftcardId) return { ok: false, msg: 'CARD_ID_REQUIRED' }

  const card = await db.collection('giftcards').doc(giftcardId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!card) return { ok: false, msg: 'CARD_NOT_FOUND' }
  if (card.buyerId !== openid || card.purchaseSource !== 'user_purchase') return { ok: false, msg: 'NO_PERMISSION' }
  if (card.status !== 'active') return { ok: false, msg: 'CARD_NOT_ACTIVE' }
  if (card.ownerId) return { ok: false, msg: 'CARD_BOUND' }
  if (isExpired(card)) return { ok: false, msg: 'CARD_EXPIRED' }
  if (!card.secretCipher) return { ok: false, msg: 'CARD_NOT_SHAREABLE' }

  const shareToken = randomShareToken()
  const shareId = shareTokenId(shareToken)
  const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000
  await db.collection('giftcard_shares').doc(shareId).set({
    data: {
      giftcardId,
      cardNo: card.cardNo,
      buyerId: openid,
      status: 'active',
      expiresAtMs,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })
  await writeGiftcardLog({
    giftcardId,
    cardNo: card.cardNo,
    userId: openid,
    type: 'share_create',
    cardType: card.type || '',
    amountFen: Number(card.initialBalanceFen || card.balanceFen || 0),
    balanceAfterFen: Number(card.balanceFen || 0),
    operator: 'user',
    source: 'mini_user',
    remark: '生成微信赠送卡片'
  })
  return {
    ok: true,
    shareToken,
    expiresAtMs,
    title: card.title || '真正鲜礼品卡',
    amountFen: Number(card.initialBalanceFen || card.balanceFen || 0)
  }
}

async function claimShare(openid, event) {
  const shareToken = String(event.shareToken || event.token || '').trim()
  if (!shareToken) return { ok: false, msg: 'BAD_PARAMS' }
  const shareId = shareTokenId(shareToken)

  try {
    let claimed = null
    await db.runTransaction(async transaction => {
      const share = await transaction.collection('giftcard_shares').doc(shareId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!share) throw new Error('SHARE_NOT_FOUND')
      if (share.status !== 'active') throw new Error('SHARE_NOT_ACTIVE')
      if (Number(share.expiresAtMs || 0) < Date.now()) {
        await transaction.collection('giftcard_shares').doc(shareId).update({
          data: {
            status: 'expired',
            updatedAt: db.serverDate()
          }
        })
        throw new Error('SHARE_EXPIRED')
      }
      if (share.buyerId === openid) throw new Error('CANNOT_CLAIM_OWN_SHARE')

      const card = await transaction.collection('giftcards').doc(share.giftcardId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!card) throw new Error('CARD_NOT_FOUND')
      if (card.buyerId !== share.buyerId || card.cardNo !== share.cardNo) throw new Error('SHARE_INVALID')
      if (card.status !== 'active') throw new Error('CARD_NOT_ACTIVE')
      if (isExpired(card)) throw new Error('CARD_EXPIRED')
      if (card.ownerId) throw new Error('CARD_BOUND')

      await transaction.collection('giftcards').doc(share.giftcardId).update({
        data: {
          ownerId: openid,
          boundAt: db.serverDate(),
          shareId,
          shareClaimedAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })
      await transaction.collection('giftcard_shares').doc(shareId).update({
        data: {
          status: 'claimed',
          claimedBy: openid,
          claimedAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })
      await transaction.collection('giftcard_logs').add({
        data: {
          giftcardId: share.giftcardId,
          cardNo: card.cardNo,
          userId: openid,
          type: 'share_claim',
          cardType: card.type || '',
          amountFen: Number(card.initialBalanceFen || card.balanceFen || 0),
          balanceAfterFen: Number(card.balanceFen || 0),
          operator: 'user',
          source: 'mini_user',
          remark: '微信赠送卡片领取',
          createdAt: db.serverDate()
        }
      }).catch(() => null)
      card._id = share.giftcardId
      card.ownerId = openid
      claimed = card
    })
    return { ok: true, card: maskCard(claimed) }
  } catch (e) {
    return { ok: false, msg: e.message || 'CLAIM_FAILED' }
  }
}

async function redeemCard(openid, event) {
  const giftcardId = String(event.giftcardId || '').trim()
  const address = normalizeAddress(event.address)
  const giftMessage = String(event.giftMessage || '').trim().slice(0, 80)
  if (!giftcardId) return { ok: false, msg: 'CARD_ID_REQUIRED' }
  if (!address) return { ok: false, msg: 'NO_ADDRESS' }

  try {
    const result = await db.runTransaction(async transaction => {
      const card = await transaction.collection('giftcards').doc(giftcardId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!card) throw new Error('CARD_NOT_FOUND')
      if (card.ownerId !== openid) throw new Error('NO_PERMISSION')
      if (card.status !== 'active') throw new Error('CARD_NOT_ACTIVE')
      if (isExpired(card)) throw new Error('CARD_EXPIRED')
      if (card.type !== 'sku_right') throw new Error('CARD_TYPE_UNSUPPORTED')

      const sku = await transaction.collection('skus').doc(card.skuId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!sku) throw new Error('SKU_NOT_FOUND')
      const product = await transaction.collection('products').doc(sku.spuId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!product || !product.onSale) throw new Error('OFF_SALE')

      const qty = card.qty || 1
      if (sku.batchId) {
        const batch = await transaction.collection('presale_batches').doc(sku.batchId).get()
          .then(r => r.data)
          .catch(() => null)
        if (!batch || batch.status !== 'active') throw new Error('BATCH_CLOSED')
        if (batch.quotaStock < qty) throw new Error('STOCK_NOT_ENOUGH')
        await transaction.collection('presale_batches').doc(sku.batchId).update({
          data: { quotaStock: _.inc(-qty) }
        })
      } else {
        if (sku.stock < qty) throw new Error('STOCK_NOT_ENOUGH')
        await transaction.collection('skus').doc(card.skuId).update({
          data: { stock: _.inc(-qty) }
        })
      }

      const priceFen = sku.priceFen || (card.skuSnapshot && card.skuSnapshot.priceFen) || 0
      const amountFen = priceFen * qty
      const item = {
        skuId: card.skuId,
        qty,
        priceFen: 0,
        originalPriceFen: priceFen,
        memberPriceFen: sku.memberPriceFen || 0,
        memberDiscountFen: 0,
        batchId: sku.batchId || null,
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
          originalPriceFen: priceFen,
          memberPriceFen: sku.memberPriceFen || 0
        }
      }
      const order = {
        userId: openid,
        items: [item],
        originAmountFen: amountFen,
        amountFen,
        freightFen: 0,
        discountFen: amountFen,
        giftcardDeductFen: amountFen,
        payAmountFen: 0,
        memberDiscountFen: 0,
        memberLevel: 'giftcard',
        giftcardId,
        giftcardNo: card.cardNo,
        addressSnapshot: address,
        type: 'giftcard',
        batchId: sku.batchId || null,
        status: 'paid',
        paidAt: db.serverDate(),
        giftMessage,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
      const added = await transaction.collection('orders').add({ data: order })
      await transaction.collection('giftcards').doc(giftcardId).update({
        data: {
          status: 'redeemed',
          redeemedAt: db.serverDate(),
          redeemedOrderId: added._id,
          redeemLogs: (card.redeemLogs || []).concat([{
            orderId: added._id,
            userId: openid,
            addressSnapshot: address,
            createdAt: new Date()
          }]),
          updatedAt: db.serverDate()
        }
      })
      await transaction.collection('giftcard_logs').add({
        data: {
          giftcardId,
          cardNo: card.cardNo,
          userId: openid,
          orderId: added._id,
          type: 'redeem',
          cardType: 'sku_right',
          amountFen,
          balanceAfterFen: 0,
          qty,
          operator: 'user',
          source: 'mini_user',
          remark: '提货权核销',
          createdAt: db.serverDate()
        }
      }).catch(() => null)
      await transaction.collection('payments').doc(`pay_${added._id}`).set({
        data: {
          orderId: added._id,
          userId: openid,
          amountFen: 0,
          status: 'paid',
          source: 'giftcard',
          paidAt: db.serverDate()
        }
      })
      return { orderId: added._id }
    })
    return { ok: true, ...result }
  } catch (e) {
    return { ok: false, msg: e.message || 'REDEEM_FAILED' }
  }
}

async function adminLogs(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const giftcardId = String(event.giftcardId || '').trim()
  const where = {}
  if (giftcardId) where.giftcardId = giftcardId
  const list = await db.collection('giftcard_logs')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(Math.min(100, Math.max(1, Number(event.limit || 50))))
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, list }
}
