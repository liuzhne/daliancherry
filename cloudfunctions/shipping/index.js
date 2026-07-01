const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const DEFAULT_TEMPLATE = {
  name: '默认冷链运费',
  status: 'active',
  rules: [
    {
      name: '全国冷链',
      regions: ['*'],
      firstWeightJin: 3,
      firstFeeFen: 1200,
      extraWeightJin: 1,
      extraFeeFen: 300,
      remoteSurchargeFen: 0,
      freeThresholdFen: 19800,
      memberFreeThresholdFen: {
        silver: 16800,
        gold: 12800,
        black: 0
      }
    }
  ]
}

function normalizeQty(qty) {
  const n = Number(qty)
  if (!Number.isInteger(n) || n < 1) return 0
  return n
}

function normalizeItems(event) {
  const rawItems = Array.isArray(event.items)
    ? event.items
    : [{ skuId: event.skuId, qty: event.qty || 1 }]
  const map = {}
  rawItems.forEach(item => {
    const skuId = String((item && item.skuId) || '').trim()
    const qty = normalizeQty(item && item.qty)
    if (!skuId || qty < 1) return
    map[skuId] = (map[skuId] || 0) + qty
  })
  return Object.keys(map).slice(0, 20).map(skuId => ({ skuId, qty: map[skuId] }))
}

function normalizeAddress(address) {
  if (!address || typeof address !== 'object') return null
  const normalized = {
    province: String(address.province || '').trim(),
    city: String(address.city || '').trim(),
    district: String(address.district || '').trim()
  }
  if (!normalized.province && !normalized.city && !normalized.district) return null
  return normalized
}

function normalizeAmount(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) return 0
  return n
}

function canUseMemberPrice(user) {
  return !!(user && user.memberLevel && user.memberLevel !== 'normal')
}

function effectivePriceFen(sku, user) {
  const base = Number(sku.priceFen || 0)
  const member = Number(sku.memberPriceFen || 0)
  if (canUseMemberPrice(user) && member > 0 && member < base) return member
  return base
}

function parseWeightJin(value) {
  const text = String(value || '').trim()
  const match = text.match(/(\d+(?:\.\d+)?)/)
  if (!match) return 1
  const n = Number(match[1])
  if (!Number.isFinite(n) || n <= 0) return 1
  if (/kg|KG|公斤|千克/.test(text)) return n * 2
  return n
}

function addressText(address) {
  if (!address) return ''
  return [address.province, address.city, address.district].filter(Boolean).join(' ')
}

function regionMatches(address, regions) {
  if (!Array.isArray(regions) || regions.length === 0) return false
  if (regions.includes('*')) return true
  const text = addressText(address)
  return regions.some(region => {
    const value = String(region || '').trim()
    return value && (text.includes(value) || value.includes(address.province))
  })
}

function pickRule(template, address) {
  const rules = Array.isArray(template && template.rules) ? template.rules : []
  return rules.find(rule => regionMatches(address, rule.regions)) || rules.find(rule => {
    return Array.isArray(rule.regions) && rule.regions.includes('*')
  }) || DEFAULT_TEMPLATE.rules[0]
}

function memberFreeThreshold(rule, memberLevel) {
  const map = rule.memberFreeThresholdFen || {}
  const value = map[memberLevel]
  return value == null ? Number(rule.freeThresholdFen || 0) : Number(value)
}

function calcFreightQuote({ amountFen, totalWeightJin, address, memberLevel, template }) {
  const rule = pickRule(template || DEFAULT_TEMPLATE, address || {})
  const freeThresholdFen = memberFreeThreshold(rule, memberLevel)
  if (freeThresholdFen >= 0 && amountFen >= freeThresholdFen) {
    return {
      freightFen: 0,
      freeShipping: true,
      freeThresholdFen,
      ruleName: rule.name || '冷链运费',
      totalWeightJin,
      remoteSurchargeFen: Number(rule.remoteSurchargeFen || 0)
    }
  }

  const firstWeight = Math.max(0.1, Number(rule.firstWeightJin || 1))
  const extraWeight = Math.max(0.1, Number(rule.extraWeightJin || 1))
  const overWeight = Math.max(0, totalWeightJin - firstWeight)
  const extraSteps = Math.ceil(overWeight / extraWeight)
  const freightFen = Number(rule.firstFeeFen || 0) +
    extraSteps * Number(rule.extraFeeFen || 0) +
    Number(rule.remoteSurchargeFen || 0)

  return {
    freightFen: Math.max(0, freightFen),
    freeShipping: false,
    freeThresholdFen,
    ruleName: rule.name || '冷链运费',
    totalWeightJin,
    remoteSurchargeFen: Number(rule.remoteSurchargeFen || 0)
  }
}

async function getCurrentUser(openid) {
  return db.collection('users')
    .where({ openid })
    .limit(1)
    .get()
    .then(r => r.data[0] || null)
    .catch(() => null)
}

async function loadTemplate() {
  return db.collection('shipping_templates')
    .where({ status: 'active' })
    .orderBy('sort', 'asc')
    .limit(1)
    .get()
    .then(r => r.data[0] || DEFAULT_TEMPLATE)
    .catch(() => DEFAULT_TEMPLATE)
}

async function quote(openid, event) {
  const items = normalizeItems(event)
  const address = normalizeAddress(event.address)
  if (items.length === 0) return { ok: false, msg: 'BAD_PARAMS' }
  if (!address) return { ok: false, msg: 'NO_ADDRESS' }

  const skuIds = items.map(item => item.skuId)
  const [user, template, skus] = await Promise.all([
    getCurrentUser(openid),
    loadTemplate(),
    db.collection('skus')
      .where({ _id: _.in(skuIds) })
      .limit(50)
      .get()
      .then(r => r.data || [])
      .catch(() => [])
  ])

  const skuMap = {}
  skus.forEach(sku => {
    skuMap[sku._id] = sku
  })

  let amountFen = normalizeAmount(event.amountFen)
  let calculatedAmountFen = 0
  let totalWeightJin = 0
  items.forEach(item => {
    const sku = skuMap[item.skuId]
    if (!sku) return
    calculatedAmountFen += effectivePriceFen(sku, user) * item.qty
    totalWeightJin += parseWeightJin(sku.weight || sku.pack) * item.qty
  })
  if (amountFen <= 0) amountFen = calculatedAmountFen
  if (totalWeightJin <= 0) totalWeightJin = items.reduce((sum, item) => sum + item.qty, 0)

  const memberLevel = user && user.memberLevel ? user.memberLevel : 'normal'
  const quoteResult = calcFreightQuote({
    amountFen,
    totalWeightJin,
    address,
    memberLevel,
    template
  })

  return {
    ok: true,
    ...quoteResult,
    amountFen,
    memberLevel,
    ruleText: quoteResult.freeShipping
      ? `${quoteResult.ruleName} · 已包邮`
      : `${quoteResult.ruleName} · ${totalWeightJin}斤`
  }
}

exports.main = async (event = {}) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, msg: 'NOT_LOGIN' }

  const action = event.action || 'quote'
  if (action === 'quote') return quote(OPENID, event)
  return { ok: false, msg: 'UNKNOWN_ACTION' }
}
