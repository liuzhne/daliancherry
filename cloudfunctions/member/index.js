const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const LEVELS = [
  { level: 'normal', name: '普通会员', thresholdFen: 0, benefits: ['基础积分', '售后保障'] },
  { level: 'silver', name: '银卡会员', thresholdFen: 50000, benefits: ['会员价', '生日券', '优先客服'] },
  { level: 'gold', name: '金卡会员', thresholdFen: 150000, benefits: ['会员价', '优先发货', '专属复购券'] },
  { level: 'black', name: '黑卡会员', thresholdFen: 300000, benefits: ['会员价', '优先发货', '新品优先购'] }
]

function currentLevel(paidAmountFen) {
  const paid = Number(paidAmountFen || 0)
  return LEVELS.slice().reverse().find(item => paid >= item.thresholdFen) || LEVELS[0]
}

function nextLevel(level) {
  const index = LEVELS.findIndex(item => item.level === level)
  return index >= 0 && index < LEVELS.length - 1 ? LEVELS[index + 1] : null
}

exports.main = async (event = {}, context) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  const action = event.action || 'profile'
  if (action === 'profile') return profile(OPENID)
  if (action === 'pointsLogs') return pointsLogs(OPENID)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function getUser(openid) {
  return db.collection('users')
    .where({ openid })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
}

async function profile(openid) {
  const user = await getUser(openid)
  if (!user) return { ok: false, msg: 'USER_NOT_FOUND' }

  const paidAmountFen = user.paidAmountFen || 0
  const level = currentLevel(paidAmountFen)
  const next = nextLevel(level.level)
  const remainFen = next ? Math.max(0, next.thresholdFen - paidAmountFen) : 0

  return {
    ok: true,
    user,
    level,
    nextLevel: next,
    remainFen,
    levels: LEVELS
  }
}

async function pointsLogs(openid) {
  const logs = await db.collection('points_logs')
    .where({ userId: openid })
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()
    .then(r => r.data || [])
    .catch(() => [])
  return { ok: true, list: logs }
}
