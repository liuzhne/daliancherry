const { call } = require('../../utils/cloud.js')
const { formatPrice } = require('../../utils/util.js')

function specText(sku) {
  if (!sku) return ''
  return [sku.grade, sku.pack].filter(Boolean).join(' / ')
}

function priceOfSku(sku) {
  if (!sku) return 0
  return sku.effectivePriceFen != null ? sku.effectivePriceFen : (sku.priceFen || 0)
}

Page({
  data: {
    loading: true,
    checkingOut: false,
    list: [],
    selectedAll: false,
    selectedCount: 0,
    selectedAmountText: '0.00'
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('cart', { action: 'list' })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const list = (res.list || []).map(item => this.formatItem(item))
      this.setData({ list, loading: false }, this.recalc)
    } catch (e) {
      wx.showToast({ title: '购物车加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  formatItem(item) {
    const sku = item.sku || {}
    const product = item.product || {}
    const available = !!item.available
    const stockEnough = (item.availableStock || 0) >= (item.qty || 0)
    const selected = available && stockEnough
    const priceFen = priceOfSku(sku)
    const memberDiscountFen = Math.max(0, (sku.priceFen || 0) - priceFen)
    return {
      ...item,
      selected,
      disabled: !available || !stockEnough,
      title: product.title || '商品已失效',
      cover: product.cover || '',
      variety: product.variety || '',
      specText: specText(sku),
      priceText: formatPrice(priceFen),
      memberSavingText: memberDiscountFen > 0 ? `会员价省 ¥${formatPrice(memberDiscountFen * (item.qty || 0))}` : '',
      lineAmountFen: priceFen * (item.qty || 0),
      warningText: available ? (stockEnough ? '' : `库存仅剩 ${item.availableStock}`) : '商品不可购买'
    }
  },

  toggleItem(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.list[index]
    if (!item || item.disabled) return
    this.setData({ [`list[${index}].selected`]: !item.selected }, this.recalc)
  },

  toggleAll() {
    const next = !this.data.selectedAll
    const list = this.data.list.map(item => ({
      ...item,
      selected: item.disabled ? false : next
    }))
    this.setData({ list }, this.recalc)
  },

  async changeQty(e) {
    const index = Number(e.currentTarget.dataset.index)
    const delta = Number(e.currentTarget.dataset.delta)
    const item = this.data.list[index]
    if (!item) return
    const nextQty = Math.max(1, (item.qty || 1) + delta)
    if (item.sku && item.sku.limitPerUser && nextQty > item.sku.limitPerUser) {
      wx.showToast({ title: `每人限购 ${item.sku.limitPerUser} 件`, icon: 'none' })
      return
    }
    try {
      const res = await call('cart', {
        action: 'update',
        cartItemId: item._id,
        qty: nextQty
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        return
      }
      const priceFen = priceOfSku(item.sku)
      const memberDiscountFen = Math.max(0, ((item.sku && item.sku.priceFen) || 0) - priceFen)
      this.setData({
        [`list[${index}].qty`]: nextQty,
        [`list[${index}].lineAmountFen`]: priceFen * nextQty,
        [`list[${index}].memberSavingText`]: memberDiscountFen > 0 ? `会员价省 ¥${formatPrice(memberDiscountFen * nextQty)}` : '',
        [`list[${index}].disabled`]: !item.available || (item.availableStock || 0) < nextQty,
        [`list[${index}].selected`]: item.available && (item.availableStock || 0) >= nextQty && item.selected,
        [`list[${index}].warningText`]: item.available && (item.availableStock || 0) < nextQty ? `库存仅剩 ${item.availableStock}` : item.warningText
      }, this.recalc)
    } catch (err) {
      wx.showToast({ title: '数量更新失败', icon: 'none' })
    }
  },

  removeItem(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.list[index]
    if (!item) return
    wx.showModal({
      title: '移出购物车',
      content: '确认移出这个商品？',
      success: async res => {
        if (!res.confirm) return
        try {
          const removeRes = await call('cart', {
            action: 'remove',
            cartItemId: item._id
          })
          if (!removeRes || !removeRes.ok) {
            wx.showToast({ title: this.errorText(removeRes && removeRes.msg), icon: 'none' })
            return
          }
          const list = this.data.list.slice()
          list.splice(index, 1)
          this.setData({ list }, this.recalc)
        } catch (err) {
          wx.showToast({ title: '移出失败', icon: 'none' })
        }
      }
    })
  },

  checkout() {
    if (this.data.checkingOut) return
    const selected = this.data.list.filter(item => item.selected && !item.disabled)
    if (selected.length === 0) {
      wx.showToast({ title: '请选择商品', icon: 'none' })
      return
    }
    const ids = selected.map(item => item._id).join(',')
    wx.navigateTo({ url: `/pages/order/confirm/confirm?cartItemIds=${encodeURIComponent(ids)}` })
  },

  recalc() {
    const selected = this.data.list.filter(item => item.selected && !item.disabled)
    const selectedAmountFen = selected.reduce((sum, item) => sum + (item.lineAmountFen || 0), 0)
    const purchasable = this.data.list.filter(item => !item.disabled)
    this.setData({
      selectedCount: selected.length,
      selectedAmountText: formatPrice(selectedAmountFen),
      selectedAll: purchasable.length > 0 && selected.length === purchasable.length
    })
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      BAD_PARAMS: '参数错误',
      CART_ITEM_NOT_FOUND: '购物车商品不存在',
      SKU_NOT_FOUND: '规格不存在',
      OFF_SALE: '商品已下架',
      STOCK_NOT_ENOUGH: '库存不足',
      OVER_LIMIT: '超过限购数量',
      NO_PERMISSION: '无权操作'
    }
    return map[msg] || '操作失败'
  }
})
