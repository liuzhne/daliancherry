const { call } = require('../../../utils/cloud.js')
const { formatPrice, formatAddress } = require('../../../utils/util.js')
const { requestShippingSubscribe } = require('../../../utils/subscribe.js')

const SELECTED_ADDRESS_STORAGE = 'zzx_selected_address'
const SELECTED_COUPON_STORAGE = 'zzx_selected_coupon'

function chooseWxAddress() {
  return new Promise((resolve, reject) => {
    wx.chooseAddress({
      success: resolve,
      fail: reject
    })
  })
}

function requestPayment(payment) {
  return new Promise((resolve, reject) => {
    wx.requestPayment({
      ...payment,
      success: resolve,
      fail: reject
    })
  })
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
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

function priceOfSku(sku) {
  if (!sku) return 0
  return sku.effectivePriceFen != null ? sku.effectivePriceFen : (sku.priceFen || 0)
}

function isDepositBatch(batch) {
  const payType = String(batch && batch.payType || '').trim()
  return payType === '定金' || payType.toLowerCase() === 'deposit'
}

function depositFenForItem(item) {
  const amountFen = Number(item.lineAmountFen || 0)
  const qty = Number(item.qty || 1)
  const batch = item.batch || {}
  const perItemDepositFen = Number(batch.depositFen || 0)
  if (perItemDepositFen > 0) return Math.min(amountFen, perItemDepositFen * qty)
  const rate = Number(batch.depositRate || batch.depositPercent || 20)
  const safeRate = Number.isFinite(rate) && rate > 0 && rate < 100 ? rate : 20
  return Math.max(1, Math.min(amountFen, Math.round(amountFen * safeRate / 100)))
}

Page({
  data: {
    loading: true,
    submitting: false,
    source: 'direct',
    cartItemIds: [],
    spu: null,
    sku: null,
    batch: null,
    qty: 1,
    items: [],
    address: null,
    addressText: '',
    coupon: null,
    couponText: '选择优惠券',
    giftcards: [{ _id: '', title: '不使用礼品卡', balanceFen: 0, label: '不使用礼品卡' }],
    giftcardIndex: 0,
    giftcard: null,
    giftcardText: '不使用礼品卡',
    amountFen: 0,
    freightFen: 0,
    discountFen: 0,
    giftcardDeductFen: 0,
    giftMessage: '',
    amountText: '0.00',
    freightText: '0.00',
    freightRuleText: '选择地址后计算',
    freightLoading: false,
    discountText: '0.00',
    giftcardDeductText: '0.00',
    payText: '0.00',
    isDepositOrder: false,
    depositText: '0.00',
    finalDueText: '0.00',
    totalDueText: '0.00',
    depositRuleText: ''
  },

  onLoad(options) {
    if (options.cartItemIds) {
      this.cartItemIds = decodeURIComponent(options.cartItemIds).split(',').filter(Boolean)
      this.setData({ source: 'cart', cartItemIds: this.cartItemIds })
      this.loadCartItems()
    } else {
      this.spuId = options.spuId
      this.skuId = options.skuId
      this.qty = Math.max(1, Number(options.qty || 1))
      this.loadSku()
    }
    this.loadDefaultAddress()
    this.loadGiftcards()
  },

  onShow() {
    const selected = wx.getStorageSync(SELECTED_ADDRESS_STORAGE)
    if (selected && selected.name) {
      wx.removeStorageSync(SELECTED_ADDRESS_STORAGE)
      this.applyAddress(selected)
    }
    const selectedCoupon = wx.getStorageSync(SELECTED_COUPON_STORAGE)
    if (selectedCoupon && (selectedCoupon.userCouponId || selectedCoupon.clear)) {
      wx.removeStorageSync(SELECTED_COUPON_STORAGE)
      if (selectedCoupon.clear) {
        this.setData({
          coupon: null,
          couponText: '选择优惠券',
          discountFen: 0
        }, this.recalcAmount)
      } else {
        this.setData({
          coupon: selectedCoupon,
          couponText: `${selectedCoupon.title} · 减 ¥${selectedCoupon.discountText}`,
          discountFen: selectedCoupon.discountFen || 0
        }, this.recalcAmount)
      }
    }
  },

  async loadSku() {
    try {
      const res = await call('product', { action: 'detail', spuId: this.spuId })
      if (!res || !res.ok) {
        wx.showToast({ title: '商品不存在', icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const sku = (res.skus || []).find(item => item._id === this.skuId)
      if (!sku) {
        wx.showToast({ title: '规格不存在', icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const priceFen = priceOfSku(sku)
      const memberDiscountFen = Math.max(0, (sku.priceFen || 0) - priceFen)
      const amountFen = priceFen * this.qty
      const item = {
        skuId: sku._id,
        qty: this.qty,
        spu: res.spu,
        sku,
        batch: res.batch,
        title: res.spu.title,
        cover: res.spu.cover || '',
        variety: res.spu.variety || '',
        specText: `${sku.grade} / ${sku.pack}`,
        gradeMm: sku.gradeMm,
        lineAmountFen: amountFen,
        lineAmountText: formatPrice(amountFen),
        memberSavingText: memberDiscountFen > 0 ? `会员价省 ¥${formatPrice(memberDiscountFen * this.qty)}` : ''
      }
      this.setData({
        loading: false,
        spu: res.spu,
        sku,
        batch: res.batch,
        qty: this.qty,
        items: [item]
      }, this.recalcAmount)
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  async loadCartItems() {
    try {
      const res = await call('cart', { action: 'list' })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const idSet = {}
      ;(this.cartItemIds || []).forEach(id => { idSet[id] = true })
      const selected = (res.list || []).filter(item => idSet[item._id])
      const items = selected.map(item => {
        const sku = item.sku || {}
        const product = item.product || {}
        const priceFen = priceOfSku(sku)
        const memberDiscountFen = Math.max(0, (sku.priceFen || 0) - priceFen)
        const amountFen = priceFen * (item.qty || 0)
        return {
          cartItemId: item._id,
          skuId: item.skuId,
          qty: item.qty,
          spu: product,
          sku,
          batch: item.batch || null,
          title: product.title || '订单商品',
          cover: product.cover || '',
          variety: product.variety || '',
          specText: [sku.grade, sku.pack].filter(Boolean).join(' / '),
          gradeMm: sku.gradeMm || '',
          lineAmountFen: amountFen,
          lineAmountText: formatPrice(amountFen),
          memberSavingText: memberDiscountFen > 0 ? `会员价省 ¥${formatPrice(memberDiscountFen * (item.qty || 0))}` : '',
          available: item.available,
          availableStock: item.availableStock
        }
      }).filter(item => item.available && item.availableStock >= item.qty)

      if (items.length === 0) {
        wx.showToast({ title: '请选择可购买商品', icon: 'none' })
        this.setData({ loading: false })
        return
      }
      this.setData({ loading: false, items }, this.recalcAmount)
    } catch (e) {
      wx.showToast({ title: '购物车加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  recalcAmount() {
    const amountFen = this.data.items.reduce((sum, item) => sum + (item.lineAmountFen || 0), 0)
    const isDepositOrder = this.isDepositOrder(this.data.items)
    const discountFen = isDepositOrder ? 0 : Math.min(this.data.discountFen || 0, amountFen)
    const freightFen = this.data.address ? (this.data.freightFen || 0) : 0
    const giftcard = isDepositOrder ? null : this.data.giftcard || null
    const giftcardDeductFen = giftcard
      ? Math.min(Number(giftcard.balanceFen || 0), Math.max(0, amountFen + freightFen - discountFen))
      : 0
    const depositFen = isDepositOrder ? this.depositAmountFen(this.data.items) : 0
    const totalDueFen = Math.max(0, amountFen + freightFen - discountFen - giftcardDeductFen)
    const finalDueFen = isDepositOrder ? Math.max(0, totalDueFen - depositFen) : 0
    this.setData({
      amountFen,
      discountFen,
      giftcardDeductFen,
      amountText: formatPrice(amountFen),
      discountText: formatPrice(discountFen),
      giftcardDeductText: formatPrice(giftcardDeductFen),
      isDepositOrder,
      depositText: formatPrice(depositFen),
      finalDueText: formatPrice(finalDueFen),
      totalDueText: formatPrice(totalDueFen),
      depositRuleText: this.depositRuleText(this.data.items),
      coupon: isDepositOrder ? null : this.data.coupon,
      couponText: isDepositOrder ? '定金订单暂不使用优惠券' : this.data.couponText,
      giftcard: isDepositOrder ? null : this.data.giftcard,
      giftcardIndex: isDepositOrder ? 0 : this.data.giftcardIndex,
      giftcardText: isDepositOrder ? '定金订单暂不使用礼品卡' : this.data.giftcardText,
      payText: formatPrice(isDepositOrder ? depositFen : totalDueFen)
    }, this.quoteFreight)
  },

  isDepositOrder(items) {
    const depositItems = (items || []).filter(item => isDepositBatch(item.batch))
    return depositItems.length > 0 &&
      depositItems.length === (items || []).length &&
      Array.from(new Set(depositItems.map(item => item.sku && item.sku.batchId || ''))).filter(Boolean).length === 1
  },

  depositAmountFen(items) {
    return (items || []).reduce((sum, item) => {
      return sum + (isDepositBatch(item.batch) ? depositFenForItem(item) : 0)
    }, 0)
  },

  depositRuleText(items) {
    const item = (items || []).find(row => isDepositBatch(row.batch))
    if (!item || !item.batch) return ''
    if (Number(item.batch.depositFen || 0) > 0) return `定金 ¥${formatPrice(item.batch.depositFen)} / 件`
    const rate = Number(item.batch.depositRate || item.batch.depositPercent || 20)
    return `定金 ${rate}% · 尾款发货前支付`
  },

  async quoteFreight() {
    const { items, address, amountFen, discountFen, giftcard, isDepositOrder } = this.data
    if (!address || items.length === 0) {
      const depositFen = isDepositOrder ? this.depositAmountFen(items) : 0
      const giftcardDeductFen = giftcard && !isDepositOrder
        ? Math.min(Number(giftcard.balanceFen || 0), Math.max(0, amountFen - discountFen))
        : 0
      const totalDueFen = Math.max(0, amountFen - discountFen - giftcardDeductFen)
      this.setData({
        freightFen: 0,
        freightText: '0.00',
        freightRuleText: '选择地址后计算',
        freightLoading: false,
        giftcardDeductFen,
        giftcardDeductText: formatPrice(giftcardDeductFen),
        finalDueText: formatPrice(isDepositOrder ? Math.max(0, totalDueFen - depositFen) : 0),
        totalDueText: formatPrice(totalDueFen),
        payText: formatPrice(isDepositOrder ? depositFen : totalDueFen)
      })
      return
    }

    const quoteSeq = Date.now()
    this.quoteSeq = quoteSeq
    this.setData({ freightLoading: true })
    try {
      const res = await call('shipping', {
        action: 'quote',
        amountFen,
        address,
        items: items.map(item => ({
          skuId: item.skuId,
          qty: item.qty
        }))
      })
      if (this.quoteSeq !== quoteSeq) return
      if (!res || !res.ok) {
        this.setData({
          freightLoading: false,
          freightRuleText: this.errorText(res && res.msg) || '运费试算失败'
        })
        return
      }
      const freightFen = res.freightFen || 0
      const depositFen = isDepositOrder ? this.depositAmountFen(items) : 0
      const giftcardDeductFen = giftcard && !isDepositOrder
        ? Math.min(Number(giftcard.balanceFen || 0), Math.max(0, amountFen + freightFen - discountFen))
        : 0
      const totalDueFen = Math.max(0, amountFen + freightFen - discountFen - giftcardDeductFen)
      const ruleText = res.freeShipping
        ? `${res.ruleName || '冷链运费'} · 已包邮`
        : (res.ruleText || `${res.ruleName || '冷链运费'} · 按地区重量计费`)
      this.setData({
        freightFen,
        freightText: formatPrice(freightFen),
        freightRuleText: ruleText,
        freightLoading: false,
        giftcardDeductFen,
        giftcardDeductText: formatPrice(giftcardDeductFen),
        finalDueText: formatPrice(isDepositOrder ? Math.max(0, totalDueFen - depositFen) : 0),
        totalDueText: formatPrice(totalDueFen),
        payText: formatPrice(isDepositOrder ? depositFen : totalDueFen)
      })
    } catch (e) {
      if (this.quoteSeq !== quoteSeq) return
      this.setData({
        freightLoading: false,
        freightRuleText: '运费试算失败，请稍后重试'
      })
    }
  },

  chooseCoupon() {
    if (this.data.isDepositOrder) {
      wx.showToast({ title: '定金订单暂不使用优惠券', icon: 'none' })
      return
    }
    if (this.data.items.length === 0 || this.data.amountFen <= 0) {
      wx.showToast({ title: '请先选择商品', icon: 'none' })
      return
    }
    wx.navigateTo({
      url: `/pages/coupon/list/list?select=1&amountFen=${this.data.amountFen}`
    })
  },

  async loadGiftcards() {
    try {
      const res = await call('giftcard', { action: 'my' })
      if (!res || !res.ok) return
      const balanceCards = (res.list || []).filter(item => {
        return item.type === 'balance' && item.status === 'active' && Number(item.balanceFen || 0) > 0
      }).map(item => ({
        ...item,
        label: `${item.title || '礼品卡'} · 余额 ¥${formatPrice(item.balanceFen)}`
      }))
      this.setData({
        giftcards: [{ _id: '', title: '不使用礼品卡', balanceFen: 0, label: '不使用礼品卡' }].concat(balanceCards)
      })
    } catch (e) {
      // 礼品卡加载失败不阻塞普通下单。
    }
  },

  pickGiftcard(e) {
    if (this.data.isDepositOrder) {
      wx.showToast({ title: '定金订单暂不使用礼品卡', icon: 'none' })
      return
    }
    const giftcardIndex = Number(e.detail.value) || 0
    const option = this.data.giftcards[giftcardIndex] || this.data.giftcards[0]
    this.setData({
      giftcardIndex,
      giftcard: option && option._id ? option : null,
      giftcardText: option && option.label ? option.label : '不使用礼品卡'
    }, this.recalcAmount)
  },

  chooseAddress() {
    wx.showActionSheet({
      itemList: ['从地址簿选择', '微信地址导入'],
      success: res => {
        if (res.tapIndex === 0) {
          wx.navigateTo({ url: '/pages/address/list/list?select=1' })
          return
        }
        if (res.tapIndex === 1) {
          this.importWxAddress()
        }
      }
    })
  },

  async loadDefaultAddress() {
    try {
      const res = await call('address', { action: 'list' })
      if (!res || !res.ok) return
      const address = (res.list || [])[0]
      if (address && !this.data.address) {
        this.applyAddress(address)
      }
    } catch (e) {
      // 默认地址加载失败不阻塞下单页，用户仍可手动选择。
    }
  },

  async importWxAddress() {
    try {
      const res = await chooseWxAddress()
      const address = normalizeWxAddress(res)
      this.applyAddress(address)
      call('address', {
        action: 'save',
        address
      }).catch(() => null)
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
    }, this.recalcAmount)
  },

  inputMessage(e) {
    this.setData({ giftMessage: e.detail.value })
  },

  async submit() {
    const { items, address, giftMessage, submitting, source, cartItemIds, coupon, giftcard } = this.data
    if (submitting) return
    if (items.length === 0) {
      wx.showToast({ title: '请选择商品', icon: 'none' })
      return
    }
    if (!address) {
      wx.showToast({ title: '请选择收货地址', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    try {
      await requestShippingSubscribe().catch(() => null)
      const payload = {
        items: items.map(item => ({
          skuId: item.skuId,
          qty: item.qty
        })),
        address,
        giftMessage
      }
      if (source === 'cart') payload.cartItemIds = cartItemIds
      if (coupon && coupon.userCouponId) payload.userCouponId = coupon.userCouponId
      if (giftcard && giftcard._id) payload.giftcardId = giftcard._id
      const orderRes = await call('createOrder', payload)

      if (!orderRes || !orderRes.ok) {
        wx.showToast({ title: this.errorText(orderRes && orderRes.msg), icon: 'none' })
        this.setData({ submitting: false })
        return
      }

      if ((orderRes.payAmountFen || 0) <= 0 || orderRes.status === 'paid') {
        wx.redirectTo({ url: `/pages/order/detail/detail?orderId=${orderRes.orderId}` })
        return
      }

      await this.requestPay(orderRes.orderId)
    } catch (e) {
      wx.showToast({ title: '提交失败', icon: 'none' })
      this.setData({ submitting: false })
    }
  },

  async requestPay(orderId) {
    const payRes = await call('pay', { action: 'request', orderId })
    if (payRes && payRes.ok && payRes.payment) {
      try {
        await requestPayment(payRes.payment)
        await this.waitOrderPaid(orderId)
        wx.redirectTo({ url: `/pages/order/detail/detail?orderId=${orderId}` })
      } catch (e) {
        wx.showToast({ title: '支付未完成', icon: 'none' })
        wx.redirectTo({ url: `/pages/order/detail/detail?orderId=${orderId}` })
      }
      return
    }

    const msg = payRes && payRes.msg === 'PAY_NOT_CONFIGURED'
      ? '订单已创建。当前未配置微信支付，请到订单详情继续处理或取消订单回补库存。'
      : '订单已创建，但暂未发起支付。'
    wx.showModal({
      title: '支付未完成',
      content: msg,
      showCancel: false,
      success: () => {
        wx.redirectTo({ url: `/pages/order/detail/detail?orderId=${orderId}` })
      }
    })
  },

  async waitOrderPaid(orderId) {
    for (let i = 0; i < 8; i += 1) {
      const res = await call('order', { action: 'detail', orderId }).catch(() => null)
      if (res && res.ok && res.order) {
        const status = res.order.status
        if (status === 'paid' || status === 'deposit_paid' || status === 'done') return status
      }
      await sleep(700)
    }
    return ''
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      BAD_PARAMS: '下单参数错误',
      NO_ADDRESS: '请选择收货地址',
      SKU_NOT_FOUND: '规格不存在',
      PRODUCT_NOT_FOUND: '商品不存在',
      OFF_SALE: '商品已下架',
      OVER_LIMIT: '超过限购数量',
      STOCK_NOT_ENOUGH: '库存不足',
      BATCH_CLOSED: '预售档期已关闭',
      COUPON_NOT_FOUND: '优惠券不存在',
      COUPON_NOT_AVAILABLE: '优惠券不可用',
      COUPON_THRESHOLD_NOT_MET: '未达到优惠券门槛',
      GIFTCARD_NOT_FOUND: '礼品卡不存在',
      GIFTCARD_NOT_AVAILABLE: '礼品卡不可用',
      GIFTCARD_TYPE_UNSUPPORTED: '礼品卡类型不可抵扣',
      GIFTCARD_EMPTY: '礼品卡余额不足',
      GIFTCARD_NOT_NEEDED: '当前无需礼品卡抵扣',
      DEPOSIT_MIXED_UNSUPPORTED: '定金预售暂不支持混合下单',
      DEPOSIT_DISCOUNT_UNSUPPORTED: '定金订单暂不使用优惠券或礼品卡'
    }
    return map[msg] || '下单失败'
  }
})
