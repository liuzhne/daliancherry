const { call } = require('../../../utils/cloud.js')
const { formatAddress } = require('../../../utils/util.js')

const SELECTED_ADDRESS_STORAGE = 'zzx_selected_address'

function chooseWxAddress() {
  return new Promise((resolve, reject) => {
    wx.chooseAddress({
      success: resolve,
      fail: reject
    })
  })
}

function normalizeWxAddress(res) {
  return {
    name: res.userName,
    phone: res.telNumber,
    province: res.provinceName,
    city: res.cityName,
    district: res.countyName,
    detail: res.detailInfo
  }
}

Page({
  data: {
    loading: true,
    redeeming: false,
    card: null,
    specText: '',
    address: null,
    addressText: '',
    giftMessage: ''
  },

  onLoad(options) {
    this.giftcardId = options.giftcardId
    this.load()
    this.loadDefaultAddress()
  },

  onShow() {
    const selected = wx.getStorageSync(SELECTED_ADDRESS_STORAGE)
    if (selected && selected.name) {
      wx.removeStorageSync(SELECTED_ADDRESS_STORAGE)
      this.applyAddress(selected)
    }
  },

  async load() {
    try {
      const res = await call('giftcard', {
        action: 'detail',
        giftcardId: this.giftcardId
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const card = res.card || {}
      const sku = card.skuSnapshot || {}
      this.setData({
        loading: false,
        card,
        specText: [sku.grade, sku.pack].filter(Boolean).join(' / ')
      })
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  async loadDefaultAddress() {
    try {
      const res = await call('address', { action: 'list' })
      if (!res || !res.ok) return
      const address = (res.list || [])[0]
      if (address && !this.data.address) this.applyAddress(address)
    } catch (e) {
      // 默认地址加载失败不影响手动选择。
    }
  },

  chooseAddress() {
    wx.showActionSheet({
      itemList: ['从地址簿选择', '微信地址导入'],
      success: res => {
        if (res.tapIndex === 0) {
          wx.navigateTo({ url: '/pages/address/list/list?select=1' })
        } else if (res.tapIndex === 1) {
          this.importWxAddress()
        }
      }
    })
  },

  async importWxAddress() {
    try {
      const wxAddress = await chooseWxAddress()
      const address = normalizeWxAddress(wxAddress)
      this.applyAddress(address)
      call('address', { action: 'save', address }).catch(() => null)
    } catch (e) {
      wx.showToast({ title: '未选择地址', icon: 'none' })
    }
  },

  applyAddress(address) {
    this.setData({
      address: {
        name: address.name,
        phone: address.phone,
        province: address.province,
        city: address.city,
        district: address.district,
        detail: address.detail
      },
      addressText: formatAddress(address)
    })
  },

  inputMessage(e) {
    this.setData({ giftMessage: e.detail.value })
  },

  async redeem() {
    const { card, address, giftMessage, redeeming } = this.data
    if (redeeming) return
    if (!card || card.status !== 'active') {
      wx.showToast({ title: '礼品卡不可用', icon: 'none' })
      return
    }
    if (!address) {
      wx.showToast({ title: '请选择收货地址', icon: 'none' })
      return
    }

    this.setData({ redeeming: true })
    try {
      const res = await call('giftcard', {
        action: 'redeem',
        giftcardId: this.giftcardId,
        address,
        giftMessage
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ redeeming: false })
        return
      }
      wx.redirectTo({ url: `/pages/order/detail/detail?orderId=${res.orderId}` })
    } catch (e) {
      wx.showToast({ title: '提货失败', icon: 'none' })
      this.setData({ redeeming: false })
    }
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      CARD_ID_REQUIRED: '礼品卡缺失',
      CARD_NOT_FOUND: '礼品卡不存在',
      CARD_NOT_ACTIVE: '礼品卡不可用',
      CARD_EXPIRED: '礼品卡已过期',
      CARD_TYPE_UNSUPPORTED: '暂不支持该卡类型',
      NO_PERMISSION: '无权操作',
      NO_ADDRESS: '请选择收货地址',
      SKU_NOT_FOUND: '规格不存在',
      OFF_SALE: '商品已下架',
      STOCK_NOT_ENOUGH: '库存不足',
      BATCH_CLOSED: '预售档期已关闭'
    }
    return map[msg] || '操作失败'
  }
})
