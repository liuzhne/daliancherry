const { call } = require('../../utils/cloud.js')
const { formatPrice } = require('../../utils/util.js')
const config = require('../../config.js')

Page({
  data: {
    slogan: config.slogan,
    brandImage: '/assets/brand-logo.png',
    banners: [],
    articles: [],
    list: [],
    loading: true
  },

  onLoad() {
    this.loadList()
  },

  onPullDownRefresh() {
    this.loadList().then(() => wx.stopPullDownRefresh())
  },

  async loadList() {
    this.setData({ loading: true })
    try {
      const [res, contentRes] = await Promise.all([
        call('product', { action: 'list' }),
        call('content', { action: 'home' }).catch(() => null)
      ])
      const list = ((res && res.list) || []).map(p => ({
        ...p,
        priceText: formatPrice(p.minPriceFen)
      }))
      this.setData({
        list,
        banners: (contentRes && contentRes.banners) || [],
        articles: (contentRes && contentRes.articles) || [],
        loading: false
      })
    } catch (e) {
      wx.showToast({ title: '加载失败，请检查云环境', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/product/detail?spuId=${id}` })
  },

  tapBanner(e) {
    const index = Number(e.currentTarget.dataset.index)
    const banner = this.data.banners[index]
    if (!banner) return
    if (banner.linkType === 'product' && banner.linkValue) {
      wx.navigateTo({ url: `/pages/product/detail?spuId=${banner.linkValue}` })
      return
    }
    if (banner.linkType === 'article' && banner.linkValue) {
      wx.navigateTo({ url: `/pages/article/detail/detail?articleId=${banner.linkValue}` })
    }
  },

  goArticle(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pages/article/detail/detail?articleId=${id}` })
  }
})
