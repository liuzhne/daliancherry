// 订单维护：批量取消超时待付款订单，并回补库存/预售名额/优惠券。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

function checkAdmin(adminKey) {
  if (!process.env.ADMIN_KEY) return 'ADMIN_KEY_NOT_CONFIGURED'
  if (adminKey !== process.env.ADMIN_KEY) return 'NO_PERMISSION'
  return ''
}

function normalizeMinutes(value) {
  const n = Number(value || 30)
  if (!Number.isInteger(n) || n < 5) return 30
  return Math.min(n, 1440)
}

function normalizeLimit(value) {
  const n = Number(value || 50)
  if (!Number.isInteger(n) || n < 1) return 50
  return Math.min(n, 100)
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

async function cancelExpiredOrder(orderId) {
  await db.runTransaction(async transaction => {
    const order = await transaction.collection('orders').doc(orderId).get()
      .then(r => r.data)
      .catch(() => null)
    if (!order) throw new Error('ORDER_NOT_FOUND')
    if (order.status !== 'pending') throw new Error('ORDER_NOT_PENDING')

    const items = order.items || []
    for (const item of items) {
      const qty = Number(item.qty || 0)
      if (!item.skuId || qty <= 0) continue
      if (String(item.skuId).indexOf('giftcard_balance_') === 0) continue
      if (item.batchId) {
        await transaction.collection('presale_batches').doc(item.batchId).update({
          data: { quotaStock: _.inc(qty), updatedAt: db.serverDate() }
        })
      } else {
        await transaction.collection('skus').doc(item.skuId).update({
          data: { stock: _.inc(qty), updatedAt: db.serverDate() }
        })
      }
    }

    if (order.userCouponId) {
      await transaction.collection('user_coupons').doc(order.userCouponId).update({
        data: {
          status: 'unused',
          usedOrderId: _.remove(),
          usedAt: _.remove(),
          updatedAt: db.serverDate()
        }
      })
    }

    if (order.giftcardType === 'balance' && order.giftcardId && Number(order.giftcardDeductFen || 0) > 0) {
      const card = await transaction.collection('giftcards').doc(order.giftcardId).get()
        .then(r => r.data)
        .catch(() => null)
      const returnFen = Number(order.giftcardDeductFen || 0)
      const balanceAfterFen = Number(card && card.balanceFen || 0) + returnFen
      await transaction.collection('giftcards').doc(order.giftcardId).update({
        data: {
          balanceFen: _.inc(returnFen),
          status: 'active',
          redeemLogs: _.push({
            type: 'order_timeout_return',
            orderId,
            userId: order.userId,
            amountFen: returnFen,
            createdAt: new Date()
          }),
          updatedAt: db.serverDate()
        }
      })
      await transaction.collection('giftcard_logs').add({
        data: {
          giftcardId: order.giftcardId,
          cardNo: order.giftcardNo || (card && card.cardNo) || '',
          userId: order.userId,
          orderId,
          type: 'order_timeout_return',
          cardType: 'balance',
          amountFen: returnFen,
          balanceAfterFen,
          operator: 'admin',
          source: 'orderMaintenance',
          remark: '超时取消返还',
          createdAt: db.serverDate()
        }
      }).catch(() => null)
    }

    if (order.type === 'giftcard_purchase' && order.giftcardId) {
      await transaction.collection('giftcards').doc(order.giftcardId).update({
        data: {
          status: 'disabled',
          cancelReason: 'timeout_unpaid',
          updatedAt: db.serverDate()
        }
      })
    }

    await transaction.collection('orders').doc(orderId).update({
      data: {
        status: 'canceled',
        canceledAt: db.serverDate(),
        canceledBy: 'system',
        cancelReason: 'timeout_unpaid',
        updatedAt: db.serverDate()
      }
    })
  })
}

async function expirePending(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const olderThanMinutes = normalizeMinutes(event.olderThanMinutes)
  const limit = normalizeLimit(event.limit)
  const dryRun = event.dryRun === true
  const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000)

  const candidates = await db.collection('orders')
    .where({
      status: 'pending',
      createdAt: _.lt(cutoff)
    })
    .orderBy('createdAt', 'asc')
    .limit(limit)
    .get()
    .then(r => r.data || [])
    .catch(() => [])

  const orderIds = candidates.map(order => order._id).filter(Boolean)
  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      olderThanMinutes,
      checkedCount: candidates.length,
      expiredCount: orderIds.length,
      failedCount: 0,
      orderIds
    }
  }

  const expiredOrderIds = []
  const failed = []
  for (const orderId of orderIds) {
    try {
      await cancelExpiredOrder(orderId)
      expiredOrderIds.push(orderId)
    } catch (e) {
      failed.push({ orderId, msg: e.message || 'EXPIRE_FAILED' })
    }
  }

  await writeAdminLog('order.expirePending', 'system', 'orders', {
    olderThanMinutes,
    checkedCount: candidates.length,
    expiredCount: expiredOrderIds.length,
    failedCount: failed.length
  })

  return {
    ok: true,
    dryRun: false,
    olderThanMinutes,
    checkedCount: candidates.length,
    expiredCount: expiredOrderIds.length,
    failedCount: failed.length,
    orderIds: expiredOrderIds,
    failed
  }
}

exports.main = async (event = {}) => {
  const action = event.action || 'expirePending'
  if (action === 'expirePending') return expirePending(event)
  return { ok: false, msg: 'UNKNOWN_ACTION' }
}
