const { call } = require('../../../utils/cloud.js')
const { formatPrice, formatOrderStatus, formatAftersaleStatus, formatDate } = require('../../../utils/util.js')

function joinSpec(snapshot) {
  if (!snapshot) return ''
  return [snapshot.grade, snapshot.pack].filter(Boolean).join(' / ')
}

Page({
  data: {
    loading: true,
    list: []
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('aftersale', { action: 'list' })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const list = (res.list || []).map(item => {
        const order = item.order || {}
        const first = order.firstItem || {}
        const snapshot = first.snapshot || {}
        return {
          ...item,
          statusText: formatAftersaleStatus(item.status),
          createdText: formatDate(item.createdAt),
          orderStatusText: order.status ? formatOrderStatus(order.status) : '',
          payText: order.payAmountFen != null ? formatPrice(order.payAmountFen) : '',
          itemTitle: snapshot.title || '订单商品',
          itemSpec: joinSpec(snapshot),
          itemQty: first.qty || 0,
          cover: snapshot.cover || '',
          variety: snapshot.variety || '',
          imageCount: (item.proofImages || []).length,
          refundText: item.refundAmountFen ? formatPrice(item.refundAmountFen) : '',
          refundStatusText: item.refundSnapshot && item.refundSnapshot.statusText || ''
        }
      })
      this.setData({ list, loading: false })
    } catch (e) {
      wx.showToast({ title: '售后加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  previewProof(e) {
    const index = Number(e.currentTarget.dataset.index)
    const images = (this.data.list[index] && this.data.list[index].proofImages) || []
    if (images.length === 0) return
    wx.previewImage({
      current: images[0],
      urls: images
    })
  },

  goOrder(e) {
    const orderId = e.currentTarget.dataset.orderId
    if (!orderId) return
    wx.navigateTo({ url: `/pages/order/detail/detail?orderId=${orderId}` })
  },

  goOrders() {
    wx.navigateTo({ url: '/pages/order/list/list' })
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      UNKNOWN_ACTION: '操作不存在'
    }
    return map[msg] || '售后加载失败'
  }
})
