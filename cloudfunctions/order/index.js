// 订单查询：用户只能读取自己的订单；运营通过 ADMIN_KEY 查询待发货/已发货订单。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

function checkAdmin(adminKey) {
  if (!process.env.ADMIN_KEY) return 'ADMIN_KEY_NOT_CONFIGURED'
  if (adminKey !== process.env.ADMIN_KEY) return 'NO_PERMISSION'
  return ''
}

exports.main = async (event, context) => {
  const action = event.action || 'list'
  if (action === 'adminList') return adminList(event)

  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  if (action === 'list') {
    const status = event.status
    const where = { userId: OPENID }
    if (status) where.status = status
    const res = await db.collection('orders')
      .where(where)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get()
    return { ok: true, list: res.data }
  }

  if (action === 'detail') {
    const { orderId } = event
    if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

    const order = await db.collection('orders').doc(orderId).get()
      .then(r => r.data)
      .catch(() => null)
    if (!order) return { ok: false, msg: 'ORDER_NOT_FOUND' }
    if (order.userId !== OPENID) return { ok: false, msg: 'NO_PERMISSION' }

    const logistics = await db.collection('logistics').where({ orderId }).get()
      .then(r => r.data[0] || null)
      .catch(() => null)
    const aftersales = await db.collection('aftersales').where({ orderId, userId: OPENID }).get()
      .then(r => r.data || [])
      .catch(() => [])
    return { ok: true, order, logistics, aftersales }
  }

  if (action === 'confirmReceipt') {
    return confirmReceipt(OPENID, event)
  }

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function confirmReceipt(openid, event) {
  const orderId = String(event.orderId || '').trim()
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

  try {
    await db.runTransaction(async transaction => {
      const order = await transaction.collection('orders').doc(orderId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!order) throw new Error('ORDER_NOT_FOUND')
      if (order.userId !== openid) throw new Error('NO_PERMISSION')
      if (order.status === 'done') return
      if (order.status !== 'shipped') throw new Error('ORDER_NOT_SHIPPED')

      await transaction.collection('orders').doc(orderId).update({
        data: {
          status: 'done',
          completedAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      })
    })

    return { ok: true, orderId, status: 'done' }
  } catch (e) {
    return { ok: false, msg: e.message || 'CONFIRM_RECEIPT_FAILED' }
  }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const status = String(event.status || '').trim()
  const batchId = String(event.batchId || '').trim()
  const where = {}
  if (status) {
    where.status = status
  } else {
    where.status = _.in(['paid', 'shipped'])
  }
  if (batchId) where.batchId = batchId

  const orders = await db.collection('orders')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(100)
    .get()
    .then(r => r.data || [])

  const orderIds = orders.map(order => order._id).filter(Boolean)
  const logisticsMap = {}
  if (orderIds.length > 0) {
    const logistics = await db.collection('logistics')
      .where({ orderId: _.in(orderIds) })
      .limit(100)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    logistics.forEach(item => {
      logisticsMap[item.orderId] = item
    })
  }

  return {
    ok: true,
    list: orders.map(order => ({
      ...order,
      logistics: logisticsMap[order._id] || null
    }))
  }
}
