const { call } = require('../../../utils/cloud.js')
const { formatPrice } = require('../../../utils/util.js')

const SELECTED_COUPON_STORAGE = 'zzx_selected_coupon'

function couponText(coupon) {
  if (!coupon) return ''
  return `满 ¥${formatPrice(coupon.thresholdFen)} 减 ¥${formatPrice(coupon.amountFen)}`
}

Page({
  data: {
    loading: true,
    selectMode: false,
    amountFen: 0,
    templates: [],
    coupons: []
  },

  onLoad(options) {
    const selectMode = options.select === '1'
    this.setData({
      selectMode,
      amountFen: Number(options.amountFen || 0)
    })
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    if (this.data.selectMode) {
      await this.loadAvailable()
    } else {
      await Promise.all([this.loadTemplates(), this.loadMine()])
      this.setData({ loading: false })
    }
  },

  async loadTemplates() {
    try {
      const res = await call('coupon', { action: 'templates' })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        return
      }
      this.setData({
        templates: (res.list || []).map(item => ({
          ...item,
          couponText: couponText(item)
        }))
      })
    } catch (e) {
      wx.showToast({ title: '优惠券加载失败', icon: 'none' })
    }
  },

  async loadMine() {
    try {
      const res = await call('coupon', { action: 'my' })
      if (!res || !res.ok) return
      this.setData({
        coupons: (res.list || []).map(item => this.formatUserCoupon(item))
      })
    } catch (e) {
      // 可领券已能展示时，用户券加载失败不阻塞页面。
    }
  },

  async loadAvailable() {
    try {
      const res = await call('coupon', {
        action: 'available',
        amountFen: this.data.amountFen
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      this.setData({
        loading: false,
        coupons: (res.list || []).map(item => this.formatUserCoupon(item))
      })
    } catch (e) {
      wx.showToast({ title: '可用券加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  formatUserCoupon(item) {
    const coupon = item.coupon || {}
    return {
      ...item,
      title: coupon.title || '优惠券',
      couponText: couponText(coupon),
      validText: coupon.validTo ? `有效期至 ${coupon.validTo}` : '',
      discountText: item.discountFen ? formatPrice(item.discountFen) : formatPrice(coupon.amountFen)
    }
  },

  async claim(e) {
    const couponId = e.currentTarget.dataset.id
    if (!couponId) return
    try {
      const res = await call('coupon', {
        action: 'claim',
        couponId
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        return
      }
      wx.showToast({ title: '已领取' })
      this.load()
    } catch (err) {
      wx.showToast({ title: '领取失败', icon: 'none' })
    }
  },

  selectCoupon(e) {
    if (!this.data.selectMode) return
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.coupons[index]
    if (!item) return
    wx.setStorageSync(SELECTED_COUPON_STORAGE, {
      userCouponId: item._id,
      title: item.title,
      couponText: item.couponText,
      discountFen: item.discountFen,
      discountText: item.discountText
    })
    wx.navigateBack()
  },

  clearCoupon() {
    if (!this.data.selectMode) return
    wx.setStorageSync(SELECTED_COUPON_STORAGE, { clear: true })
    wx.navigateBack()
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      COUPON_ID_REQUIRED: '优惠券缺失',
      COUPON_NOT_AVAILABLE: '优惠券不可领取',
      COUPON_SOLD_OUT: '优惠券已领完',
      COUPON_ALREADY_CLAIMED: '已经领取过'
    }
    return map[msg] || '操作失败'
  }
})
