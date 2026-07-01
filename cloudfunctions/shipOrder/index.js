// 最小运营发货入口：通过 ADMIN_KEY 保护，适合早期配合云开发控制台调用。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function sliceValue(value, max) {
  return String(value || '').trim().slice(0, max)
}

function formatDateTime() {
  const date = new Date(Date.now() + 8 * 60 * 60 * 1000)
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function shippedTrace(company, waybillNo) {
  return {
    time: formatDateTime(),
    content: `商家已发货，${company} ${waybillNo}`,
    location: '大连',
    source: 'shipOrder',
    createdAt: formatDateTime()
  }
}

async function sendShippingSubscribe(order, orderId, company, waybillNo) {
  const templateId = String(process.env.SHIP_SUBSCRIBE_TEMPLATE_ID || '').trim()
  if (!templateId) return { skipped: true, msg: 'TEMPLATE_NOT_CONFIGURED' }
  const firstItem = (order.items || [])[0] || {}
  const snapshot = firstItem.snapshot || {}
  try {
    const result = await cloud.openapi.subscribeMessage.send({
      touser: order.userId,
      templateId,
      page: `pages/order/detail/detail?orderId=${orderId}`,
      miniprogramState: process.env.MINIPROGRAM_STATE || 'trial',
      data: {
        character_string1: { value: sliceValue(orderId, 32) },
        thing2: { value: sliceValue(company, 20) },
        character_string3: { value: sliceValue(waybillNo, 32) },
        thing4: { value: sliceValue(snapshot.title || '真正鲜大连樱桃', 20) },
        time5: { value: formatDateTime() }
      }
    })
    return { ok: true, result }
  } catch (e) {
    return { ok: false, msg: e.errCode || e.message || 'SUBSCRIBE_SEND_FAILED' }
  }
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

function testAddressSnapshot() {
  return {
    name: 'Codex 测试收货人',
    phone: '13800000000',
    province: '辽宁省',
    city: '大连市',
    district: '甘井子区',
    detail: 'Codex 商家端发货链路测试地址'
  }
}

function testOrderItem() {
  return {
    skuId: 'codex_test_sku',
    qty: 1,
    priceFen: 100,
    originalPriceFen: 100,
    memberPriceFen: 0,
    memberDiscountFen: 0,
    lineAmountFen: 100,
    batchId: null,
    batchSnapshot: null,
    snapshot: {
      spuId: 'codex_test_spu',
      title: 'Codex 发货链路测试商品',
      variety: '测试樱桃',
      cover: '',
      grade: '测试规格',
      gradeMm: '测试果径',
      pack: '1斤测试装',
      weight: '1斤',
      isGift: false,
      originalPriceFen: 100,
      memberPriceFen: 0
    }
  }
}

async function createTraceTestOrder(event) {
  const traceId = String(event.traceId || '').trim().slice(0, 40) || `${Date.now()}`
  const orderId = `codex_test_order_${traceId.replace(/[^a-zA-Z0-9_-]/g, '') || Date.now()}`
  const nowText = formatDateTime()
  const order = {
    userId: 'codex_test_user',
    items: [testOrderItem()],
    originAmountFen: 100,
    amountFen: 100,
    freightFen: 0,
    discountFen: 0,
    payAmountFen: 100,
    giftcardDeductFen: 0,
    memberDiscountFen: 0,
    memberLevel: 'normal',
    userCouponId: null,
    couponSnapshot: null,
    shippingQuote: {
      freightFen: 0,
      freeShipping: true,
      ruleName: 'Codex 测试免运费',
      totalWeightJin: 1
    },
    addressSnapshot: testAddressSnapshot(),
    type: 'stock',
    batchId: null,
    presalePaymentMode: '',
    paymentStage: 'full',
    totalDueFen: 100,
    depositAmountFen: 0,
    depositPaidFen: 0,
    finalPayAmountFen: 0,
    finalPaidFen: 0,
    finalStatus: 'not_required',
    status: 'paid',
    giftMessage: 'Codex 商家端发货链路测试订单',
    testData: true,
    testTraceId: traceId,
    testCreatedBy: 'shipOrder.createTraceTestOrder',
    paidAt: db.serverDate(),
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  }

  await db.collection('orders').doc(orderId).set({ data: order })
  await db.collection('payments').doc(`pay_${orderId}`).set({
    data: {
      orderId,
      userId: order.userId,
      amountFen: order.payAmountFen,
      status: 'paid',
      source: 'codex_trace_test',
      stage: 'full',
      testData: true,
      paidAt: db.serverDate()
    }
  }).catch(() => null)
  await writeAdminLog('order.createTraceTest', 'order', orderId, {
    testData: true,
    traceId,
    createdAtText: nowText
  })
  return { ok: true, orderId, traceId, status: 'paid' }
}

function normalizeShipment(input) {
  return {
    orderId: String(input && input.orderId || '').trim(),
    company: String(input && input.company || '').trim().slice(0, 30),
    waybillNo: String(input && input.waybillNo || '').trim().slice(0, 50)
  }
}

async function shipOne(shipment) {
  const { orderId, company, waybillNo } = normalizeShipment(shipment)
  if (!orderId || !company || !waybillNo) {
    throw new Error('BAD_PARAMS')
  }

  let shippedOrder = null
  await db.runTransaction(async transaction => {
    const order = await transaction.collection('orders').doc(orderId).get()
      .then(r => r.data)
      .catch(() => null)
    if (!order) throw new Error('ORDER_NOT_FOUND')
    if (order.status !== 'paid') throw new Error('ORDER_NOT_PAID')
    shippedOrder = order

    await transaction.collection('logistics').doc(`logi_${orderId}`).set({
      data: {
        orderId,
        company,
        waybillNo,
        traces: [shippedTrace(company, waybillNo)],
        shippedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    })
    await transaction.collection('orders').doc(orderId).update({
      data: {
        status: 'shipped',
        shippedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    })
  })

  const subscribeResult = await sendShippingSubscribe(shippedOrder, orderId, company, waybillNo)
  await writeAdminLog('order.ship', 'order', orderId, {
    company,
    waybillNo,
    subscribeSkipped: !!subscribeResult.skipped,
    subscribeOk: subscribeResult.ok !== false
  })
  return { orderId, company, waybillNo, subscribeResult }
}

async function singleShip(event) {
  try {
    const result = await shipOne(event)
    return { ok: true, ...result }
  } catch (e) {
    return { ok: false, msg: e.message || 'SHIP_FAILED' }
  }
}

async function batchShip(event) {
  const shipments = Array.isArray(event.shipments) ? event.shipments.slice(0, 100) : []
  if (shipments.length === 0) return { ok: false, msg: 'BAD_PARAMS' }

  const shipped = []
  const failed = []
  for (const raw of shipments) {
    const shipment = normalizeShipment(raw)
    try {
      const result = await shipOne(shipment)
      shipped.push({
        orderId: result.orderId,
        company: result.company,
        waybillNo: result.waybillNo,
        subscribeSkipped: !!(result.subscribeResult && result.subscribeResult.skipped),
        subscribeOk: !(result.subscribeResult && result.subscribeResult.ok === false)
      })
    } catch (e) {
      failed.push({
        orderId: shipment.orderId,
        company: shipment.company,
        waybillNo: shipment.waybillNo,
        msg: e.message || 'SHIP_FAILED'
      })
    }
  }

  await writeAdminLog('order.batchShip', 'system', 'orders', {
    submittedCount: shipments.length,
    shippedCount: shipped.length,
    failedCount: failed.length
  })

  return {
    ok: true,
    submittedCount: shipments.length,
    shippedCount: shipped.length,
    failedCount: failed.length,
    shipped,
    failed
  }
}

exports.main = async (event = {}, context) => {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const action = event.action || 'ship'
  if (action === 'createTraceTestOrder') {
    try {
      return createTraceTestOrder(event)
    } catch (e) {
      return { ok: false, msg: e.message || 'CREATE_TEST_ORDER_FAILED' }
    }
  }
  if (action === 'batchShip') return batchShip(event)
  return singleShip(event)
}
