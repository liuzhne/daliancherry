// 支付接口：未配置云支付时明确返回 PAY_NOT_CONFIGURED。
// 若设置 PAY_ENABLED=true 并补齐商户配置，可在 requestPayment 中接入 cloud.cloudPay.unifiedOrder。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const MEMBER_LEVELS = [
  { level: 'normal', thresholdFen: 0 },
  { level: 'silver', thresholdFen: 50000 },
  { level: 'gold', thresholdFen: 150000 },
  { level: 'black', thresholdFen: 300000 }
]

function levelForPaid(paidAmountFen) {
  const paid = Number(paidAmountFen || 0)
  return MEMBER_LEVELS.slice().reverse().find(item => paid >= item.thresholdFen).level
}

function calcOrderPoints(order) {
  return Math.max(0, Math.floor(Number(order.payAmountFen || 0) / 100))
}

async function applyPaidSideEffects(transaction, orderId, order, source) {
  const user = await transaction.collection('users')
    .where({ openid: order.userId })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
  if (!user) return { points: 0, memberLevel: 'normal' }

  const paidAmountFen = Number(order.payAmountFen || 0)
  const points = calcOrderPoints(order)
  const nextPaidAmountFen = Number(user.paidAmountFen || 0) + paidAmountFen
  const nextLevel = levelForPaid(nextPaidAmountFen)

  await transaction.collection('users').doc(user._id).update({
    data: {
      points: _.inc(points),
      paidAmountFen: _.inc(paidAmountFen),
      paidOrderCount: _.inc(1),
      memberLevel: nextLevel,
      updatedAt: db.serverDate()
    }
  })

  if (points > 0) {
    await transaction.collection('points_logs').doc(`points_order_${orderId}`).set({
      data: {
        userId: order.userId,
        orderId,
        change: points,
        type: 'earn',
        source,
        remark: '订单支付奖励',
        createdAt: db.serverDate()
      }
    })
  }

  await transaction.collection('orders').doc(orderId).update({
    data: {
      pointsEarned: points,
      memberLevelAfterPaid: nextLevel
    }
  })

  return { points, memberLevel: nextLevel }
}

async function applyGiftcardPurchaseSideEffects(transaction, orderId, order, source) {
  if (!order || order.type !== 'giftcard_purchase' || !order.giftcardId) return null
  const card = await transaction.collection('giftcards').doc(order.giftcardId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!card || card.status !== 'pending_payment') return null

  const amountFen = Number(card.initialBalanceFen || order.payAmountFen || 0)
  await transaction.collection('giftcards').doc(order.giftcardId).update({
    data: {
      status: 'active',
      balanceFen: amountFen,
      paidAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })
  await transaction.collection('giftcard_logs').add({
    data: {
      giftcardId: order.giftcardId,
      cardNo: card.cardNo || order.giftcardNo || '',
      userId: order.userId,
      orderId,
      type: 'purchase_issue',
      cardType: 'balance',
      amountFen,
      balanceAfterFen: amountFen,
      qty: 0,
      operator: 'user',
      source,
      remark: '用户购买发卡',
      createdAt: db.serverDate()
    }
  }).catch(() => null)
  await transaction.collection('orders').doc(orderId).update({
    data: {
      status: 'done',
      giftcardIssuedAt: db.serverDate(),
      completedAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })
  return { giftcardId: order.giftcardId, amountFen }
}

function isDepositOrder(order) {
  return order && order.presalePaymentMode === 'deposit'
}

function totalDepositOrderPaidFen(order) {
  return Number(order.depositAmountFen || order.payAmountFen || 0) + Number(order.finalPayAmountFen || 0)
}

function callbackPaidFen(event) {
  const value = event.totalFee || event.total_fee || event.orderFee || event.cashFee || event.cash_fee
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function callbackAmountMatches(event, expectedFen) {
  const paidFen = callbackPaidFen(event)
  return paidFen == null || paidFen === Number(expectedFen || 0)
}

exports.main = async (event = {}, context) => {
  if (event && (event.outTradeNo || event.out_trade_no || event.returnCode || event.resultCode)) {
    return paymentCallback(event)
  }

  const { OPENID } = cloud.getWXContext()
  const action = event.action || 'request'

  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  if (action === 'request') {
    return requestPayment(OPENID, event.orderId)
  }

  if (action === 'requestFinal') {
    return requestFinalPayment(OPENID, event.orderId)
  }

  if (action === 'devMarkPaid') {
    if (process.env.ENABLE_DEV_PAY !== 'true') {
      return { ok: false, msg: 'DEV_PAY_DISABLED' }
    }
    return markPaid(OPENID, event.orderId, 'dev')
  }

  if (action === 'devMarkFinalPaid') {
    if (process.env.ENABLE_DEV_PAY !== 'true') {
      return { ok: false, msg: 'DEV_PAY_DISABLED' }
    }
    return markFinalPaid(OPENID, event.orderId, 'dev')
  }

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function requestPayment(openid, orderId) {
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

  const order = await db.collection('orders').doc(orderId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!order) return { ok: false, msg: 'ORDER_NOT_FOUND' }
  if (order.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }
  if (order.status !== 'pending') return { ok: false, msg: 'ORDER_NOT_PENDING' }

  if (process.env.PAY_ENABLED !== 'true') {
    return {
      ok: false,
      msg: 'PAY_NOT_CONFIGURED',
      orderId,
      payAmountFen: order.payAmountFen
    }
  }

  if (!cloud.cloudPay || !cloud.cloudPay.unifiedOrder) {
    return { ok: false, msg: 'CLOUD_PAY_UNAVAILABLE' }
  }

  try {
    const outTradeNo = order.outTradeNo || orderId
    const body = process.env.PAY_BODY || '真正鲜大连樱桃'
    const payment = await cloud.cloudPay.unifiedOrder({
      body,
      outTradeNo,
      totalFee: order.payAmountFen,
      envId: process.env.PAY_ENV_ID || cloud.DYNAMIC_CURRENT_ENV,
      functionName: process.env.PAY_CALLBACK_FUNCTION || 'pay',
      subMchId: process.env.PAY_SUB_MCH_ID
    })

    await db.collection('orders').doc(orderId).update({
      data: {
        outTradeNo,
        paymentRequestedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    })

    return { ok: true, orderId, payment: payment.payment || payment }
  } catch (e) {
    return { ok: false, msg: e.message || 'PAY_REQUEST_FAILED' }
  }
}

async function requestFinalPayment(openid, orderId) {
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

  const order = await db.collection('orders').doc(orderId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!order) return { ok: false, msg: 'ORDER_NOT_FOUND' }
  if (order.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }
  if (!isDepositOrder(order)) return { ok: false, msg: 'ORDER_NOT_DEPOSIT' }
  if (order.status !== 'deposit_paid') return { ok: false, msg: 'ORDER_NOT_DEPOSIT_PAID' }
  const finalPayAmountFen = Number(order.finalPayAmountFen || 0)
  if (finalPayAmountFen <= 0) return { ok: false, msg: 'FINAL_PAY_NOT_NEEDED' }

  if (process.env.PAY_ENABLED !== 'true') {
    return {
      ok: false,
      msg: 'PAY_NOT_CONFIGURED',
      orderId,
      payAmountFen: finalPayAmountFen
    }
  }

  if (!cloud.cloudPay || !cloud.cloudPay.unifiedOrder) {
    return { ok: false, msg: 'CLOUD_PAY_UNAVAILABLE' }
  }

  try {
    const outTradeNo = order.finalOutTradeNo || `${orderId}_final`
    const body = process.env.PAY_BODY || '真正鲜大连樱桃尾款'
    const payment = await cloud.cloudPay.unifiedOrder({
      body,
      outTradeNo,
      totalFee: finalPayAmountFen,
      envId: process.env.PAY_ENV_ID || cloud.DYNAMIC_CURRENT_ENV,
      functionName: process.env.PAY_CALLBACK_FUNCTION || 'pay',
      subMchId: process.env.PAY_SUB_MCH_ID
    })

    await db.collection('orders').doc(orderId).update({
      data: {
        finalOutTradeNo: outTradeNo,
        finalPaymentRequestedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    })

    return { ok: true, orderId, payment: payment.payment || payment }
  } catch (e) {
    return { ok: false, msg: e.message || 'PAY_REQUEST_FAILED' }
  }
}

async function markPaid(openid, orderId, source) {
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

  try {
    await db.runTransaction(async transaction => {
      const order = await transaction.collection('orders').doc(orderId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!order) throw new Error('ORDER_NOT_FOUND')
      if (order.userId !== openid) throw new Error('NO_PERMISSION')
      if (order.status !== 'pending') throw new Error('ORDER_NOT_PENDING')

      if (isDepositOrder(order)) {
        await transaction.collection('orders').doc(orderId).update({
          data: {
            status: 'deposit_paid',
            paymentStage: 'final',
            finalStatus: 'unpaid',
            depositPaidFen: Number(order.depositAmountFen || order.payAmountFen || 0),
            depositPaidAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        })
      } else {
        await transaction.collection('orders').doc(orderId).update({
          data: {
            status: 'paid',
            paidAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        })
        await applyPaidSideEffects(transaction, orderId, order, source)
        await applyGiftcardPurchaseSideEffects(transaction, orderId, order, source)
      }
      await transaction.collection('payments').doc(`pay_${orderId}`).set({
        data: {
          orderId,
          userId: openid,
          amountFen: order.payAmountFen,
          status: 'paid',
          source: isDepositOrder(order) ? `${source}_deposit` : source,
          stage: isDepositOrder(order) ? 'deposit' : 'full',
          paidAt: db.serverDate()
        }
      })
    })

    return { ok: true, orderId }
  } catch (e) {
    return { ok: false, msg: e.message || 'MARK_PAID_FAILED' }
  }
}

async function markFinalPaid(openid, orderId, source) {
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

  try {
    await db.runTransaction(async transaction => {
      const order = await transaction.collection('orders').doc(orderId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!order) throw new Error('ORDER_NOT_FOUND')
      if (order.userId !== openid) throw new Error('NO_PERMISSION')
      if (!isDepositOrder(order)) throw new Error('ORDER_NOT_DEPOSIT')
      if (order.status !== 'deposit_paid') throw new Error('ORDER_NOT_DEPOSIT_PAID')
      const finalPayAmountFen = Number(order.finalPayAmountFen || 0)
      if (finalPayAmountFen <= 0) throw new Error('FINAL_PAY_NOT_NEEDED')

      await transaction.collection('orders').doc(orderId).update({
        data: {
          status: 'paid',
          paymentStage: 'done',
          finalStatus: 'paid',
          finalPaidFen: finalPayAmountFen,
          finalPaidAt: db.serverDate(),
          paidAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })
      await applyPaidSideEffects(transaction, orderId, {
        ...order,
        payAmountFen: totalDepositOrderPaidFen(order)
      }, `${source}_presale`)
      await transaction.collection('payments').doc(`pay_${orderId}_final`).set({
        data: {
          orderId,
          userId: openid,
          amountFen: finalPayAmountFen,
          status: 'paid',
          source: `${source}_final`,
          stage: 'final',
          paidAt: db.serverDate()
        }
      })
    })

    return { ok: true, orderId, status: 'paid' }
  } catch (e) {
    return { ok: false, msg: e.message || 'MARK_FINAL_PAID_FAILED' }
  }
}

async function paymentCallback(event) {
  const outTradeNo = event.outTradeNo || event.out_trade_no
  const returnOk = !event.returnCode || event.returnCode === 'SUCCESS'
  const resultOk = !event.resultCode || event.resultCode === 'SUCCESS'
  const success = returnOk && resultOk
  if (!outTradeNo || !success) {
    return { errcode: 0, errmsg: 'OK' }
  }

  const found = await db.collection('orders').where({ outTradeNo }).limit(1).get()
  let order = found.data[0]
  let callbackStage = 'initial'
  if (!order) {
    const finalFound = await db.collection('orders').where({ finalOutTradeNo: outTradeNo }).limit(1).get()
    order = finalFound.data[0]
    if (order) callbackStage = 'final'
  }
  if (!order) {
    order = await db.collection('orders').doc(outTradeNo).get()
      .then(r => ({ ...r.data, _id: outTradeNo }))
      .catch(() => null)
  }
  if (!order) return { errcode: 0, errmsg: 'OK' }

  try {
    await db.runTransaction(async transaction => {
      const current = await transaction.collection('orders').doc(order._id).get()
        .then(r => r.data)
        .catch(() => null)
      if (!current) return
      if (callbackStage === 'final') {
        if (!isDepositOrder(current) || current.status !== 'deposit_paid') return
        if (!callbackAmountMatches(event, current.finalPayAmountFen)) return
        await transaction.collection('orders').doc(order._id).update({
          data: {
            status: 'paid',
            paymentStage: 'done',
            finalStatus: 'paid',
            finalPaidFen: Number(current.finalPayAmountFen || 0),
            finalPaidAt: db.serverDate(),
            paidAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        })
        await applyPaidSideEffects(transaction, order._id, {
          ...current,
          payAmountFen: totalDepositOrderPaidFen(current)
        }, 'wechat_presale')
        await transaction.collection('payments').doc(`pay_${order._id}_final`).set({
          data: {
            orderId: order._id,
            userId: current.userId,
            transactionId: event.transactionId || event.transaction_id || '',
            outTradeNo,
            amountFen: Number(current.finalPayAmountFen || 0),
            status: 'paid',
            source: 'wechat_final',
            stage: 'final',
            raw: event,
            paidAt: db.serverDate()
          }
        })
      } else {
        if (current.status !== 'pending') return
        if (!callbackAmountMatches(event, current.payAmountFen)) return
        if (isDepositOrder(current)) {
          await transaction.collection('orders').doc(order._id).update({
            data: {
              status: 'deposit_paid',
              paymentStage: 'final',
              finalStatus: 'unpaid',
              depositPaidFen: Number(current.depositAmountFen || current.payAmountFen || 0),
              depositPaidAt: db.serverDate(),
              updatedAt: db.serverDate()
            }
          })
        } else {
          await transaction.collection('orders').doc(order._id).update({
            data: {
              status: 'paid',
              paidAt: db.serverDate(),
              updatedAt: db.serverDate()
            }
          })
          await applyPaidSideEffects(transaction, order._id, current, 'wechat')
          await applyGiftcardPurchaseSideEffects(transaction, order._id, current, 'wechat')
        }
        await transaction.collection('payments').doc(`pay_${order._id}`).set({
          data: {
            orderId: order._id,
            userId: current.userId,
            transactionId: event.transactionId || event.transaction_id || '',
            outTradeNo,
            amountFen: current.payAmountFen,
            status: 'paid',
            source: isDepositOrder(current) ? 'wechat_deposit' : 'wechat',
            stage: isDepositOrder(current) ? 'deposit' : 'full',
            raw: event,
            paidAt: db.serverDate()
          }
        })
      }
    })
  } catch (e) {
    return { errcode: 0, errmsg: 'OK' }
  }

  return { errcode: 0, errmsg: 'OK' }
}
