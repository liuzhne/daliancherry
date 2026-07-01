const { call } = require('../../utils/cloud.js')
const { formatPrice, formatDate } = require('../../utils/util.js')

function priceOfSku(sku) {
  if (!sku) return 0
  return sku.effectivePriceFen != null ? sku.effectivePriceFen : (sku.priceFen || 0)
}

Page({
  data: {
    spu: null,
    skus: [],
    batch: null,
    grades: [],
    packs: [],
    selGrade: '',
    selPack: '',
    curSku: null,
    qty: 1,
    priceText: '--',
    marketText: '',
    memberSavingText: '',
    loading: true,
    addingCart: false,
    reviews: [],
    reviewSummaryText: '暂无评价'
  },

  onLoad(options) {
    this.spuId = options.spuId
    this.loadDetail()
  },

  async loadDetail() {
    try {
      const res = await call('product', { action: 'detail', spuId: this.spuId })
      if (!res || !res.ok) {
        wx.showToast({ title: '商品不存在', icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const skus = res.skus || []
      const grades = [...new Set(skus.map(s => s.grade))]
      const packs = [...new Set(skus.map(s => s.pack))]
      this.setData({
        spu: res.spu,
        skus,
        batch: res.batch,
        grades,
        packs,
        selGrade: grades[0] || '',
        selPack: packs[0] || '',
        loading: false
      }, this.refreshSku)
      this.loadReviews()
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  async loadReviews() {
    try {
      const res = await call('review', { action: 'productList', spuId: this.spuId })
      if (!res || !res.ok) return
      const summary = res.summary || {}
      this.setData({
        reviews: (res.list || []).slice(0, 5).map(item => ({
          ...item,
          createdText: formatDate(item.createdAt),
          imageCount: (item.images || []).length
        })),
        reviewSummaryText: summary.total > 0
          ? `${summary.avgRating} 分 · ${summary.total} 条评价`
          : '暂无评价'
      })
    } catch (e) {
      // 评价加载失败不影响商品购买。
    }
  },

  selectGrade(e) {
    this.setData({ selGrade: e.currentTarget.dataset.v }, this.refreshSku)
  },

  selectPack(e) {
    this.setData({ selPack: e.currentTarget.dataset.v }, this.refreshSku)
  },

  // 根据所选「分级 × 包装」联动出当前 SKU、价格、库存
  refreshSku() {
    const { skus, selGrade, selPack } = this.data
    const curSku = skus.find(s => s.grade === selGrade && s.pack === selPack) || null
    const memberDiscountFen = curSku ? (curSku.memberDiscountFen || 0) : 0
    this.setData({
      curSku,
      qty: 1,
      priceText: curSku ? formatPrice(priceOfSku(curSku)) : '--',
      marketText: curSku ? formatPrice(memberDiscountFen > 0 ? curSku.priceFen : curSku.marketPriceFen) : '',
      memberSavingText: memberDiscountFen > 0 ? `会员价已省 ¥${formatPrice(memberDiscountFen)}` : ''
    })
  },

  changeQty(e) {
    const d = Number(e.currentTarget.dataset.d)
    let qty = this.data.qty + d
    if (qty < 1) qty = 1
    const { curSku, batch } = this.data
    if (curSku && curSku.limitPerUser && qty > curSku.limitPerUser) {
      wx.showToast({ title: `每人限购 ${curSku.limitPerUser} 件`, icon: 'none' })
      qty = curSku.limitPerUser
    }
    const availableStock = this.getAvailableStock(curSku, batch)
    if (availableStock >= 0 && qty > availableStock) {
      wx.showToast({ title: curSku.batchId ? '预售名额不足' : '库存不足', icon: 'none' })
      qty = Math.max(1, availableStock)
    }
    this.setData({ qty })
  },

  buy() {
    const { curSku, qty } = this.data
    if (!this.canUseSku(curSku, qty)) return
    wx.navigateTo({
      url: `/pages/order/confirm/confirm?spuId=${this.spuId}&skuId=${curSku._id}&qty=${qty}`
    })
  },

  async addCart() {
    const { curSku, qty, addingCart } = this.data
    if (addingCart || !this.canUseSku(curSku, qty)) return
    this.setData({ addingCart: true })
    try {
      const res = await call('cart', {
        action: 'add',
        skuId: curSku._id,
        qty
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.cartErrorText(res && res.msg), icon: 'none' })
        this.setData({ addingCart: false })
        return
      }
      wx.showToast({ title: '已加入购物车' })
    } catch (e) {
      wx.showToast({ title: '加入失败', icon: 'none' })
    } finally {
      this.setData({ addingCart: false })
    }
  },

  canUseSku(curSku, qty) {
    const batch = this.data.batch
    if (!curSku) {
      wx.showToast({ title: '请选择规格', icon: 'none' })
      return false
    }
    if (curSku.batchId) {
      if (!batch || batch.status !== 'active') {
        wx.showToast({ title: '预售档期已关闭', icon: 'none' })
        return false
      }
      if ((batch.quotaStock || 0) < qty) {
        wx.showToast({ title: '预售名额不足', icon: 'none' })
        return false
      }
      return true
    }
    if (!curSku.batchId && curSku.stock < qty) {
      wx.showToast({ title: '库存不足', icon: 'none' })
      return false
    }
    return true
  },

  getAvailableStock(curSku, batch) {
    if (!curSku) return -1
    if (curSku.batchId) {
      if (!batch || batch.status !== 'active') return 0
      return batch.quotaStock || 0
    }
    return curSku.stock || 0
  },

  previewReviewImages(e) {
    const index = Number(e.currentTarget.dataset.index)
    const review = this.data.reviews[index]
    if (!review || !review.images || review.images.length === 0) return
    wx.previewImage({ urls: review.images })
  },

  cartErrorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      BAD_PARAMS: '规格或数量错误',
      SKU_NOT_FOUND: '规格不存在',
      OFF_SALE: '商品已下架',
      STOCK_NOT_ENOUGH: '库存不足',
      OVER_LIMIT: '超过限购数量'
    }
    return map[msg] || '加入失败'
  }
})
