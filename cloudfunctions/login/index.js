// 登录：根据微信上下文取 openid，首次登录则创建用户，返回用户信息
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID, UNIONID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NO_OPENID' }

  const users = db.collection('users')
  const existed = await users.where({ openid: OPENID }).get()

  if (existed.data.length === 0) {
    await users.add({
      data: {
        openid: OPENID,
        unionid: UNIONID || '',
        nickName: event.nickName || '樱桃用户',
        avatarUrl: event.avatarUrl || '',
        phone: '',
        memberLevel: 'normal', // normal | silver | gold | black
        points: 0,
        paidAmountFen: 0,
        paidOrderCount: 0,
        createdAt: db.serverDate()
      }
    })
  }

  const user = (await users.where({ openid: OPENID }).get()).data[0]
  return { ok: true, openid: OPENID, user }
}
