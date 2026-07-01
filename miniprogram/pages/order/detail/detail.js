const { call } = require('../../../utils/cloud.js')
const { formatPrice, formatOrderStatus, formatOrderType, formatAftersaleStatus, formatAddress, formatDate } = require('../../../utils/util.js')
const { canRequestShippingSubscribe, requestShippingSubscribe } = require('../../../utils/subscribe.js')
const config = require('../../../config.js')

function requestPayment(payment) {
  return new Promise((resolve, reject) => {
    wx.requestPayment({
      ...payment,
      success: resolve,
      fail: reject
    })
  })
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

Page({
  data: {
    loading: true,
    paying: false,
    devPaying: false,
    subscribingShipping: false,
    canceling: false,
    receiving: false,
    enableDevPay: !!config.enableDevPay,
    canSubscribeShipping: canRequestShippingSubscribe(),
    order: null,
    logistics: null,
    logisticsTraces: [],
    aftersales: [],
    reviews: [],
    statusText: '',
    orderTypeText: '',
    addressText: '',
    createdText: '',
    amountText: '0.00',
    freightText: '0.00',
    freightRuleText: '',
    discountText: '0.00',
    discountLabel: '优惠',
    payText: '0.00',
    depositText: '0.00',
    finalPayText: '0.00',
    totalDueText: '0.00',
    finalStatusText: '',
    isDepositOrder: false,
    canAftersale: true,
    canReview: true,
    isGiftcardPurchase: false
  },

  onLoad(options) {
    this.orderId = options.orderId
  },

  onShow() {
    if (!this.orderId) return
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('order', { action: 'detail', orderId: this.orderId })
      if (!res || !res.ok) {
        wx.showToast({ title: '订单不存在', icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const order = res.order
      const isGiftcardPurchase = order.type === 'giftcard_purchase'
      const isDepositOrder = order.presalePaymentMode === 'deposit'
      const currentPayFen = isDepositOrder && order.status === 'deposit_paid'
        ? Number(order.finalPayAmountFen || 0)
        : Number(order.payAmountFen || 0)
      const reviewRes = await call('review', { action: 'orderReview', orderId: this.orderId }).catch(() => null)
      const reviews = reviewRes && reviewRes.ok ? reviewRes.list || [] : []
      const reviewedMap = {}
      reviews.forEach(item => {
        reviewedMap[item.skuId] = true
      })
      order.items = (order.items || []).map(item => ({
        ...item,
        linePriceText: formatPrice((item.priceFen || 0) * (item.qty || 0)),
        reviewed: !!reviewedMap[item.skuId]
      }))
      this.setData({
        loading: false,
        order,
        logistics: res.logistics,
        logisticsTraces: this.formatTraces(res.logistics),
        reviews,
        aftersales: (res.aftersales || []).map(item => ({
          ...item,
          statusText: formatAftersaleStatus(item.status),
          createdText: formatDate(item.createdAt),
          refundText: item.refundAmountFen ? formatPrice(item.refundAmountFen) : '',
          refundStatusText: item.refundSnapshot && item.refundSnapshot.statusText || ''
        })),
        statusText: formatOrderStatus(order.status),
        orderTypeText: formatOrderType(order.type),
        addressText: formatAddress(order.addressSnapshot),
        createdText: formatDate(order.createdAt),
        amountText: formatPrice(order.amountFen),
        freightText: formatPrice(order.freightFen),
        freightRuleText: this.shippingRuleText(order.shippingQuote),
        discountText: formatPrice(order.discountFen || 0),
        discountLabel: order.giftcardDeductFen > 0
          ? '礼品卡抵扣'
          : (order.couponSnapshot && order.couponSnapshot.title) || '优惠',
        payText: formatPrice(currentPayFen),
        depositText: formatPrice(order.depositAmountFen || order.payAmountFen || 0),
        finalPayText: formatPrice(order.finalPayAmountFen || 0),
        totalDueText: formatPrice(order.totalDueFen || ((order.amountFen || 0) + (order.freightFen || 0) - (order.discountFen || 0) - (order.giftcardDeductFen || 0))),
        finalStatusText: order.finalStatus === 'paid' ? '尾款已付' : '尾款待付',
        isDepositOrder,
        canAftersale: !isGiftcardPurchase,
        canReview: !isGiftcardPurchase,
        isGiftcardPurchase
      })
    } catch (e) {
      wx.showToast({ title: '订单加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  formatTraces(logistics) {
    const traces = logistics && Array.isArray(logistics.traces) ? logistics.traces : []
    return traces.slice().reverse().map((trace, index) => ({
      ...trace,
      key: `${trace.time || ''}_${index}`,
      timeText: trace.time || '',
      locationText: trace.location || '',
      contentText: trace.content || '物流更新'
    }))
  },

  shippingRuleText(quote) {
    if (!quote || !quote.ruleName) return ''
    if (quote.freeShipping) return `${quote.ruleName} · 已包邮`
    const weight = quote.totalWeightJin ? `${quote.totalWeightJin}斤` : ''
    return [quote.ruleName, weight].filter(Boolean).join(' · ')
  },

  async payAgain() {
    if (this.data.paying) return
    this.setData({ paying: true })
    try {
      const payRes = await call('pay', { action: 'request', orderId: this.orderId })
      if (payRes && payRes.ok && payRes.payment) {
        await requestPayment(payRes.payment)
        await this.waitForStatus(['paid', 'deposit_paid', 'done'])
        await this.load()
        return
      }

      wx.showModal({
        title: '支付未配置',
        content: '当前未配置微信支付。可在配置完成后继续支付，或取消订单回补库存。',
        showCancel: false
      })
    } catch (e) {
      wx.showToast({ title: '支付未完成', icon: 'none' })
    } finally {
      this.setData({ paying: false })
    }
  },

  async payFinal() {
    if (this.data.paying) return
    this.setData({ paying: true })
    try {
      const payRes = await call('pay', { action: 'requestFinal', orderId: this.orderId })
      if (payRes && payRes.ok && payRes.payment) {
        await requestPayment(payRes.payment)
        await this.waitForStatus(['paid', 'done'])
        await this.load()
        return
      }

      wx.showModal({
        title: '支付未配置',
        content: '当前未配置微信支付。尾款可在配置完成后继续支付；测试环境可使用开发支付调试。',
        showCancel: false
      })
    } catch (e) {
      wx.showToast({ title: '支付未完成', icon: 'none' })
    } finally {
      this.setData({ paying: false })
    }
  },

  devMarkPaid() {
    if (!this.data.enableDevPay || this.data.devPaying) return
    wx.showModal({
      title: '开发支付调试',
      content: this.data.isDepositOrder ? '仅用于当前云开发测试环境，会把这笔预售订单标记为已付定金。' : '仅用于当前云开发测试环境，会把这笔订单直接标记为已付款。',
      success: async res => {
        if (!res.confirm) return
        this.setData({ devPaying: true })
        try {
          const payRes = await call('pay', {
            action: 'devMarkPaid',
            orderId: this.orderId
          })
          if (!payRes || !payRes.ok) {
            wx.showToast({ title: this.devPayText(payRes && payRes.msg), icon: 'none' })
            this.setData({ devPaying: false })
            return
          }

          wx.showToast({ title: '已标记付款' })
          await this.load()
        } catch (e) {
          wx.showToast({ title: '标记失败', icon: 'none' })
        } finally {
          this.setData({ devPaying: false })
        }
      }
    })
  },

  devMarkFinalPaid() {
    if (!this.data.enableDevPay || this.data.devPaying) return
    wx.showModal({
      title: '开发尾款调试',
      content: '仅用于当前云开发测试环境，会把这笔预售订单尾款标记为已付款。',
      success: async res => {
        if (!res.confirm) return
        this.setData({ devPaying: true })
        try {
          const payRes = await call('pay', {
            action: 'devMarkFinalPaid',
            orderId: this.orderId
          })
          if (!payRes || !payRes.ok) {
            wx.showToast({ title: this.devPayText(payRes && payRes.msg), icon: 'none' })
            this.setData({ devPaying: false })
            return
          }

          wx.showToast({ title: '尾款已标记' })
          await this.load()
        } catch (e) {
          wx.showToast({ title: '标记失败', icon: 'none' })
        } finally {
          this.setData({ devPaying: false })
        }
      }
    })
  },

  devPayText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      DEV_PAY_DISABLED: '开发支付未启用',
      ORDER_ID_REQUIRED: '订单缺失',
      ORDER_NOT_FOUND: '订单不存在',
      NO_PERMISSION: '无权操作',
      ORDER_NOT_PENDING: '当前状态不可标记',
      ORDER_NOT_DEPOSIT: '不是定金订单',
      ORDER_NOT_DEPOSIT_PAID: '定金尚未支付',
      FINAL_PAY_NOT_NEEDED: '无需支付尾款'
    }
    return map[msg] || '标记失败'
  },

  async waitForStatus(statuses) {
    const target = {}
    ;(statuses || []).forEach(status => {
      target[status] = true
    })
    for (let i = 0; i < 8; i += 1) {
      const res = await call('order', { action: 'detail', orderId: this.orderId }).catch(() => null)
      if (res && res.ok && res.order && target[res.order.status]) return res.order.status
      await sleep(700)
    }
    return ''
  },

  cancelOrder() {
    if (this.data.canceling) return
    wx.showModal({
      title: '取消订单',
      content: '取消后将回补库存，确认取消这个待付款订单？',
      success: async res => {
        if (!res.confirm) return
        this.setData({ canceling: true })
        try {
          const cancelRes = await call('cancelOrder', { orderId: this.orderId })
          if (!cancelRes || !cancelRes.ok) {
            wx.showToast({ title: this.cancelText(cancelRes && cancelRes.msg), icon: 'none' })
            this.setData({ canceling: false })
            return
          }
          wx.showToast({ title: '已取消' })
          await this.load()
        } catch (e) {
          wx.showToast({ title: '取消失败', icon: 'none' })
        } finally {
          this.setData({ canceling: false })
        }
      }
    })
  },

  cancelText(msg) {
    const map = {
      ORDER_NOT_FOUND: '订单不存在',
      NO_PERMISSION: '无权操作',
      CANNOT_CANCEL: '当前状态不可取消'
    }
    return map[msg] || '取消失败'
  },

  confirmReceipt() {
    if (this.data.receiving) return
    wx.showModal({
      title: '确认收货',
      content: '确认已经收到这笔订单的樱桃？',
      success: async res => {
        if (!res.confirm) return
        this.setData({ receiving: true })
        try {
          const confirmRes = await call('order', {
            action: 'confirmReceipt',
            orderId: this.orderId
          })
          if (!confirmRes || !confirmRes.ok) {
            wx.showToast({ title: this.confirmText(confirmRes && confirmRes.msg), icon: 'none' })
            this.setData({ receiving: false })
            return
          }
          wx.showToast({ title: '已确认' })
          await this.load()
        } catch (e) {
          wx.showToast({ title: '确认失败', icon: 'none' })
        } finally {
          this.setData({ receiving: false })
        }
      }
    })
  },

  confirmText(msg) {
    const map = {
      ORDER_NOT_FOUND: '订单不存在',
      NO_PERMISSION: '无权操作',
      ORDER_NOT_SHIPPED: '当前状态不可确认'
    }
    return map[msg] || '确认失败'
  },

  async subscribeShipping() {
    if (!this.data.canSubscribeShipping || this.data.subscribingShipping) return
    this.setData({ subscribingShipping: true })
    try {
      await requestShippingSubscribe()
      wx.showToast({ title: '已提交' })
    } catch (e) {
      wx.showToast({ title: '订阅失败', icon: 'none' })
    } finally {
      this.setData({ subscribingShipping: false })
    }
  },

  applyAftersale() {
    wx.navigateTo({ url: `/pages/aftersale/apply/apply?orderId=${this.orderId}` })
  },

  applyReview(e) {
    const skuId = e.currentTarget.dataset.skuId
    if (!skuId) return
    wx.navigateTo({ url: `/pages/review/apply/apply?orderId=${this.orderId}&skuId=${skuId}` })
  }
})
