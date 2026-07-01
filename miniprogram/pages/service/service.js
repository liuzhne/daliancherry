const config = require('../../config.js')
const { call } = require('../../utils/cloud.js')

Page({
  data: {
    support: config.support || {}
  },

  onLoad() {
    this.loadSettings()
  },

  async loadSettings() {
    try {
      const res = await call('settings', { action: 'public' })
      if (res && res.ok && res.support) {
        this.setData({
          support: {
            ...(config.support || {}),
            ...res.support
          }
        })
      }
    } catch (e) {
      // 保留本地配置兜底，避免客服页因配置读取失败不可用。
    }
  },

  callPhone() {
    const phone = String(this.data.support.phone || '').trim()
    if (!phone) {
      wx.showToast({ title: '暂未配置客服电话', icon: 'none' })
      return
    }
    wx.makePhoneCall({ phoneNumber: phone })
  },

  copyWechat() {
    const wechat = String(this.data.support.wechat || '').trim()
    if (!wechat) {
      wx.showToast({ title: '暂未配置微信号', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: wechat,
      success: () => wx.showToast({ title: '已复制微信号' })
    })
  },

  goOrders() {
    wx.navigateTo({ url: '/pages/order/list/list' })
  },

  goAftersales() {
    wx.navigateTo({ url: '/pages/aftersale/list/list' })
  }
})
