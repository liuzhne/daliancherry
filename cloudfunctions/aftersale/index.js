// 坏果包赔：用户创建/查询申请；运营通过 ADMIN_KEY 更新处理结果。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const USER_ALLOWED_ORDER_STATUS = ['shipped', 'done']
const ADMIN_ALLOWED_STATUS = ['pending', 'approved', 'rejected', 'reshipping', 'paid']

function shouldCheckImageSecurity() {
  return process.env.ENABLE_IMAGE_SECURITY_CHECK === 'true'
}

function imageContentType(fileID) {
  const lower = String(fileID || '').split('?')[0].toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  return 'image/jpeg'
}

async function checkProofImages(proofImages) {
  if (!shouldCheckImageSecurity()) {
    return { checked: false, skipped: true }
  }
  for (const fileID of proofImages) {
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
  return { checked: true, imageCount: proofImages.length }
}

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

function normalizeRefundAmount(value) {
  if (value === undefined || value === null || value === '') return 0
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) return -1
  return n
}

function normalizeRefundMethod(value) {
  const method = String(value || '').trim()
  if (['manual', 'wechat', 'coupon', 'reship'].includes(method)) return method
  return 'manual'
}

function refundStatusText(status) {
  const map = {
    succeeded: '已完成',
    pending: '处理中',
    failed: '失败'
  }
  return map[status] || '已记录'
}

exports.main = async (event, context) => {
  const action = event.action || 'create'
  if (action === 'adminList') return adminList(event)
  if (action === 'adminUpdate') return adminUpdate(event)

  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  if (action === 'create') return createAftersale(OPENID, event)
  if (action === 'list') return listAftersales(OPENID, event)
  if (action === 'detail') return detailAftersale(OPENID, event)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function createAftersale(openid, event) {
  const orderId = String(event.orderId || '').trim()
  const proofImages = Array.isArray(event.proofImages)
    ? event.proofImages.map(item => String(item || '').trim()).filter(Boolean).slice(0, 6)
    : []
  const reason = String(event.reason || '').trim().slice(0, 300)
  const type = event.type || 'bad_fruit'

  if (!orderId) return { ok: false, msg: 'ORDER_ID_REQUIRED' }
  if (proofImages.length === 0) return { ok: false, msg: 'PROOF_REQUIRED' }
  if (!reason) return { ok: false, msg: 'REASON_REQUIRED' }

  const order = await db.collection('orders').doc(orderId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!order) return { ok: false, msg: 'ORDER_NOT_FOUND' }
  if (order.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }
  if (!USER_ALLOWED_ORDER_STATUS.includes(order.status)) {
    return { ok: false, msg: 'ORDER_NOT_ELIGIBLE' }
  }

  const existed = await db.collection('aftersales')
    .where({ orderId, userId: openid, status: 'pending' })
    .limit(1)
    .get()
  if (existed.data.length > 0) {
    return { ok: false, msg: 'PENDING_EXISTS' }
  }

  let proofSecurity = null
  try {
    proofSecurity = await checkProofImages(proofImages)
  } catch (e) {
    return { ok: false, msg: e.message || 'IMAGE_SECURITY_CHECK_FAILED' }
  }

  const added = await db.collection('aftersales').add({
    data: {
      orderId,
      userId: openid,
      type,
      reason,
      proofImages,
      proofSecurity,
      status: 'pending',
      result: '',
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })

  return { ok: true, aftersaleId: added._id }
}

async function listAftersales(openid, event) {
  const where = { userId: openid }
  if (event.orderId) where.orderId = event.orderId
  const res = await db.collection('aftersales')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()

  const list = res.data || []
  const orderIds = Array.from(new Set(list.map(item => item.orderId).filter(Boolean)))
  const orderMap = {}
  if (orderIds.length > 0) {
    const orders = await db.collection('orders')
      .where({ _id: _.in(orderIds), userId: openid })
      .limit(50)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    orders.forEach(order => {
      orderMap[order._id] = {
        _id: order._id,
        status: order.status,
        type: order.type,
        payAmountFen: order.payAmountFen,
        firstItem: (order.items || [])[0] || null
      }
    })
  }

  return {
    ok: true,
    list: list.map(item => ({
      ...item,
      order: orderMap[item.orderId] || null
    }))
  }
}

async function detailAftersale(openid, event) {
  const aftersaleId = event.aftersaleId
  if (!aftersaleId) return { ok: false, msg: 'AFTERSALE_ID_REQUIRED' }

  const record = await db.collection('aftersales').doc(aftersaleId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!record) return { ok: false, msg: 'AFTERSALE_NOT_FOUND' }
  if (record.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }

  return { ok: true, aftersale: record }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const where = {}
  if (event.status) where.status = event.status
  const list = await db.collection('aftersales')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(100)
    .get()
    .then(r => r.data || [])

  const orderIds = Array.from(new Set(list.map(item => item.orderId).filter(Boolean)))
  const orderMap = {}
  if (orderIds.length > 0) {
    const orders = await db.collection('orders')
      .where({ _id: _.in(orderIds) })
      .limit(100)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
    orders.forEach(order => {
      orderMap[order._id] = {
        _id: order._id,
        status: order.status,
        type: order.type,
        payAmountFen: order.payAmountFen,
        addressSnapshot: order.addressSnapshot,
        firstItem: (order.items || [])[0] || null
      }
    })
  }

  return {
    ok: true,
    list: list.map(item => ({
      ...item,
      order: orderMap[item.orderId] || null
    }))
  }
}

async function adminUpdate(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const aftersaleId = String(event.aftersaleId || '').trim()
  const status = String(event.status || '').trim()
  const result = String(event.result || '').trim().slice(0, 300)
  const refundAmountFen = normalizeRefundAmount(event.refundAmountFen)
  const refundMethod = normalizeRefundMethod(event.refundMethod)

  if (!aftersaleId || !ADMIN_ALLOWED_STATUS.includes(status)) {
    return { ok: false, msg: 'BAD_PARAMS' }
  }
  if (refundAmountFen < 0) return { ok: false, msg: 'BAD_REFUND_AMOUNT' }
  if (status === 'paid' && refundAmountFen <= 0) return { ok: false, msg: 'BAD_REFUND_AMOUNT' }

  let refundSnapshot = null
  try {
    await db.runTransaction(async transaction => {
      const aftersale = await transaction.collection('aftersales').doc(aftersaleId).get()
        .then(r => r.data)
        .catch(() => null)
      if (!aftersale) throw new Error('AFTERSALE_NOT_FOUND')

      const data = {
        status,
        result,
        handledAt: db.serverDate(),
        updatedAt: db.serverDate()
      }

      if (status === 'paid') {
        const order = await transaction.collection('orders').doc(aftersale.orderId).get()
          .then(r => r.data)
          .catch(() => null)
        if (!order) throw new Error('ORDER_NOT_FOUND')
        if (refundAmountFen > Number(order.payAmountFen || 0)) throw new Error('REFUND_AMOUNT_TOO_HIGH')

        const refundId = `refund_${aftersaleId}`
        const existedRefund = await transaction.collection('refunds').doc(refundId).get()
          .then(r => r.data)
          .catch(() => null)
        const refund = {
          refundNo: refundId,
          orderId: aftersale.orderId,
          aftersaleId,
          userId: aftersale.userId,
          amountFen: refundAmountFen,
          method: refundMethod,
          reason: result || aftersale.reason || '坏果包赔',
          status: 'succeeded',
          source: 'aftersale',
          operator: 'admin',
          orderPayAmountFen: order.payAmountFen || 0,
          createdAt: existedRefund && existedRefund.createdAt ? existedRefund.createdAt : db.serverDate(),
          updatedAt: db.serverDate()
        }
        await transaction.collection('refunds').doc(refundId).set({ data: refund })
        refundSnapshot = {
          refundNo: refundId,
          amountFen: refundAmountFen,
          method: refundMethod,
          status: refund.status,
          statusText: refundStatusText(refund.status)
        }
        data.refundNo = refundId
        data.refundAmountFen = refundAmountFen
        data.refundMethod = refundMethod
        data.refundSnapshot = refundSnapshot
        data.refundedAt = db.serverDate()
      }

      await transaction.collection('aftersales').doc(aftersaleId).update({ data })
    })
  } catch (e) {
    const msg = e && e.message
    if (['AFTERSALE_NOT_FOUND', 'ORDER_NOT_FOUND', 'REFUND_AMOUNT_TOO_HIGH'].includes(msg)) {
      return { ok: false, msg }
    }
    throw e
  }

  await writeAdminLog('aftersale.update', 'aftersale', aftersaleId, {
    status,
    hasResult: !!result,
    refundNo: refundSnapshot && refundSnapshot.refundNo,
    refundAmountFen: refundSnapshot && refundSnapshot.amountFen
  })
  return { ok: true, aftersaleId, refund: refundSnapshot }
}
