const { call } = require('../../../utils/cloud.js')
const { formatPrice, formatDate } = require('../../../utils/util.js')

const LOG_TYPE_LABELS = {
  issue: '发卡',
  purchase_issue: '购买发卡',
  bind: '绑定',
  share_create: '生成赠送卡片',
  share_claim: '领取赠送卡片',
  redeem: '提货核销',
  order_deduct: '订单抵扣',
  order_cancel_return: '取消返还',
  order_timeout_return: '超时返还',
  refund: '退卡退款',
  refund_pending: '退款处理中'
}

function statusText(status, type) {
  if (type === 'balance' && status === 'active') return '可抵扣'
  const map = {
    pending_payment: '待付款',
    active: '可提货',
    redeemed: '已核销',
    disabled: '已停用',
    refunded: '已退卡',
    refund_pending: '退款中',
    expired: '已过期'
  }
  return map[status] || '未知'
}

function formatLog(log) {
  const parts = []
  if (Number(log.amountFen || 0) > 0) parts.push(`¥${formatPrice(log.amountFen)}`)
  if (log.cardType === 'balance') parts.push(`余额 ¥${formatPrice(log.balanceAfterFen || 0)}`)
  if (log.orderId) parts.push(`订单 ${String(log.orderId).slice(-8)}`)
  return {
    ...log,
    typeText: LOG_TYPE_LABELS[log.type] || log.type || '流水',
    createdText: formatDate(log.createdAt),
    detailText: parts.join(' · ')
  }
}

function decodeShareToken(value) {
  try {
    return decodeURIComponent(value)
  } catch (e) {
    return value
  }
}

Page({
  data: {
    loading: true,
    binding: false,
    buying: false,
    sharingIndex: -1,
    shareToken: '',
    claimingShare: false,
    cardNo: '',
    secret: '',
    purchaseOptions: [
      { amountFen: 10000, label: '¥100' },
      { amountFen: 30000, label: '¥300' },
      { amountFen: 50000, label: '¥500' }
    ],
    purchaseAmountFen: 30000,
    customAmount: '',
    purchased: [],
    list: []
  },

  onLoad(options = {}) {
    const shareToken = String(options.shareToken || '').trim()
    if (shareToken) {
      this.setData({ shareToken: decodeShareToken(shareToken) })
    }
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('giftcard', { action: 'my' })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      this.setData({
        loading: false,
        purchased: (res.purchased || []).map(item => ({
          ...item,
          statusText: this.purchaseStatusText(item),
          balanceText: formatPrice(item.initialBalanceFen || item.balanceFen || 0),
          createdText: formatDate(item.createdAt),
          paidText: formatDate(item.paidAt),
          shareReady: false,
          shareToken: '',
          shareExpiresText: ''
        })),
        list: (res.list || []).map(item => ({
          ...item,
          statusText: statusText(item.status, item.type),
          typeText: item.type === 'balance' ? '面额储值卡' : '提货权卡',
          balanceText: item.type === 'balance' ? formatPrice(item.balanceFen || 0) : '',
          specText: item.skuSnapshot
            ? [item.skuSnapshot.grade, item.skuSnapshot.pack].filter(Boolean).join(' / ')
            : '',
          canRedeem: item.type !== 'balance' && item.status === 'active',
          recentLogs: (item.recentLogs || []).map(formatLog)
        }))
      })
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  purchaseStatusText(item) {
    const map = {
      pending_payment: '待付款',
      active: item.ownerId ? '已绑定' : '可赠送',
      redeemed: '已用完',
      disabled: '已失效',
      refunded: '已退卡',
      refund_pending: '退款中',
      expired: '已过期'
    }
    return map[item.status] || '未知'
  },

  choosePurchaseAmount(e) {
    const amountFen = Number(e.currentTarget.dataset.amountFen || 0)
    if (!amountFen) return
    this.setData({ purchaseAmountFen: amountFen, customAmount: '' })
  },

  inputCustomAmount(e) {
    const value = e.detail.value
    const yuan = Number(value)
    this.setData({
      customAmount: value,
      purchaseAmountFen: Number.isFinite(yuan) && yuan > 0 ? Math.round(yuan * 100) : this.data.purchaseAmountFen
    })
  },

  async createPurchaseOrder() {
    const amountFen = Number(this.data.purchaseAmountFen || 0)
    if (!Number.isInteger(amountFen) || amountFen <= 0) {
      wx.showToast({ title: '请输入购买金额', icon: 'none' })
      return
    }
    if (this.data.buying) return
    this.setData({ buying: true })
    try {
      const res = await call('giftcard', {
        action: 'createPurchaseOrder',
        amountFen
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ buying: false })
        return
      }
      wx.navigateTo({ url: `/pages/order/detail/detail?orderId=${res.orderId}` })
      this.setData({ buying: false })
    } catch (e) {
      wx.showToast({ title: '创建订单失败', icon: 'none' })
      this.setData({ buying: false })
    }
  },

  inputCardNo(e) {
    this.setData({ cardNo: e.detail.value })
  },

  inputSecret(e) {
    this.setData({ secret: e.detail.value })
  },

  async bindCard() {
    const cardNo = String(this.data.cardNo || '').trim()
    const secret = String(this.data.secret || '').trim()
    if (!cardNo || !secret) {
      wx.showToast({ title: '请输入卡号和卡密', icon: 'none' })
      return
    }
    if (this.data.binding) return
    this.setData({ binding: true })
    try {
      const res = await call('giftcard', {
        action: 'bind',
        cardNo,
        secret
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ binding: false })
        return
      }
      wx.showToast({ title: '已绑定' })
      this.setData({ cardNo: '', secret: '', binding: false })
      this.load()
    } catch (e) {
      wx.showToast({ title: '绑定失败', icon: 'none' })
      this.setData({ binding: false })
    }
  },

  redeem(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pages/giftcard/redeem/redeem?giftcardId=${id}` })
  },

  viewOrder(e) {
    const orderId = e.currentTarget.dataset.orderId
    if (!orderId) return
    wx.navigateTo({ url: `/pages/order/detail/detail?orderId=${orderId}` })
  },

  copyPurchased(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    const item = this.data.purchased[index]
    if (!item || !field) return
    const value = String(item[field] || '').trim()
    if (!value) {
      wx.showToast({ title: '暂无可复制内容', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: value,
      success: () => wx.showToast({ title: field === 'secret' ? '已复制卡密' : '已复制卡号' })
    })
  },

  async prepareGiftShare(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.purchased[index]
    if (!item || !item._id || !item.canShare) return
    if (this.data.sharingIndex >= 0) return
    this.setData({ sharingIndex: index })
    try {
      const res = await call('giftcard', {
        action: 'createShare',
        giftcardId: item._id
      })
      if (!res || !res.ok || !res.shareToken) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ sharingIndex: -1 })
        return
      }
      const purchased = this.data.purchased.slice()
      purchased[index] = {
        ...item,
        shareReady: true,
        shareToken: res.shareToken,
        shareExpiresText: formatDate(res.expiresAtMs)
      }
      this.setData({ purchased, sharingIndex: -1 })
      wx.showToast({ title: '赠送卡片已生成' })
    } catch (e2) {
      wx.showToast({ title: '生成失败', icon: 'none' })
      this.setData({ sharingIndex: -1 })
    }
  },

  async claimSharedCard() {
    const shareToken = String(this.data.shareToken || '').trim()
    if (!shareToken) return
    if (this.data.claimingShare) return
    this.setData({ claimingShare: true })
    try {
      const res = await call('giftcard', {
        action: 'claimShare',
        shareToken
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ claimingShare: false })
        return
      }
      wx.showToast({ title: '已领取' })
      this.setData({
        shareToken: '',
        claimingShare: false
      })
      this.load()
    } catch (e) {
      wx.showToast({ title: '领取失败', icon: 'none' })
      this.setData({ claimingShare: false })
    }
  },

  onShareAppMessage(options) {
    const index = Number(options && options.target && options.target.dataset && options.target.dataset.index)
    const item = this.data.purchased[index]
    if (item && item.shareToken) {
      return {
        title: `送你一张${item.title || '真正鲜礼品卡'}`,
        path: `/pages/giftcard/list/list?shareToken=${encodeURIComponent(item.shareToken)}`
      }
    }
    return {
      title: '真正鲜礼品卡',
      path: '/pages/giftcard/list/list'
    }
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      BAD_PARAMS: '请输入卡号和卡密',
      CARD_NOT_FOUND: '礼品卡不存在',
      CARD_SECRET_INVALID: '卡密不正确',
      CARD_NOT_ACTIVE: '礼品卡不可用',
      CARD_EXPIRED: '礼品卡已过期',
      CARD_BOUND: '礼品卡已被绑定',
      CARD_NOT_SHAREABLE: '该礼品卡暂不支持分享',
      BAD_AMOUNT: '购买金额不正确',
      SHARE_NOT_FOUND: '赠送卡片不存在',
      SHARE_NOT_ACTIVE: '赠送卡片不可用',
      SHARE_EXPIRED: '赠送卡片已过期',
      SHARE_INVALID: '赠送卡片校验失败',
      CANNOT_CLAIM_OWN_SHARE: '不能领取自己赠送的礼品卡'
    }
    return map[msg] || '操作失败'
  }
})
