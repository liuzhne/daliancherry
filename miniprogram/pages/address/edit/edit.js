const { call } = require('../../../utils/cloud.js')

Page({
  data: {
    loading: false,
    saving: false,
    deleting: false,
    addressId: '',
    form: {
      name: '',
      phone: '',
      province: '',
      city: '',
      district: '',
      detail: ''
    },
    region: [],
    regionText: '',
    isDefault: false
  },

  onLoad(options) {
    if (options.addressId) {
      this.setData({ addressId: options.addressId })
      this.loadAddress(options.addressId)
    }
  },

  async loadAddress(addressId) {
    this.setData({ loading: true })
    try {
      const res = await call('address', {
        action: 'detail',
        addressId
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const address = res.address
      this.setData({
        loading: false,
        form: {
          name: address.name || '',
          phone: address.phone || '',
          province: address.province || '',
          city: address.city || '',
          district: address.district || '',
          detail: address.detail || ''
        },
        region: [address.province, address.city, address.district].filter(Boolean),
        regionText: [address.province, address.city, address.district].filter(Boolean).join(' '),
        isDefault: !!address.isDefault
      })
    } catch (e) {
      wx.showToast({ title: '地址加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  inputField(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    this.setData({ [`form.${field}`]: e.detail.value })
  },

  pickRegion(e) {
    const region = e.detail.value || []
    this.setData({
      region,
      regionText: region.join(' '),
      'form.province': region[0] || '',
      'form.city': region[1] || '',
      'form.district': region[2] || ''
    })
  },

  toggleDefault(e) {
    this.setData({ isDefault: e.detail.value })
  },

  async save() {
    if (this.data.saving) return
    const address = this.normalizedForm()
    if (!address) {
      wx.showToast({ title: '请补全地址信息', icon: 'none' })
      return
    }

    this.setData({ saving: true })
    try {
      const data = {
        action: 'save',
        address,
        isDefault: this.data.isDefault
      }
      if (this.data.addressId) data.addressId = this.data.addressId
      const res = await call('address', data)
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ saving: false })
        return
      }
      wx.showToast({ title: '已保存' })
      wx.navigateBack()
    } catch (e) {
      wx.showToast({ title: '保存失败', icon: 'none' })
      this.setData({ saving: false })
    }
  },

  remove() {
    if (!this.data.addressId || this.data.deleting) return
    wx.showModal({
      title: '删除地址',
      content: '确认删除这个收货地址？',
      success: async res => {
        if (!res.confirm) return
        this.setData({ deleting: true })
        try {
          const removeRes = await call('address', {
            action: 'remove',
            addressId: this.data.addressId
          })
          if (!removeRes || !removeRes.ok) {
            wx.showToast({ title: this.errorText(removeRes && removeRes.msg), icon: 'none' })
            this.setData({ deleting: false })
            return
          }
          wx.showToast({ title: '已删除' })
          wx.navigateBack()
        } catch (e) {
          wx.showToast({ title: '删除失败', icon: 'none' })
          this.setData({ deleting: false })
        }
      }
    })
  },

  normalizedForm() {
    const form = this.data.form
    const address = {
      name: String(form.name || '').trim(),
      phone: String(form.phone || '').trim(),
      province: String(form.province || '').trim(),
      city: String(form.city || '').trim(),
      district: String(form.district || '').trim(),
      detail: String(form.detail || '').trim()
    }
    if (!address.name || !address.phone || !address.province || !address.city || !address.detail) {
      return null
    }
    return address
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      BAD_PARAMS: '请补全地址信息',
      ADDRESS_LIMIT: '地址数量已达上限',
      ADDRESS_NOT_FOUND: '地址不存在',
      NO_PERMISSION: '无权操作'
    }
    return map[msg] || '操作失败'
  }
})
