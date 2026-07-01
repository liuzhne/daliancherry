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

function localDateTime() {
  const date = new Date(Date.now() + 8 * 60 * 60 * 1000)
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function normalizeTrace(event) {
  const content = String(event.content || '').trim().slice(0, 120)
  const location = String(event.location || '').trim().slice(0, 40)
  const time = String(event.time || '').trim().slice(0, 30) || localDateTime()
  if (!content) return null
  return {
    time,
    content,
    location,
    source: 'manual',
    createdAt: localDateTime()
  }
}

async function getOwnedOrder(openid, orderId) {
  const order = await db.collection('orders').doc(orderId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!order) return { error: 'ORDER_NOT_FOUND' }
  if (order.userId !== openid) return { error: 'NO_PERMISSION' }
  return { order }
}

async function detail(openid, event) {
  const orderId = String(event.orderId || '').trim()
  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }

  const owned = await getOwnedOrder(openid, orderId)
  if (owned.error) return { ok: false, msg: owned.error }

  const logistics = await db.collection('logistics')
    .where({ orderId })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
  return { ok: true, logistics }
}

async function adminAppendTrace(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const orderId = String(event.orderId || '').trim()
  const trace = normalizeTrace(event)
  if (!orderId || !trace) return { ok: false, msg: 'BAD_PARAMS' }

  const order = await db.collection('orders').doc(orderId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!order) return { ok: false, msg: 'ORDER_NOT_FOUND' }

  const docId = `logi_${orderId}`
  const existed = await db.collection('logistics').doc(docId).get()
    .then(r => r.data)
    .catch(() => null)

  if (!existed) {
    const company = String(event.company || '').trim().slice(0, 40)
    const waybillNo = String(event.waybillNo || '').trim().slice(0, 60)
    if (!company || !waybillNo) return { ok: false, msg: 'LOGISTICS_NOT_FOUND' }
    await db.collection('logistics').doc(docId).set({
      data: {
        orderId,
        company,
        waybillNo,
        traces: [trace],
        shippedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    })
  } else {
    await db.collection('logistics').doc(docId).update({
      data: {
        traces: _.push(trace),
        updatedAt: db.serverDate()
      }
    })
  }

  await writeAdminLog('logistics.trace.append', 'order', orderId, {
    time: trace.time,
    location: trace.location,
    content: trace.content
  })
  return { ok: true, orderId, trace }
}

exports.main = async (event = {}) => {
  const action = event.action || 'detail'
  if (action === 'adminAppendTrace') return adminAppendTrace(event)

  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }
  if (action === 'detail') return detail(OPENID, event)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}
