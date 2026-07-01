const { call } = require('../../utils/cloud.js')
const app = getApp()

const LEVEL_TEXT = { normal: '普通会员', silver: '银卡会员', gold: '金卡会员', black: '黑卡会员' }

Page({
  data: {
    user: null,
    levelText: '',
    menus: [
      { key: 'orders', name: '我的订单' },
      { key: 'address', name: '收货地址' },
      { key: 'coupon', name: '优惠券' },
      { key: 'giftcard', name: '礼品卡' },
      { key: 'member', name: '会员中心' },
      { key: 'aftersale', name: '坏果包赔' },
      { key: 'review', name: '我的评价' },
      { key: 'admin', name: '运营入口' },
      { key: 'service', name: '联系客服' }
    ]
  },

  onShow() {
    if (app.globalData.userInfo) {
      this.setUser(app.globalData.userInfo)
      this.refreshUser()
    }
  },

  setUser(user) {
    this.setData({
      user,
      levelText: LEVEL_TEXT[user.memberLevel] || '普通会员'
    })
  },

  async login() {
    try {
      const res = await call('login', {})
      if (res && res.ok) {
        app.globalData.openid = res.openid
        app.globalData.userInfo = res.user
        this.setUser(res.user)
        wx.showToast({ title: '登录成功' })
      } else {
        wx.showToast({ title: '登录失败', icon: 'none' })
      }
    } catch (e) {
      wx.showToast({ title: '登录失败，请检查云环境', icon: 'none' })
    }
  },

  tapMenu(e) {
    const key = e.currentTarget.dataset.key
    const name = e.currentTarget.dataset.name
    if (key === 'orders') {
      wx.navigateTo({ url: '/pages/order/list/list' })
      return
    }
    if (key === 'address') {
      wx.navigateTo({ url: '/pages/address/list/list' })
      return
    }
    if (key === 'coupon') {
      wx.navigateTo({ url: '/pages/coupon/list/list' })
      return
    }
    if (key === 'giftcard') {
      wx.navigateTo({ url: '/pages/giftcard/list/list' })
      return
    }
    if (key === 'member') {
      wx.navigateTo({ url: '/pages/member/center/center' })
      return
    }
    if (key === 'aftersale') {
      wx.navigateTo({ url: '/pages/aftersale/list/list' })
      return
    }
    if (key === 'review') {
      wx.navigateTo({ url: '/pages/review/list/list' })
      return
    }
    if (key === 'admin') {
      wx.navigateTo({ url: '/pages/admin/index/index' })
      return
    }
    if (key === 'service') {
      wx.navigateTo({ url: '/pages/service/service' })
      return
    }
    wx.showToast({ title: `${name}暂不可用`, icon: 'none' })
  },

  async refreshUser() {
    try {
      const res = await call('login', {})
      if (res && res.ok) {
        app.globalData.openid = res.openid
        app.globalData.userInfo = res.user
        this.setUser(res.user)
      }
    } catch (e) {
      // 用户页保留已有本地用户信息，刷新失败不打断操作。
    }
  }
})
