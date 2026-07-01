// 收货地址：用户只能管理自己的地址，订单创建时使用地址快照。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function normalizeAddress(address) {
  if (!address || typeof address !== 'object') return null
  const normalized = {
    name: String(address.name || '').trim(),
    phone: String(address.phone || '').trim(),
    province: String(address.province || '').trim(),
    city: String(address.city || '').trim(),
    district: String(address.district || '').trim(),
    detail: String(address.detail || '').trim()
  }
  if (!normalized.name || !normalized.phone || !normalized.province || !normalized.city || !normalized.detail) {
    return null
  }
  return normalized
}

exports.main = async (event = {}, context) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  const action = event.action || 'list'
  if (action === 'list') return listAddresses(OPENID)
  if (action === 'detail') return detailAddress(OPENID, event)
  if (action === 'save') return saveAddress(OPENID, event)
  if (action === 'remove') return removeAddress(OPENID, event)
  if (action === 'setDefault') return setDefaultAddress(OPENID, event)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}

async function listAddresses(openid) {
  const res = await db.collection('addresses')
    .where({ userId: openid })
    .orderBy('isDefault', 'desc')
    .orderBy('updatedAt', 'desc')
    .limit(50)
    .get()
  return { ok: true, list: res.data || [] }
}

async function detailAddress(openid, event) {
  const addressId = String(event.addressId || '').trim()
  if (!addressId) return { ok: false, msg: 'ADDRESS_ID_REQUIRED' }

  const address = await db.collection('addresses').doc(addressId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!address) return { ok: false, msg: 'ADDRESS_NOT_FOUND' }
  if (address.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }
  return { ok: true, address }
}

async function saveAddress(openid, event) {
  const addressId = String(event.addressId || '').trim()
  const address = normalizeAddress(event.address)
  if (!address) return { ok: false, msg: 'BAD_PARAMS' }

  const countRes = await db.collection('addresses').where({ userId: openid }).count()
  if (!addressId && countRes.total >= 20) return { ok: false, msg: 'ADDRESS_LIMIT' }

  const nextDefault = !!event.isDefault || countRes.total === 0
  if (nextDefault) await clearDefault(openid)

  if (addressId) {
    const current = await db.collection('addresses').doc(addressId).get()
      .then(r => r.data)
      .catch(() => null)
    if (!current) return { ok: false, msg: 'ADDRESS_NOT_FOUND' }
    if (current.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }

    await db.collection('addresses').doc(addressId).update({
      data: {
        ...address,
        isDefault: nextDefault,
        updatedAt: db.serverDate()
      }
    })
    return { ok: true, addressId }
  }

  const added = await db.collection('addresses').add({
    data: {
      ...address,
      userId: openid,
      isDefault: nextDefault,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  })
  return { ok: true, addressId: added._id }
}

async function removeAddress(openid, event) {
  const addressId = String(event.addressId || '').trim()
  if (!addressId) return { ok: false, msg: 'ADDRESS_ID_REQUIRED' }

  const current = await db.collection('addresses').doc(addressId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!current) return { ok: false, msg: 'ADDRESS_NOT_FOUND' }
  if (current.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }

  await db.collection('addresses').doc(addressId).remove()

  if (current.isDefault) {
    const next = await db.collection('addresses')
      .where({ userId: openid })
      .orderBy('updatedAt', 'desc')
      .limit(1)
      .get()
      .then(r => r.data[0])
      .catch(() => null)
    if (next && next._id) {
      await db.collection('addresses').doc(next._id).update({
        data: {
          isDefault: true,
          updatedAt: db.serverDate()
        }
      })
    }
  }

  return { ok: true, addressId }
}

async function setDefaultAddress(openid, event) {
  const addressId = String(event.addressId || '').trim()
  if (!addressId) return { ok: false, msg: 'ADDRESS_ID_REQUIRED' }

  const current = await db.collection('addresses').doc(addressId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!current) return { ok: false, msg: 'ADDRESS_NOT_FOUND' }
  if (current.userId !== openid) return { ok: false, msg: 'NO_PERMISSION' }

  await clearDefault(openid)
  await db.collection('addresses').doc(addressId).update({
    data: {
      isDefault: true,
      updatedAt: db.serverDate()
    }
  })
  return { ok: true, addressId }
}

async function clearDefault(openid) {
  await db.collection('addresses').where({ userId: openid }).update({
    data: {
      isDefault: false,
      updatedAt: db.serverDate()
    }
  }).catch(() => null)
}
