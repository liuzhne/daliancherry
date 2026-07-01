const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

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

function normalizeStatus(value) {
  return value === 'hidden' ? 'hidden' : 'active'
}

function normalizeBanner(event) {
  const title = String(event.title || '').trim().slice(0, 40)
  const subtitle = String(event.subtitle || '').trim().slice(0, 80)
  const image = String(event.image || '').trim().slice(0, 300)
  const linkType = String(event.linkType || '').trim().slice(0, 20) || 'none'
  const linkValue = String(event.linkValue || '').trim().slice(0, 120)
  const sort = Number(event.sort)
  if (!title) return null
  return {
    title,
    subtitle,
    image,
    linkType,
    linkValue,
    sort: Number.isFinite(sort) ? sort : 100,
    status: normalizeStatus(event.status)
  }
}

function normalizeArticle(event) {
  const title = String(event.title || '').trim().slice(0, 50)
  const summary = String(event.summary || '').trim().slice(0, 120)
  const cover = String(event.cover || '').trim().slice(0, 300)
  const category = String(event.category || '').trim().slice(0, 20) || '产地故事'
  const content = String(event.content || '').trim().slice(0, 3000)
  const sort = Number(event.sort)
  if (!title || !summary || !content) return null
  return {
    title,
    summary,
    cover,
    category,
    content,
    sort: Number.isFinite(sort) ? sort : 100,
    status: normalizeStatus(event.status)
  }
}

async function home() {
  const [banners, articles] = await Promise.all([
    db.collection('banners')
      .where({ status: 'active' })
      .orderBy('sort', 'asc')
      .limit(5)
      .get()
      .then(r => r.data || [])
      .catch(() => []),
    db.collection('articles')
      .where({ status: 'active' })
      .orderBy('sort', 'asc')
      .limit(6)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
  ])
  return { ok: true, banners, articles }
}

async function articleDetail(event) {
  const articleId = String(event.articleId || '').trim()
  if (!articleId) return { ok: false, msg: 'ARTICLE_ID_REQUIRED' }

  const article = await db.collection('articles').doc(articleId).get()
    .then(r => r.data)
    .catch(() => null)
  if (!article || article.status !== 'active') return { ok: false, msg: 'ARTICLE_NOT_FOUND' }
  return { ok: true, article }
}

async function adminList(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const [banners, articles] = await Promise.all([
    db.collection('banners')
      .orderBy('sort', 'asc')
      .limit(50)
      .get()
      .then(r => r.data || [])
      .catch(() => []),
    db.collection('articles')
      .orderBy('sort', 'asc')
      .limit(50)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
  ])
  return { ok: true, banners, articles }
}

async function adminSaveBanner(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const banner = normalizeBanner(event)
  if (!banner) return { ok: false, msg: 'BAD_PARAMS' }
  const bannerId = String(event.bannerId || '').trim() || `banner_${Date.now()}`
  await db.collection('banners').doc(bannerId).set({
    data: {
      ...banner,
      updatedAt: db.serverDate()
    }
  })
  await writeAdminLog('content.banner.save', 'banner', bannerId, {
    title: banner.title,
    status: banner.status,
    sort: banner.sort
  })
  return { ok: true, bannerId }
}

async function adminSaveArticle(event) {
  const denied = checkAdmin(event.adminKey)
  if (denied) return { ok: false, msg: denied }

  const article = normalizeArticle(event)
  if (!article) return { ok: false, msg: 'BAD_PARAMS' }
  const articleId = String(event.articleId || '').trim() || `article_${Date.now()}`
  await db.collection('articles').doc(articleId).set({
    data: {
      ...article,
      updatedAt: db.serverDate()
    }
  })
  await writeAdminLog('content.article.save', 'article', articleId, {
    title: article.title,
    status: article.status,
    sort: article.sort
  })
  return { ok: true, articleId }
}

exports.main = async (event = {}) => {
  const action = event.action || 'home'
  if (action === 'home') return home(event)
  if (action === 'articleDetail') return articleDetail(event)
  if (action === 'adminList') return adminList(event)
  if (action === 'adminSaveBanner') return adminSaveBanner(event)
  if (action === 'adminSaveArticle') return adminSaveArticle(event)

  return { ok: false, msg: 'UNKNOWN_ACTION' }
}
