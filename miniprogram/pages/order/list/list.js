const { call } = require('../../../utils/cloud.js')
const { formatPrice, formatOrderStatus, formatOrderType, formatDate } = require('../../../utils/util.js')

Page({
  data: {
    loading: true,
    activeStatus: '',
    statusTabs: [
      { key: 'all', value: '', label: '全部' },
      { key: 'pending', value: 'pending', label: '待付款' },
      { key: 'deposit_paid', value: 'deposit_paid', label: '待尾款' },
      { key: 'paid', value: 'paid', label: '待发货' },
      { key: 'shipped', value: 'shipped', label: '待收货' },
      { key: 'done', value: 'done', label: '已完成' },
      { key: 'canceled', value: 'canceled', label: '已取消' }
    ],
    list: [],
    emptyText: '暂无订单'
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const data = { action: 'list' }
      if (this.data.activeStatus) data.status = this.data.activeStatus
      const res = await call('order', data)
      const list = ((res && res.list) || []).map(order => {
        const first = (order.items || [])[0] || {}
        return {
          ...order,
          statusText: formatOrderStatus(order.status),
          payLabel: order.presalePaymentMode === 'deposit' && order.status === 'deposit_paid' ? '待付尾款' : '应付',
          payText: formatPrice(order.presalePaymentMode === 'deposit' && order.status === 'deposit_paid'
            ? order.finalPayAmountFen || 0
            : order.payAmountFen || 0),
          createdText: formatDate(order.createdAt),
          orderTypeText: formatOrderType(order.type),
          firstItem: first,
          itemTitle: first.snapshot && first.snapshot.title,
          itemSpec: first.snapshot ? `${first.snapshot.grade} / ${first.snapshot.pack}` : '',
          itemQty: first.qty || 0
        }
      })
      this.setData({
        list,
        loading: false,
        emptyText: this.currentEmptyText()
      })
    } catch (e) {
      wx.showToast({ title: '订单加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  switchStatus(e) {
    const status = e.currentTarget.dataset.status || ''
    if (status === this.data.activeStatus) return
    this.setData({ activeStatus: status, list: [] })
    this.load()
  },

  currentEmptyText() {
    const current = this.data.statusTabs.find(item => item.value === this.data.activeStatus)
    return current && current.value ? `暂无${current.label}订单` : '暂无订单'
  },

  goDetail(e) {
    wx.navigateTo({ url: `/pages/order/detail/detail?orderId=${e.currentTarget.dataset.id}` })
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' })
  }
})
