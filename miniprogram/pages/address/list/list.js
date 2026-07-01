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
    selecting: false,
    list: []
  },

  onLoad(options) {
    this.setData({ selecting: options.select === '1' })
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('address', { action: 'list' })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const list = (res.list || []).map(item => ({
        ...item,
        addressText: formatAddress(item)
      }))
      this.setData({ list, loading: false })
    } catch (e) {
      wx.showToast({ title: '地址加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  selectAddress(e) {
    const index = Number(e.currentTarget.dataset.index)
    const address = this.data.list[index]
    if (!address) return
    if (!this.data.selecting) {
      wx.navigateTo({ url: `/pages/address/edit/edit?addressId=${address._id}` })
      return
    }

    wx.setStorageSync(SELECTED_ADDRESS_STORAGE, {
      _id: address._id,
      name: address.name,
      phone: address.phone,
      province: address.province,
      city: address.city,
      district: address.district,
      detail: address.detail
    })
    wx.navigateBack()
  },

  editAddress(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pages/address/edit/edit?addressId=${id}` })
  },

  addAddress() {
    wx.navigateTo({ url: '/pages/address/edit/edit' })
  },

  async importWxAddress() {
    try {
      const wxAddress = await chooseWxAddress()
      const address = normalizeWxAddress(wxAddress)
      const res = await call('address', {
        action: 'save',
        address
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        return
      }
      wx.showToast({ title: '已导入' })
      this.load()
    } catch (e) {
      wx.showToast({ title: '未选择地址', icon: 'none' })
    }
  },

  async setDefault(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    try {
      const res = await call('address', {
        action: 'setDefault',
        addressId: id
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        return
      }
      this.load()
    } catch (err) {
      wx.showToast({ title: '设置失败', icon: 'none' })
    }
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      BAD_PARAMS: '地址信息不完整',
      ADDRESS_LIMIT: '地址数量已达上限',
      ADDRESS_NOT_FOUND: '地址不存在',
      NO_PERMISSION: '无权操作'
    }
    return map[msg] || '操作失败'
  }
})
