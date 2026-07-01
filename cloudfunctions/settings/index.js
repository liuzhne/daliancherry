const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const DEFAULT_SUPPORT = {
  serviceHours: '09:00-21:00',
  phone: '',
  wechat: '',
  promise: '坏果包赔申请提交后，客服会按订单、图片和说明记录处理结果。'
}

function checkAdmin(adminKey) {
  if (!process.env.ADMIN_KEY) return 'ADMIN_KEY_NOT_CONFIGURED'
  if (adminKey !== process.env.ADMIN_KEY) return 'NO_PERMISSION'
  return ''
}

function cleanDetail(detail) {
  const cleaned = {}
  Object.keys(detail || {}).forEach(key => {
    if (detail[key] !== undefined) cleaned[key] = detail[key]
  })
  return cleaned
}

async function writeAdminLog(action, targetType, targetId, detail) {
  return db.collection('admin_logs').add({
    data: {
      action,
      targetType,
      targetId,
      detail: cleanDetail(detail),
      operator: 'admin',
      source: 'mini_admin',
      createdAt: db.serverDate()
    }
  }).catch(() => null)
}

function normalizeSupport(value) {
  const data = value && typeof value === 'object' ? value : {}
  return {
    serviceHours: String(data.serviceHours || DEFAULT_SUPPORT.serviceHours).trim().slice(0, 30),
    phone: String(data.phone || '').trim().slice(0, 30),
    wechat: String(data.wechat || '').trim().slice(0, 40),
    promise: String(data.promise || DEFAULT_SUPPORT.promise).trim().slice(0, 160)
  }
}

async function getSetting(key) {
  return db.collection('settings').doc(key).get()
    .then(r => r.data)
    .catch(() => null)
}

async function publicSettings() {
  const supportDoc = await getSetting('support')
  return {
    ok: true,
    support: normalizeSupport(supportDoc && supportDoc.value)
  }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }
  const supportDoc = await getSetting('support')
  return {
    ok: true,
    support: normalizeSupport(supportDoc && supportDoc.value)
  }
}

async function adminSaveSupport(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }
  const support = normalizeSupport(event.support || event)
  await db.collection('settings').doc('support').set({
    data: {
      key: 'support',
      value: support,
      public: true,
      updatedAt: db.serverDate()
    }
  })
  await writeAdminLog('settings.support.save', 'settings', 'support', {
    serviceHours: support.serviceHours,
    hasPhone: !!support.phone,
    hasWechat: !!support.wechat,
    hasPromise: !!support.promise
  })
  return { ok: true, support }
}

exports.main = async (event = {}) => {
  const action = event.action || 'public'
  if (action === 'public') return publicSettings(event)
  if (action === 'adminList') return adminList(event)
  if (action === 'adminSaveSupport') return adminSaveSupport(event)
  return { ok: false, msg: 'UNKNOWN_ACTION' }
}
