const { call } = require('../../../utils/cloud.js')
const { formatPrice } = require('../../../utils/util.js')

function chooseImage(count) {
  return new Promise((resolve, reject) => {
    wx.chooseImage({
      count,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: resolve,
      fail: reject
    })
  })
}

function uploadFile(cloudPath, filePath) {
  return new Promise((resolve, reject) => {
    wx.cloud.uploadFile({
      cloudPath,
      filePath,
      success: resolve,
      fail: reject
    })
  })
}

Page({
  data: {
    loading: true,
    submitting: false,
    order: null,
    item: null,
    itemTitle: '',
    itemSpec: '',
    payText: '0.00',
    rating: 5,
    ratingItems: [1, 2, 3, 4, 5],
    content: '',
    images: []
  },

  onLoad(options) {
    this.orderId = options.orderId
    this.skuId = options.skuId
    this.loadOrder()
  },

  async loadOrder() {
    try {
      const res = await call('order', { action: 'detail', orderId: this.orderId })
      if (!res || !res.ok) {
        wx.showToast({ title: '订单不存在', icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const order = res.order || {}
      const item = (order.items || []).find(row => row.skuId === this.skuId) || (order.items || [])[0] || null
      if (!item || order.status !== 'done') {
        wx.showToast({ title: '当前订单不可评价', icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const snapshot = item.snapshot || {}
      this.setData({
        loading: false,
        order,
        item,
        itemTitle: snapshot.title || '订单商品',
        itemSpec: [snapshot.grade, snapshot.pack].filter(Boolean).join(' / '),
        payText: formatPrice((item.priceFen || 0) * (item.qty || 0))
      })
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  selectRating(e) {
    const rating = Number(e.currentTarget.dataset.rating)
    if (rating >= 1 && rating <= 5) this.setData({ rating })
  },

  inputContent(e) {
    this.setData({ content: e.detail.value })
  },

  async chooseProof() {
    const remain = 6 - this.data.images.length
    if (remain <= 0) {
      wx.showToast({ title: '最多上传 6 张', icon: 'none' })
      return
    }

    try {
      const res = await chooseImage(remain)
      this.setData({ images: this.data.images.concat(res.tempFilePaths || []) })
    } catch (e) {
      wx.showToast({ title: '未选择图片', icon: 'none' })
    }
  },

  removeImage(e) {
    const index = Number(e.currentTarget.dataset.index)
    const images = this.data.images.slice()
    images.splice(index, 1)
    this.setData({ images })
  },

  async submit() {
    const { submitting, order, item, rating, content, images } = this.data
    if (submitting) return
    if (!order || !item || order.status !== 'done') {
      wx.showToast({ title: '当前订单不可评价', icon: 'none' })
      return
    }
    if (!content.trim() && images.length === 0) {
      wx.showToast({ title: '请填写评价或上传图片', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    try {
      const uploadedImages = []
      for (let i = 0; i < images.length; i += 1) {
        const filePath = images[i]
        const ext = filePath.match(/\.[^.]+$/)
        const suffix = ext ? ext[0] : '.jpg'
        const cloudPath = `reviews/${this.orderId}/${Date.now()}-${i}${suffix}`
        const uploaded = await uploadFile(cloudPath, filePath)
        uploadedImages.push(uploaded.fileID)
      }

      const res = await call('review', {
        action: 'create',
        orderId: this.orderId,
        skuId: item.skuId,
        rating,
        content,
        images: uploadedImages
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ submitting: false })
        return
      }

      wx.showModal({
        title: '已提交',
        content: '感谢评价，晒单内容会展示在商品详情页。',
        showCancel: false,
        success: () => wx.navigateBack()
      })
    } catch (e) {
      wx.showToast({ title: '提交失败', icon: 'none' })
      this.setData({ submitting: false })
    }
  },

  errorText(msg) {
    const map = {
      ORDER_NOT_FOUND: '订单不存在',
      NO_PERMISSION: '无权操作',
      ORDER_NOT_DONE: '确认收货后才能评价',
      SKU_NOT_IN_ORDER: '商品不在订单中',
      REVIEW_EXISTS: '已评价过',
      BAD_RATING: '请选择评分',
      CONTENT_REQUIRED: '请填写评价或上传图片',
      TEXT_RISKY: '评价内容未通过审核',
      IMAGE_RISKY: '图片未通过审核',
      SECURITY_CHECK_FAILED: '内容审核失败'
    }
    return map[msg] || '提交失败'
  }
})
