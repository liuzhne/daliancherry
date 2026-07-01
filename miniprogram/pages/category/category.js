const { call } = require('../../utils/cloud.js')
const { formatPrice } = require('../../utils/util.js')

Page({
  data: {
    varieties: [],
    current: '',
    all: [],
    list: [],
    loading: true
  },

  onLoad() {
    this.load()
  },

  async load() {
    try {
      const res = await call('product', { action: 'list' })
      const all = ((res && res.list) || []).map(p => ({
        ...p,
        priceText: formatPrice(p.minPriceFen)
      }))
      const varieties = [...new Set(all.map(p => p.variety))]
      this.setData({
        all,
        varieties,
        current: varieties[0] || '',
        loading: false
      }, this.filter)
    } catch (e) {
      this.setData({ loading: false })
    }
  },

  selectVariety(e) {
    this.setData({ current: e.currentTarget.dataset.v }, this.filter)
  },

  filter() {
    const list = this.data.all.filter(p => p.variety === this.data.current)
    this.setData({ list })
  },

  goDetail(e) {
    wx.navigateTo({ url: `/pages/product/detail?spuId=${e.currentTarget.dataset.id}` })
  }
})
