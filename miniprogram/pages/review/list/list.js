const { call } = require('../../../utils/cloud.js')
const { formatDate } = require('../../../utils/util.js')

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
      const res = await call('review', { action: 'myList' })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      this.setData({
        loading: false,
        list: (res.list || []).map(item => ({
          ...item,
          createdText: formatDate(item.createdAt),
          statusText: this.statusText(item.auditStatus),
          imageCount: (item.images || []).length
        }))
      })
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  previewImages(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.list[index]
    if (!item || !item.images || item.images.length === 0) return
    wx.previewImage({ urls: item.images })
  },

  statusText(status) {
    const map = {
      pending: '待审核',
      approved: '已展示',
      rejected: '未展示'
    }
    return map[status] || '已提交'
  },

  errorText(msg) {
    return msg === 'NOT_LOGIN' ? '请先登录' : '加载失败'
  }
})
