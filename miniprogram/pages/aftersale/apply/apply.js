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
    itemTitle: '',
    itemSpec: '',
    payText: '0.00',
    images: [],
    reason: ''
  },

  onLoad(options) {
    this.orderId = options.orderId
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

      const first = (res.order.items || [])[0] || {}
      this.setData({
        loading: false,
        order: res.order,
        itemTitle: first.snapshot && first.snapshot.title,
        itemSpec: first.snapshot ? `${first.snapshot.grade} / ${first.snapshot.pack}` : '',
        payText: formatPrice(res.order.payAmountFen)
      })
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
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

  inputReason(e) {
    this.setData({ reason: e.detail.value })
  },

  async submit() {
    const { submitting, images, reason, order } = this.data
    if (submitting) return
    if (!order || (order.status !== 'shipped' && order.status !== 'done')) {
      wx.showToast({ title: '当前订单不可申请', icon: 'none' })
      return
    }
    if (images.length === 0) {
      wx.showToast({ title: '请上传坏果图片', icon: 'none' })
      return
    }
    if (!reason.trim()) {
      wx.showToast({ title: '请填写情况说明', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    try {
      const proofImages = []
      for (let i = 0; i < images.length; i += 1) {
        const filePath = images[i]
        const ext = filePath.match(/\.[^.]+$/)
        const suffix = ext ? ext[0] : '.jpg'
        const cloudPath = `aftersales/${this.orderId}/${Date.now()}-${i}${suffix}`
        const uploaded = await uploadFile(cloudPath, filePath)
        proofImages.push(uploaded.fileID)
      }

      const res = await call('aftersale', {
        action: 'create',
        orderId: this.orderId,
        type: 'bad_fruit',
        reason,
        proofImages
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ submitting: false })
        return
      }

      wx.showModal({
        title: '已提交',
        content: '坏果包赔申请已提交，客服处理后会更新结果。',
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
      ORDER_NOT_ELIGIBLE: '当前订单不可申请',
      PROOF_REQUIRED: '请上传坏果图片',
      REASON_REQUIRED: '请填写情况说明',
      PENDING_EXISTS: '已有待处理申请',
      IMAGE_RISKY: '图片未通过审核',
      IMAGE_SECURITY_CHECK_FAILED: '图片审核失败'
    }
    return map[msg] || '提交失败'
  }
})
