// 取消待付款订单：仅 pending 可取消，事务内回补现货库存或预售名额
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { orderId } = event

  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

  try {
    await db.runTransaction(async transaction => {
      const order = await transaction.collection('orders').doc(orderId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!order) throw new Error('ORDER_NOT_FOUND')
      if (order.userId !== OPENID) throw new Error('NO_PERMISSION')
      if (order.status !== 'pending') throw new Error('CANNOT_CANCEL')

      const items = order.items || []
      for (const item of items) {
        if (!item.skuId || String(item.skuId).indexOf('giftcard_balance_') === 0) continue
        if (item.batchId) {
          await transaction.collection('presale_batches').doc(item.batchId).update({
            data: { quotaStock: _.inc(item.qty) }
          })
        } else {
          await transaction.collection('skus').doc(item.skuId).update({
            data: { stock: _.inc(item.qty) }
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
              type: 'order_cancel_return',
              orderId,
              userId: OPENID,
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
            userId: OPENID,
            orderId,
            type: 'order_cancel_return',
            cardType: 'balance',
            amountFen: returnFen,
            balanceAfterFen,
            operator: 'user',
            source: 'cancelOrder',
            remark: '取消订单返还',
            createdAt: db.serverDate()
          }
        }).catch(() => null)
      }

      if (order.type === 'giftcard_purchase' && order.giftcardId) {
        await transaction.collection('giftcards').doc(order.giftcardId).update({
          data: {
            status: 'disabled',
            cancelReason: 'order_canceled',
            updatedAt: db.serverDate()
          }
        })
      }

      await transaction.collection('orders').doc(orderId).update({
        data: {
          status: 'canceled',
          canceledAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })
    })

    return { ok: true, orderId }
  } catch (e) {
    return { ok: false, msg: e.message || 'CANCEL_FAILED' }
  }
}
