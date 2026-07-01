// 运营操作日志：只读查询 admin_logs，写入由各业务云函数在成功变更后完成。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function checkAdmin(adminKey) {
  if (!process.env.ADMIN_KEY) return 'ADMIN_KEY_NOT_CONFIGURED'
  if (adminKey !== process.env.ADMIN_KEY) return 'NO_PERMISSION'
  return ''
}

function normalizeLimit(value) {
  const n = Number(value || 50)
  if (!Number.isInteger(n) || n < 1) return 50
  return Math.min(n, 100)
}

async function listLogs(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const where = {}
  const action = String(event.logAction || '').trim()
  const targetType = String(event.targetType || '').trim()
  if (action) where.action = action
  if (targetType) where.targetType = targetType

  const list = await db.collection('admin_logs')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(normalizeLimit(event.limit))
    .get()
    .then(r => r.data || [])
    .catch(() => [])

  return { ok: true, list }
}

exports.main = async (event = {}) => {
  const action = event.action || 'list'
  if (action === 'list') return listLogs(event)
  return { ok: false, msg: 'UNKNOWN_ACTION' }
}
