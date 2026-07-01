const { call } = require('../../../utils/cloud.js')

Page({
  data: {
    loading: true,
    article: null,
    paragraphs: []
  },

  onLoad(options) {
    this.articleId = options.articleId
    this.load()
  },

  async load() {
    if (!this.articleId) {
      wx.showToast({ title: '文章不存在', icon: 'none' })
      this.setData({ loading: false })
      return
    }
    try {
      const res = await call('content', {
        action: 'articleDetail',
        articleId: this.articleId
      })
      if (!res || !res.ok) {
        wx.showToast({ title: '文章不存在', icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const content = String(res.article.content || '')
      this.setData({
        loading: false,
        article: res.article,
        paragraphs: content.split(/\n+/).map(item => item.trim()).filter(Boolean)
      })
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  }
})
