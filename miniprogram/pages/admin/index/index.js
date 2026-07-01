const { call } = require('../../../utils/cloud.js')
const { formatPrice, formatOrderStatus, formatOrderType, formatAftersaleStatus, formatAddress, formatDate } = require('../../../utils/util.js')

const ADMIN_KEY_STORAGE = 'zzx_admin_key'

const ORDER_STATUS_OPTIONS = [
  { value: 'deposit_paid', label: '待尾款' },
  { value: 'paid', label: '待发货' },
  { value: 'shipped', label: '已发货' }
]

const AFTERSALE_FILTER_OPTIONS = [
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'reshipping', label: '补发中' },
  { value: 'paid', label: '已赔付' },
  { value: 'rejected', label: '已驳回' }
]

const AFTERSALE_STATUS_OPTIONS = [
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'reshipping', label: '补发中' },
  { value: 'paid', label: '已赔付' },
  { value: 'rejected', label: '已驳回' }
]

const REVIEW_STATUS_OPTIONS = [
  { value: '', label: '全部评价' },
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已展示' },
  { value: 'rejected', label: '未展示' }
]

const REVIEW_AUDIT_OPTIONS = [
  { value: 'approved', label: '展示' },
  { value: 'rejected', label: '驳回' },
  { value: 'pending', label: '待审核' }
]

const BATCH_STATUS_OPTIONS = [
  { value: 'active', label: '开启' },
  { value: 'closed', label: '关闭' }
]

const GIFTCARD_TYPE_OPTIONS = [
  { value: 'sku_right', label: '提货权卡' },
  { value: 'balance', label: '面额储值卡' }
]

const COUPON_TEMPLATE_STATUS_OPTIONS = [
  { value: 'active', label: '可领取' },
  { value: 'closed', label: '已关闭' }
]

const ORDER_STATUS_LABELS = {
  pending: '待付款',
  deposit_paid: '待尾款',
  paid: '待发货',
  shipped: '待收货',
  done: '已完成',
  aftersale: '售后中',
  refunded: '已退款',
  canceled: '已取消'
}

const REVIEW_STATUS_LABELS = {
  pending: '待审核',
  approved: '已展示',
  rejected: '未展示'
}

const GIFTCARD_STATUS_LABELS = {
  pending_payment: '待付款',
  active: '可核销',
  redeemed: '已核销',
  disabled: '已停用',
  expired: '已过期',
  refunded: '已退卡',
  refund_pending: '退款中'
}

const GIFTCARD_LOG_TYPE_LABELS = {
  issue: '发卡',
  purchase_issue: '购买发卡',
  bind: '用户绑定',
  share_create: '生成赠送卡片',
  share_claim: '领取赠送卡片',
  redeem: '提货核销',
  order_deduct: '订单抵扣',
  order_cancel_return: '取消返还',
  order_timeout_return: '超时返还',
  refund: '退卡退款',
  refund_pending: '退款处理中'
}

const COUPON_STATUS_LABELS = {
  unused: '未使用',
  used: '已使用',
  expired: '已过期'
}

const REFUND_STATUS_LABELS = {
  succeeded: '已完成',
  pending: '处理中',
  failed: '失败'
}

const ADMIN_LOG_ACTION_LABELS = {
  'order.ship': '订单发货',
  'order.batchShip': '批量发货',
  'logistics.trace.append': '追加物流',
  'aftersale.update': '售后处理',
  'review.audit': '评价审核',
  'giftcard.issue': '发放礼品卡',
  'giftcard.refund': '礼品卡退卡',
  'coupon.save': '保存优惠券',
  'content.banner.save': '保存 Banner',
  'content.article.save': '保存文章',
  'settings.support.save': '保存客服设置',
  'product.update': '商品维护',
  'sku.update': 'SKU 维护',
  'batch.update': '档期维护',
  'order.expirePending': '超时取消'
}

const ADMIN_LOG_TARGET_LABELS = {
  order: '订单',
  aftersale: '售后',
  review: '评价',
  giftcard: '礼品卡',
  coupon: '优惠券',
  banner: 'Banner',
  article: '文章',
  settings: '系统设置',
  product: '商品',
  sku: 'SKU',
  presale_batch: '预售档期',
  system: '系统'
}

const ADMIN_LOG_DETAIL_LABELS = {
  status: '状态',
  auditStatus: '审核',
  company: '快递',
  waybillNo: '运单',
  time: '时间',
  location: '地点',
  content: '内容',
  title: '标题',
  sort: '排序',
  skuId: 'SKU',
  qty: '数量',
  expiresAt: '有效期',
  cardNo: '卡号',
  cardType: '卡类型',
  amountFen: '面额',
  thresholdFen: '门槛',
  totalStock: '库存',
  validFrom: '开始',
  validTo: '结束',
  onSale: '上架',
  priceFen: '售价',
  marketPriceFen: '划线价',
  memberPriceFen: '会员价',
  stock: '库存',
  limitPerUser: '限购',
  quotaStock: '名额',
  refundNo: '赔付单',
  refundAmountFen: '赔付金额',
  method: '方式',
  reason: '原因',
  subscribeOk: '发货通知',
  subscribeSkipped: '跳过通知',
  hasResult: '处理说明',
  hasAuditNote: '审核备注',
  olderThanMinutes: '超时分钟',
  checkedCount: '扫描',
  expiredCount: '取消',
  failedCount: '失败',
  submittedCount: '提交',
  shippedCount: '发货',
  serviceHours: '服务时间',
  hasPhone: '客服电话',
  hasWechat: '客服微信',
  hasPromise: '售后说明'
}

const MEMBER_LEVEL_LABELS = {
  normal: '普通',
  silver: '银卡',
  gold: '金卡',
  black: '黑卡'
}

function joinSpec(snapshot) {
  if (!snapshot) return ''
  return [snapshot.grade, snapshot.pack].filter(Boolean).join(' / ')
}

function contactText(address) {
  if (!address) return '未记录收货人'
  return [address.name, address.phone].filter(Boolean).join(' ')
}

function defaultTraceTime() {
  const date = new Date()
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fenToYuan(fen) {
  if (fen == null) return ''
  return formatPrice(fen)
}

function yuanToFen(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100)
}

function statusRows(statusMap, labels) {
  const map = statusMap || {}
  return Object.keys(labels).map(key => ({
    key,
    label: labels[key],
    count: map[key] || 0
  })).filter(item => item.count > 0)
}

function allStatusRows(statusMap, labels) {
  const rows = statusRows(statusMap, labels)
  if (rows.length > 0) return rows
  return [{ key: 'none', label: '暂无数据', count: 0 }]
}

function memberLevelRows(levels) {
  return Object.keys(MEMBER_LEVEL_LABELS).map(key => ({
    key,
    label: MEMBER_LEVEL_LABELS[key],
    count: levels && levels[key] || 0
  })).filter(item => item.count > 0)
}

function logDetailValue(key, value) {
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (key.endsWith('Fen')) return `¥${formatPrice(value)}`
  return String(value)
}

function logDetailText(detail) {
  const data = detail || {}
  const parts = Object.keys(data).filter(key => data[key] !== undefined && data[key] !== '').map(key => {
    const label = ADMIN_LOG_DETAIL_LABELS[key] || key
    return `${label} ${logDetailValue(key, data[key])}`
  })
  return parts.join(' · ')
}

function giftcardLogDetailText(log) {
  const parts = []
  if (log.cardType) parts.push(log.cardType === 'balance' ? '储值卡' : '提货权卡')
  if (Number(log.amountFen || 0) > 0) parts.push(`金额 ¥${formatPrice(log.amountFen)}`)
  if (log.cardType === 'balance') parts.push(`余额 ¥${formatPrice(log.balanceAfterFen || 0)}`)
  if (Number(log.qty || 0) > 0) parts.push(`数量 ${log.qty}`)
  if (log.userId) parts.push(`用户 ${String(log.userId).slice(-8)}`)
  if (log.orderId) parts.push(`订单 ${String(log.orderId).slice(-8)}`)
  if (log.remark) parts.push(log.remark)
  return parts.join(' · ')
}

function parseBulkShipText(text, defaultCompany) {
  const companyFallback = String(defaultCompany || '').trim()
  const rows = []
  const failed = []
  String(text || '').split(/\r?\n/).forEach((rawLine, rawIndex) => {
    const line = rawLine.trim()
    const lineNo = rawIndex + 1
    if (!line) return
    if (/^(订单|order|orderId|订单号)/i.test(line)) return
    const parts = line.split(/[\t,，\s]+/).map(item => item.trim()).filter(Boolean)
    let orderId = ''
    let company = companyFallback
    let waybillNo = ''
    if (parts.length >= 3) {
      orderId = parts[0]
      company = parts[1]
      waybillNo = parts[2]
    } else if (parts.length === 2 && companyFallback) {
      orderId = parts[0]
      waybillNo = parts[1]
    }
    if (!orderId || !company || !waybillNo) {
      failed.push({ lineNo, line, msg: '格式错误' })
      return
    }
    rows.push({ orderId, company, waybillNo })
  })
  return { rows, failed }
}

Page({
  data: {
    adminKey: '',
    authed: false,
    activeTab: 'dashboard',
    tabs: [
      { key: 'dashboard', name: '数据看板' },
      { key: 'orders', name: '订单发货' },
      { key: 'aftersales', name: '售后处理' },
      { key: 'reviews', name: '评价审核' },
      { key: 'giftcards', name: '礼品卡' },
      { key: 'coupons', name: '优惠券' },
      { key: 'content', name: '内容装修' },
      { key: 'products', name: '商品维护' },
      { key: 'logs', name: '操作日志' }
    ],
    dashboardLoading: false,
    dashboard: null,
    maintenanceRunning: false,
    maintenanceResult: null,
    orderStatusOptions: ORDER_STATUS_OPTIONS,
    orderStatusIndex: 0,
    orderBatchOptions: [{ value: '', label: '全部档期' }],
    orderBatchIndex: 0,
    ordersLoading: false,
    orders: [],
    testOrderCreating: false,
    testOrderResult: null,
    bulkShipCompany: '',
    bulkShipText: '',
    bulkShipping: false,
    bulkShipResult: null,
    aftersaleFilterOptions: AFTERSALE_FILTER_OPTIONS,
    aftersaleStatusOptions: AFTERSALE_STATUS_OPTIONS,
    aftersaleStatusIndex: 0,
    aftersalesLoading: false,
    aftersales: [],
    reviewStatusOptions: REVIEW_STATUS_OPTIONS,
    reviewAuditOptions: REVIEW_AUDIT_OPTIONS,
    reviewStatusIndex: 0,
    reviewsLoading: false,
    reviews: [],
    giftcardSkuOptions: [],
    giftcardSkuIndex: 0,
    giftcardTypeOptions: GIFTCARD_TYPE_OPTIONS,
    giftcardTypeIndex: 0,
    giftcardAmount: '300',
    giftcardQty: '1',
    giftcardTitle: '',
    giftcardExpiresAt: '',
    giftcardNote: '',
    giftcardIssuing: false,
    issuedGiftcard: null,
    giftcardCardsLoading: false,
    giftcardCards: [],
    giftcardReconcileLoading: false,
    giftcardReconcile: null,
    giftcardLogsLoading: false,
    giftcardLogs: [],
    couponTemplateStatusOptions: COUPON_TEMPLATE_STATUS_OPTIONS,
    couponsLoading: false,
    coupons: [],
    contentLoading: false,
    banners: [],
    articles: [],
    supportSettings: {
      serviceHours: '',
      phone: '',
      wechat: '',
      promise: ''
    },
    supportSettingsSaving: false,
    batchStatusOptions: BATCH_STATUS_OPTIONS,
    productsLoading: false,
    products: [],
    adminLogsLoading: false,
    adminLogs: []
  },

  onLoad() {
    const adminKey = wx.getStorageSync(ADMIN_KEY_STORAGE)
    if (adminKey) {
      this.setData({ adminKey, authed: true })
      this.loadCurrent()
    }
  },

  inputAdminKey(e) {
    this.setData({ adminKey: e.detail.value })
  },

  saveAdminKey() {
    const adminKey = String(this.data.adminKey || '').trim()
    if (!adminKey) {
      wx.showToast({ title: '请输入运营密钥', icon: 'none' })
      return
    }
    wx.setStorageSync(ADMIN_KEY_STORAGE, adminKey)
    this.setData({ adminKey, authed: true })
    this.loadCurrent()
  },

  clearAdminKey() {
    wx.removeStorageSync(ADMIN_KEY_STORAGE)
    this.setData({
      adminKey: '',
      authed: false,
      dashboard: null,
      maintenanceResult: null,
      orders: [],
      bulkShipCompany: '',
      bulkShipText: '',
      bulkShipResult: null,
      aftersales: [],
      reviews: [],
      banners: [],
      articles: [],
      supportSettings: {
        serviceHours: '',
        phone: '',
        wechat: '',
        promise: ''
      },
      products: [],
      adminLogs: [],
      giftcardLogs: [],
      giftcardCards: [],
      giftcardReconcile: null,
      coupons: [],
      issuedGiftcard: null
    })
  },

  switchTab(e) {
    const activeTab = e.currentTarget.dataset.key
    if (!activeTab || activeTab === this.data.activeTab) return
    this.setData({ activeTab })
    this.loadCurrent()
  },

  loadCurrent() {
    if (!this.data.authed) return
    if (this.data.activeTab === 'dashboard') {
      this.loadDashboard()
    } else if (this.data.activeTab === 'orders') {
      this.loadOrders()
    } else if (this.data.activeTab === 'aftersales') {
      this.loadAftersales()
    } else if (this.data.activeTab === 'reviews') {
      this.loadReviews()
    } else if (this.data.activeTab === 'giftcards') {
      this.refreshGiftcards()
    } else if (this.data.activeTab === 'coupons') {
      this.loadCoupons()
    } else if (this.data.activeTab === 'content') {
      this.loadContent()
    } else if (this.data.activeTab === 'logs') {
      this.loadAdminLogs()
    } else {
      this.loadProducts()
    }
  },

  async loadDashboard() {
    this.setData({ dashboardLoading: true })
    try {
      const res = await call('dashboard', {
        adminKey: this.data.adminKey
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ dashboardLoading: false })
        return
      }
      this.setData({
        dashboard: this.formatDashboard(res),
        dashboardLoading: false
      })
    } catch (e) {
      wx.showToast({ title: '看板加载失败', icon: 'none' })
      this.setData({ dashboardLoading: false })
    }
  },

  expirePendingOrders() {
    if (this.data.maintenanceRunning) return
    wx.showModal({
      title: '清理待付款',
      content: '将取消 30 分钟前创建且仍未付款的订单，并回补库存和优惠券。确认执行？',
      success: async res => {
        if (!res.confirm) return
        this.setData({ maintenanceRunning: true, maintenanceResult: null })
        try {
          const result = await call('orderMaintenance', {
            action: 'expirePending',
            adminKey: this.data.adminKey,
            olderThanMinutes: 30,
            limit: 50
          })
          if (!result || !result.ok) {
            wx.showToast({ title: this.errorText(result && result.msg), icon: 'none' })
            this.setData({ maintenanceRunning: false })
            return
          }
          this.setData({
            maintenanceRunning: false,
            maintenanceResult: {
              checkedCount: result.checkedCount || 0,
              expiredCount: result.expiredCount || 0,
              failedCount: result.failedCount || 0,
              olderThanMinutes: result.olderThanMinutes || 30
            }
          })
          wx.showToast({ title: '清理完成' })
          this.loadDashboard()
        } catch (e) {
          wx.showToast({ title: '清理失败', icon: 'none' })
          this.setData({ maintenanceRunning: false })
        }
      }
    })
  },

  formatDashboard(raw) {
    const summary = raw.summary || {}
    const inventory = raw.inventory || {}
    const giftcardSummary = raw.giftcardSummary || {}
    const couponSummary = raw.couponSummary || {}
    const refundSummary = raw.refundSummary || {}
    const reviewSummary = raw.reviewSummary || {}
    const memberSummary = raw.memberSummary || {}

    return {
      ...raw,
      generatedText: formatDate(raw.generatedAt),
      sampleText: `近 ${summary.sampledOrders || 0} 单`,
      primaryMetrics: [
        { label: '今日订单', value: String(summary.todayOrders || 0), unit: '单' },
        { label: '今日收入', value: `¥${formatPrice(summary.todayRevenueFen)}`, unit: '' },
        { label: '待发货', value: String(summary.pendingShipCount || 0), unit: '单' },
        { label: '售后待处理', value: String(summary.pendingAftersaleCount || 0), unit: '单' }
      ],
      secondaryMetrics: [
        { label: '累计订单', value: String(summary.totalOrders || 0), unit: '单' },
        { label: '样本收入', value: `¥${formatPrice(summary.revenueFen)}`, unit: '' },
        { label: '赔付金额', value: `¥${formatPrice(refundSummary.amountFen)}`, unit: '' },
        { label: '赔付单数', value: String(refundSummary.count || 0), unit: '笔' },
        { label: '待审评价', value: String(summary.pendingReviewCount || 0), unit: '条' },
        { label: '用户数', value: String(summary.totalUsers || 0), unit: '人' }
      ],
      orderStatusRows: allStatusRows(raw.orderStatus, ORDER_STATUS_LABELS),
      aftersaleStatusRows: allStatusRows(raw.aftersaleStatus, AFTERSALE_STATUS_OPTIONS.reduce((map, item) => {
        map[item.value] = item.label
        return map
      }, {})),
      reviewStatusRows: allStatusRows(raw.reviewStatus, REVIEW_STATUS_LABELS),
      giftcardStatusRows: allStatusRows(raw.giftcardStatus, GIFTCARD_STATUS_LABELS),
      couponStatusRows: allStatusRows(raw.couponStatus, COUPON_STATUS_LABELS),
      refundStatusRows: allStatusRows(raw.refundStatus, REFUND_STATUS_LABELS),
      memberLevelRows: memberLevelRows(memberSummary.levels),
      inventory: {
        ...inventory,
        stockQtyText: String(inventory.stockQty || 0),
        activeBatchQuotaText: String(inventory.activeBatchQuota || 0),
        lowStockSkus: (inventory.lowStockSkus || []).map(item => ({
          ...item,
          stockText: item.stockType === 'presale' ? `预售名额 ${item.stock}` : `库存 ${item.stock}`,
          specText: item.spec || item.batchName || ''
        }))
      },
      giftcardSummary: {
        ...giftcardSummary,
        redeemRateText: giftcardSummary.issuedCount
          ? `${Math.round((giftcardSummary.redeemedCount || 0) * 100 / giftcardSummary.issuedCount)}%`
          : '0%'
      },
      couponSummary,
      refundSummary: {
        ...refundSummary,
        amountText: formatPrice(refundSummary.amountFen),
        todayAmountText: formatPrice(refundSummary.todayAmountFen)
      },
      reviewSummary: {
        ...reviewSummary,
        averageText: reviewSummary.approvedAverageRating ? `${reviewSummary.approvedAverageRating}` : '暂无'
      },
      memberSummary: {
        ...memberSummary,
        pointsText: String(memberSummary.points || 0),
        paidAmountText: formatPrice(memberSummary.paidAmountFen)
      },
      recentOrders: (raw.recentOrders || []).map(order => ({
        ...order,
        statusText: formatOrderStatus(order.status),
        typeText: formatOrderType(order.type),
        createdText: formatDate(order.createdAt),
        payText: formatPrice(order.payAmountFen),
        itemSpecText: order.itemSpec ? `${order.itemSpec} ×${order.itemQty || 0}` : `数量 ×${order.itemQty || 0}`
      })),
      recentAftersales: (raw.recentAftersales || []).map(item => ({
        ...item,
        statusText: formatAftersaleStatus(item.status),
        createdText: formatDate(item.createdAt)
      })),
      recentReviews: (raw.recentReviews || []).map(item => ({
        ...item,
        statusText: REVIEW_STATUS_LABELS[item.auditStatus] || '未知',
        createdText: formatDate(item.createdAt)
      }))
    }
  },

  pickOrderStatus(e) {
    this.setData({ orderStatusIndex: Number(e.detail.value) || 0 })
    this.loadOrders()
  },

  pickOrderBatch(e) {
    this.setData({ orderBatchIndex: Number(e.detail.value) || 0 })
    this.loadOrders()
  },

  async loadOrderBatchOptions() {
    if (this.data.orderBatchOptions.length > 1) return
    try {
      const res = await call('product', {
        action: 'adminList',
        adminKey: this.data.adminKey
      })
      if (!res || !res.ok) return
      const seen = {}
      const options = [{ value: '', label: '全部档期' }]
      ;(res.list || []).forEach(product => {
        ;(product.skus || []).forEach(sku => {
          const batch = sku.batch
          if (!batch || !batch._id || seen[batch._id]) return
          seen[batch._id] = true
          options.push({
            value: batch._id,
            label: `${product.variety || product.title || '预售'} ${batch.wave || ''}`.trim()
          })
        })
      })
      this.batchTextMap = options.reduce((map, item) => {
        if (item.value) map[item.value] = item.label
        return map
      }, {})
      this.setData({ orderBatchOptions: options })
    } catch (e) {
      // 档期筛选加载失败不影响按状态处理订单。
    }
  },

  async loadOrders() {
    this.setData({ ordersLoading: true })
    await this.loadOrderBatchOptions()
    const status = ORDER_STATUS_OPTIONS[this.data.orderStatusIndex].value
    const batchOption = this.data.orderBatchOptions[this.data.orderBatchIndex] || {}
    try {
      const res = await call('order', {
        action: 'adminList',
        adminKey: this.data.adminKey,
        status,
        batchId: batchOption.value || ''
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ ordersLoading: false })
        return
      }

      const orders = (res.list || []).map(order => {
        const first = (order.items || [])[0] || {}
        const snapshot = first.snapshot || {}
        const logistics = order.logistics || null
        return {
          ...order,
          statusText: formatOrderStatus(order.status),
          createdText: formatDate(order.createdAt),
          payText: formatPrice(order.payAmountFen),
          itemTitle: snapshot.title || '订单商品',
          itemSpec: joinSpec(snapshot),
          itemQty: first.qty || 0,
          batchText: order.batchId ? (this.batchTextMap && this.batchTextMap[order.batchId]) || order.batchId : '',
          contactText: contactText(order.addressSnapshot),
          addressText: formatAddress(order.addressSnapshot),
          logisticsText: logistics ? `${logistics.company} ${logistics.waybillNo}` : '',
          traceCount: logistics && logistics.traces ? logistics.traces.length : 0,
          latestTrace: logistics && logistics.traces && logistics.traces.length > 0
            ? logistics.traces[logistics.traces.length - 1]
            : null,
          traceTime: defaultTraceTime(),
          traceLocation: '',
          traceContent: '',
          tracing: false,
          shipCompany: logistics ? logistics.company : '',
          shipWaybillNo: logistics ? logistics.waybillNo : '',
          shipping: false
        }
      })
      this.setData({ orders, ordersLoading: false })
    } catch (e) {
      wx.showToast({ title: '订单加载失败', icon: 'none' })
      this.setData({ ordersLoading: false })
    }
  },

  inputTraceField(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    if (!Number.isInteger(index) || !field) return
    const map = {
      time: 'traceTime',
      location: 'traceLocation',
      content: 'traceContent'
    }
    const key = map[field]
    if (!key) return
    this.setData({ [`orders[${index}].${key}`]: e.detail.value })
  },

  async appendTrace(e) {
    const index = Number(e.currentTarget.dataset.index)
    const order = this.data.orders[index]
    if (!order || order.tracing) return

    const content = String(order.traceContent || '').trim()
    if (!content) {
      wx.showToast({ title: '请填写轨迹内容', icon: 'none' })
      return
    }

    this.setData({ [`orders[${index}].tracing`]: true })
    try {
      const res = await call('logistics', {
        action: 'adminAppendTrace',
        adminKey: this.data.adminKey,
        orderId: order._id,
        company: order.shipCompany,
        waybillNo: order.shipWaybillNo,
        time: order.traceTime,
        location: order.traceLocation,
        content
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`orders[${index}].tracing`]: false })
        return
      }
      wx.showToast({ title: '轨迹已追加' })
      this.loadOrders()
    } catch (err) {
      wx.showToast({ title: '轨迹更新失败', icon: 'none' })
      this.setData({ [`orders[${index}].tracing`]: false })
    }
  },

  inputShipField(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    if (!Number.isInteger(index)) return
    const key = field === 'waybillNo' ? 'shipWaybillNo' : 'shipCompany'
    this.setData({ [`orders[${index}].${key}`]: e.detail.value })
  },

  inputBulkShipCompany(e) {
    this.setData({ bulkShipCompany: e.detail.value })
  },

  inputBulkShipText(e) {
    this.setData({ bulkShipText: e.detail.value })
  },

  async createTraceTestOrder() {
    if (this.data.testOrderCreating) return
    wx.showModal({
      title: '生成测试订单',
      content: '将创建一笔 Codex 标记的待发货测试订单，不扣真实库存。确认生成？',
      success: async res => {
        if (!res.confirm) return
        this.setData({ testOrderCreating: true, testOrderResult: null })
        try {
          const traceId = `ui_${Date.now()}`
          const result = await call('shipOrder', {
            action: 'createTraceTestOrder',
            adminKey: this.data.adminKey,
            traceId
          })
          if (!result || !result.ok) {
            wx.showToast({ title: this.errorText(result && result.msg), icon: 'none' })
            this.setData({ testOrderCreating: false })
            return
          }
          this.setData({
            testOrderCreating: false,
            testOrderResult: {
              orderId: result.orderId,
              traceId: result.traceId
            },
            orderStatusIndex: 1,
            orderBatchIndex: 0
          })
          wx.showToast({ title: '测试单已生成' })
          this.loadOrders()
        } catch (err) {
          wx.showToast({ title: '生成失败', icon: 'none' })
          this.setData({ testOrderCreating: false })
        }
      }
    })
  },

  async batchShipOrders() {
    if (this.data.bulkShipping) return
    const parsed = parseBulkShipText(this.data.bulkShipText, this.data.bulkShipCompany)
    if (parsed.failed.length > 0) {
      wx.showToast({ title: `第 ${parsed.failed[0].lineNo} 行格式错误`, icon: 'none' })
      return
    }
    if (parsed.rows.length === 0) {
      wx.showToast({ title: '请粘贴发货数据', icon: 'none' })
      return
    }
    wx.showModal({
      title: '批量发货',
      content: `将提交 ${parsed.rows.length} 单发货，确认执行？`,
      success: async res => {
        if (!res.confirm) return
        this.setData({ bulkShipping: true, bulkShipResult: null })
        try {
          const result = await call('shipOrder', {
            action: 'batchShip',
            adminKey: this.data.adminKey,
            shipments: parsed.rows
          })
          if (!result || !result.ok) {
            wx.showToast({ title: this.errorText(result && result.msg), icon: 'none' })
            this.setData({ bulkShipping: false })
            return
          }
          this.setData({
            bulkShipping: false,
            bulkShipResult: {
              submittedCount: result.submittedCount || 0,
              shippedCount: result.shippedCount || 0,
              failedCount: result.failedCount || 0,
              failed: result.failed || []
            },
            bulkShipText: result.failedCount ? this.data.bulkShipText : ''
          })
          wx.showToast({ title: result.failedCount ? '部分失败' : '批量完成', icon: result.failedCount ? 'none' : 'success' })
          this.loadOrders()
        } catch (err) {
          wx.showToast({ title: '批量发货失败', icon: 'none' })
          this.setData({ bulkShipping: false })
        }
      }
    })
  },

  async shipOrder(e) {
    const index = Number(e.currentTarget.dataset.index)
    const order = this.data.orders[index]
    if (!order || order.shipping) return

    const company = String(order.shipCompany || '').trim()
    const waybillNo = String(order.shipWaybillNo || '').trim()
    if (!company || !waybillNo) {
      wx.showToast({ title: '请填写快递和单号', icon: 'none' })
      return
    }

    this.setData({ [`orders[${index}].shipping`]: true })
    try {
      const res = await call('shipOrder', {
        adminKey: this.data.adminKey,
        orderId: order._id,
        company,
        waybillNo
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`orders[${index}].shipping`]: false })
        return
      }
      const subscribeResult = res.subscribeResult || {}
      wx.showToast({
        title: subscribeResult.ok === false && !subscribeResult.skipped ? '已发货，通知失败' : '已发货',
        icon: subscribeResult.ok === false && !subscribeResult.skipped ? 'none' : 'success'
      })
      this.loadOrders()
    } catch (err) {
      wx.showToast({ title: '发货失败', icon: 'none' })
      this.setData({ [`orders[${index}].shipping`]: false })
    }
  },

  pickAftersaleFilter(e) {
    this.setData({ aftersaleStatusIndex: Number(e.detail.value) || 0 })
    this.loadAftersales()
  },

  async loadAftersales() {
    this.setData({ aftersalesLoading: true })
    const status = AFTERSALE_FILTER_OPTIONS[this.data.aftersaleStatusIndex].value
    try {
      const res = await call('aftersale', {
        action: 'adminList',
        adminKey: this.data.adminKey,
        status
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ aftersalesLoading: false })
        return
      }

      const aftersales = (res.list || []).map(item => {
        const order = item.order || {}
        const first = order.firstItem || {}
        const snapshot = first.snapshot || {}
        const nextStatusIndex = Math.max(
          0,
          AFTERSALE_STATUS_OPTIONS.findIndex(option => option.value === item.status)
        )
        return {
          ...item,
          statusText: formatAftersaleStatus(item.status),
          createdText: formatDate(item.createdAt),
          orderStatusText: order.status ? formatOrderStatus(order.status) : '',
          payText: order.payAmountFen != null ? formatPrice(order.payAmountFen) : '',
          itemTitle: snapshot.title || '订单商品',
          itemSpec: joinSpec(snapshot),
          itemQty: first.qty || 0,
          contactText: contactText(order.addressSnapshot),
          addressText: formatAddress(order.addressSnapshot),
          nextStatusIndex,
          nextStatusText: AFTERSALE_STATUS_OPTIONS[nextStatusIndex].label,
          nextStatusValue: AFTERSALE_STATUS_OPTIONS[nextStatusIndex].value,
          resultDraft: item.result || '',
          refundAmountDraft: item.refundAmountFen ? fenToYuan(item.refundAmountFen) : '',
          refundText: item.refundAmountFen ? formatPrice(item.refundAmountFen) : '',
          refundStatusText: item.refundSnapshot && item.refundSnapshot.statusText || '',
          refundMethod: item.refundMethod || 'manual',
          updating: false
        }
      })
      this.setData({ aftersales, aftersalesLoading: false })
    } catch (e) {
      wx.showToast({ title: '售后加载失败', icon: 'none' })
      this.setData({ aftersalesLoading: false })
    }
  },

  pickAftersaleStatus(e) {
    const index = Number(e.currentTarget.dataset.index)
    const nextStatusIndex = Number(e.detail.value) || 0
    if (!Number.isInteger(index)) return
    this.setData({
      [`aftersales[${index}].nextStatusIndex`]: nextStatusIndex,
      [`aftersales[${index}].nextStatusText`]: AFTERSALE_STATUS_OPTIONS[nextStatusIndex].label,
      [`aftersales[${index}].nextStatusValue`]: AFTERSALE_STATUS_OPTIONS[nextStatusIndex].value
    })
  },

  inputAftersaleResult(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (!Number.isInteger(index)) return
    this.setData({ [`aftersales[${index}].resultDraft`]: e.detail.value })
  },

  inputAftersaleRefund(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (!Number.isInteger(index)) return
    this.setData({ [`aftersales[${index}].refundAmountDraft`]: e.detail.value })
  },

  previewProof(e) {
    const index = Number(e.currentTarget.dataset.index)
    const imageIndex = Number(e.currentTarget.dataset.imageIndex)
    const images = (this.data.aftersales[index] && this.data.aftersales[index].proofImages) || []
    if (images.length === 0) return
    wx.previewImage({
      current: images[imageIndex] || images[0],
      urls: images
    })
  },

  async updateAftersale(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.aftersales[index]
    if (!item || item.updating) return

    const option = AFTERSALE_STATUS_OPTIONS[item.nextStatusIndex]
    const result = String(item.resultDraft || '').trim()
    if (!option) return
    if (option.value !== 'pending' && !result) {
      wx.showToast({ title: '请填写处理结果', icon: 'none' })
      return
    }
    const refundAmountFen = option.value === 'paid' ? yuanToFen(item.refundAmountDraft) : 0
    if (option.value === 'paid' && (!refundAmountFen || refundAmountFen <= 0)) {
      wx.showToast({ title: '请填写赔付金额', icon: 'none' })
      return
    }

    this.setData({ [`aftersales[${index}].updating`]: true })
    try {
      const res = await call('aftersale', {
        action: 'adminUpdate',
        adminKey: this.data.adminKey,
        aftersaleId: item._id,
        status: option.value,
        result,
        refundAmountFen,
        refundMethod: 'manual'
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`aftersales[${index}].updating`]: false })
        return
      }
      wx.showToast({ title: '已更新' })
      this.loadAftersales()
    } catch (err) {
      wx.showToast({ title: '更新失败', icon: 'none' })
      this.setData({ [`aftersales[${index}].updating`]: false })
    }
  },

  pickReviewFilter(e) {
    this.setData({ reviewStatusIndex: Number(e.detail.value) || 0 })
    this.loadReviews()
  },

  async loadReviews() {
    this.setData({ reviewsLoading: true })
    const option = REVIEW_STATUS_OPTIONS[this.data.reviewStatusIndex] || {}
    try {
      const res = await call('review', {
        action: 'adminList',
        adminKey: this.data.adminKey,
        auditStatus: option.value || ''
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ reviewsLoading: false })
        return
      }

      const reviews = (res.list || []).map(item => {
        const auditIndex = Math.max(0, REVIEW_AUDIT_OPTIONS.findIndex(row => row.value === item.auditStatus))
        return {
          ...item,
          createdText: formatDate(item.createdAt),
          itemTitle: item.itemSnapshot && item.itemSnapshot.title || '订单商品',
          itemSpec: joinSpec(item.itemSnapshot),
          auditIndex,
          auditText: REVIEW_AUDIT_OPTIONS[auditIndex].label,
          auditNoteDraft: item.auditNote || '',
          updating: false
        }
      })
      this.setData({ reviews, reviewsLoading: false })
    } catch (e) {
      wx.showToast({ title: '评价加载失败', icon: 'none' })
      this.setData({ reviewsLoading: false })
    }
  },

  pickReviewAudit(e) {
    const index = Number(e.currentTarget.dataset.index)
    const auditIndex = Number(e.detail.value) || 0
    if (!Number.isInteger(index)) return
    this.setData({
      [`reviews[${index}].auditIndex`]: auditIndex,
      [`reviews[${index}].auditText`]: REVIEW_AUDIT_OPTIONS[auditIndex].label
    })
  },

  inputReviewNote(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (!Number.isInteger(index)) return
    this.setData({ [`reviews[${index}].auditNoteDraft`]: e.detail.value })
  },

  previewReviewImages(e) {
    const index = Number(e.currentTarget.dataset.index)
    const imageIndex = Number(e.currentTarget.dataset.imageIndex)
    const images = (this.data.reviews[index] && this.data.reviews[index].images) || []
    if (images.length === 0) return
    wx.previewImage({
      current: images[imageIndex] || images[0],
      urls: images
    })
  },

  async updateReview(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.reviews[index]
    if (!item || item.updating) return
    const option = REVIEW_AUDIT_OPTIONS[item.auditIndex]
    if (!option) return

    this.setData({ [`reviews[${index}].updating`]: true })
    try {
      const res = await call('review', {
        action: 'adminUpdate',
        adminKey: this.data.adminKey,
        reviewId: item._id,
        auditStatus: option.value,
        auditNote: item.auditNoteDraft || ''
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`reviews[${index}].updating`]: false })
        return
      }
      wx.showToast({ title: '已更新' })
      this.loadReviews()
    } catch (err) {
      wx.showToast({ title: '更新失败', icon: 'none' })
      this.setData({ [`reviews[${index}].updating`]: false })
    }
  },

  async loadGiftcardSkuOptions() {
    if (this.data.giftcardSkuOptions.length > 0) return
    try {
      const res = await call('product', {
        action: 'adminList',
        adminKey: this.data.adminKey
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        return
      }
      const options = []
      ;(res.list || []).forEach(product => {
        ;(product.skus || []).forEach(sku => {
          options.push({
            value: sku._id,
            label: `${product.title} · ${joinSpec(sku)}`,
            title: `${product.variety || product.title} ${sku.grade} ${sku.pack}`
          })
        })
      })
      this.setData({
        giftcardSkuOptions: options,
        giftcardTitle: options[0] ? options[0].title : ''
      })
    } catch (e) {
      wx.showToast({ title: '规格加载失败', icon: 'none' })
    }
  },

  refreshGiftcards() {
    this.loadGiftcardSkuOptions()
    this.loadGiftcardReconcile()
    this.loadGiftcardCards()
    this.loadGiftcardLogs()
  },

  pickGiftcardSku(e) {
    const giftcardSkuIndex = Number(e.detail.value) || 0
    const option = this.data.giftcardSkuOptions[giftcardSkuIndex]
    this.setData({
      giftcardSkuIndex,
      giftcardTitle: option ? option.title : this.data.giftcardTitle
    })
  },

  pickGiftcardType(e) {
    const giftcardTypeIndex = Number(e.detail.value) || 0
    const option = GIFTCARD_TYPE_OPTIONS[giftcardTypeIndex] || GIFTCARD_TYPE_OPTIONS[0]
    this.setData({
      giftcardTypeIndex,
      giftcardTitle: option.value === 'balance'
        ? `真正鲜储值卡 ¥${this.data.giftcardAmount || '300'}`
        : this.data.giftcardTitle
    })
  },

  inputGiftcardField(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    const value = e.detail.value
    this.setData({ [field]: value })
    if (field === 'giftcardAmount' && GIFTCARD_TYPE_OPTIONS[this.data.giftcardTypeIndex].value === 'balance') {
      this.setData({ giftcardTitle: `真正鲜储值卡 ¥${value || '0'}` })
    }
  },

  async issueGiftcard() {
    if (this.data.giftcardIssuing) return
    const typeOption = GIFTCARD_TYPE_OPTIONS[this.data.giftcardTypeIndex] || GIFTCARD_TYPE_OPTIONS[0]
    const option = this.data.giftcardSkuOptions[this.data.giftcardSkuIndex]
    if (typeOption.value === 'sku_right' && !option) {
      wx.showToast({ title: '请选择规格', icon: 'none' })
      return
    }
    const qty = Number(this.data.giftcardQty)
    if (typeOption.value === 'sku_right' && (!Number.isInteger(qty) || qty < 1)) {
      wx.showToast({ title: '数量格式错误', icon: 'none' })
      return
    }
    const amountFen = typeOption.value === 'balance' ? yuanToFen(this.data.giftcardAmount) : 0
    if (typeOption.value === 'balance' && (!amountFen || amountFen <= 0)) {
      wx.showToast({ title: '面额格式错误', icon: 'none' })
      return
    }

    this.setData({ giftcardIssuing: true, issuedGiftcard: null })
    try {
      const res = await call('giftcard', {
        action: 'adminIssue',
        adminKey: this.data.adminKey,
        cardType: typeOption.value,
        skuId: option ? option.value : '',
        qty: typeOption.value === 'sku_right' ? qty : 0,
        amountFen,
        title: this.data.giftcardTitle,
        expiresAt: this.data.giftcardExpiresAt,
        note: this.data.giftcardNote
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ giftcardIssuing: false })
        return
      }
      this.setData({
        issuedGiftcard: {
          ...res.card,
          secret: res.secret,
          typeText: typeOption.label,
          balanceText: res.card && res.card.balanceFen ? formatPrice(res.card.balanceFen) : ''
        },
        giftcardIssuing: false
      })
      wx.showToast({ title: '已发卡' })
      this.loadGiftcardLogs()
    } catch (e) {
      wx.showToast({ title: '发卡失败', icon: 'none' })
      this.setData({ giftcardIssuing: false })
    }
  },

  async loadGiftcardReconcile() {
    this.setData({ giftcardReconcileLoading: true })
    try {
      const res = await call('giftcard', {
        action: 'adminReconcile',
        adminKey: this.data.adminKey
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ giftcardReconcileLoading: false })
        return
      }
      const summary = res.summary || {}
      this.setData({
        giftcardReconcileLoading: false,
        giftcardReconcile: {
          cardCount: summary.cardCount || 0,
          activeCount: summary.statusCount && summary.statusCount.active || 0,
          redeemedCount: summary.statusCount && summary.statusCount.redeemed || 0,
          refundedCount: summary.statusCount && summary.statusCount.refunded || 0,
          refundPendingCount: summary.statusCount && summary.statusCount.refund_pending || 0,
          balanceCount: summary.typeCount && summary.typeCount.balance || 0,
          skuRightCount: summary.typeCount && summary.typeCount.sku_right || 0,
          issuedAmountText: formatPrice(summary.issuedAmountFen || 0),
          remainingBalanceText: formatPrice(summary.remainingBalanceFen || 0),
          purchaseIssuedText: formatPrice(summary.purchaseIssuedFen || 0),
          adminIssuedText: formatPrice(summary.adminIssuedFen || 0),
          orderDeductText: formatPrice(summary.orderDeductFen || 0),
          cancelReturnText: formatPrice(summary.cancelReturnFen || 0),
          redeemedText: formatPrice(summary.redeemedFen || 0),
          refundedText: formatPrice(summary.refundedFen || 0),
          refundCount: summary.refundCount || 0
        }
      })
    } catch (e) {
      wx.showToast({ title: '对账加载失败', icon: 'none' })
      this.setData({ giftcardReconcileLoading: false })
    }
  },

  async loadGiftcardCards() {
    this.setData({ giftcardCardsLoading: true })
    try {
      const res = await call('giftcard', {
        action: 'adminList',
        adminKey: this.data.adminKey,
        limit: 30
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ giftcardCardsLoading: false })
        return
      }
      const giftcardCards = (res.list || []).map(item => ({
        ...item,
        typeText: item.type === 'balance' ? '面额储值卡' : '提货权卡',
        statusText: GIFTCARD_STATUS_LABELS[item.status] || item.status || '未知',
        balanceText: formatPrice(item.balanceFen || 0),
        initialBalanceText: formatPrice(item.initialBalanceFen || 0),
        refundableText: formatPrice(item.refundableAmountFen || 0),
        refundAmountDraft: fenToYuan(item.refundableAmountFen || 0),
        refundReasonDraft: '',
        refunding: false,
        createdText: formatDate(item.createdAt),
        updatedText: formatDate(item.updatedAt),
        buyerText: item.buyerId && item.buyerId !== 'admin' ? `买家 ${String(item.buyerId).slice(-8)}` : '运营发放',
        ownerText: item.ownerId ? `绑定 ${String(item.ownerId).slice(-8)}` : '未绑定',
        purchaseOrderText: item.purchaseOrderId ? `订单 ${String(item.purchaseOrderId).slice(-8)}` : ''
      }))
      this.setData({ giftcardCards, giftcardCardsLoading: false })
    } catch (e) {
      wx.showToast({ title: '卡片加载失败', icon: 'none' })
      this.setData({ giftcardCardsLoading: false })
    }
  },

  inputGiftcardCardField(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    if (!Number.isInteger(index) || !field) return
    this.setData({ [`giftcardCards[${index}].${field}`]: e.detail.value })
  },

  async refundGiftcard(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.giftcardCards[index]
    if (!item || item.refunding) return
    const refundAmountFen = yuanToFen(item.refundAmountDraft)
    const reason = String(item.refundReasonDraft || '').trim()
    if (!refundAmountFen || refundAmountFen <= 0) {
      wx.showToast({ title: '请输入退卡金额', icon: 'none' })
      return
    }
    if (!reason) {
      wx.showToast({ title: '请输入退卡原因', icon: 'none' })
      return
    }
    wx.showModal({
      title: '确认退卡',
      content: `将停用该礼品卡并记录 ¥${formatPrice(refundAmountFen)} 手工退款，确认执行？`,
      success: async modal => {
        if (!modal.confirm) return
        this.setData({ [`giftcardCards[${index}].refunding`]: true })
        try {
          const res = await call('giftcard', {
            action: 'adminRefund',
            adminKey: this.data.adminKey,
            giftcardId: item._id,
            refundAmountFen,
            reason,
            method: 'manual'
          })
          if (!res || !res.ok) {
            wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
            this.setData({ [`giftcardCards[${index}].refunding`]: false })
            return
          }
          wx.showToast({ title: '已退卡' })
          this.refreshGiftcards()
        } catch (err) {
          wx.showToast({ title: '退卡失败', icon: 'none' })
          this.setData({ [`giftcardCards[${index}].refunding`]: false })
        }
      }
    })
  },

  async loadGiftcardLogs() {
    this.setData({ giftcardLogsLoading: true })
    try {
      const res = await call('giftcard', {
        action: 'adminLogs',
        adminKey: this.data.adminKey,
        limit: 80
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ giftcardLogsLoading: false })
        return
      }
      const giftcardLogs = (res.list || []).map(item => ({
        ...item,
        typeText: GIFTCARD_LOG_TYPE_LABELS[item.type] || item.type || '流水',
        createdText: formatDate(item.createdAt),
        cardText: item.cardNo || item.giftcardId || '礼品卡',
        detailText: giftcardLogDetailText(item)
      }))
      this.setData({ giftcardLogs, giftcardLogsLoading: false })
    } catch (e) {
      wx.showToast({ title: '流水加载失败', icon: 'none' })
      this.setData({ giftcardLogsLoading: false })
    }
  },

  formatCouponTemplate(item, isNew) {
    const statusIndex = Math.max(0, COUPON_TEMPLATE_STATUS_OPTIONS.findIndex(option => option.value === (item.status || 'active')))
    return {
      ...item,
      _localKey: item._id || `new_${Date.now()}`,
      isNew: !!isNew,
      statusIndex,
      statusText: COUPON_TEMPLATE_STATUS_OPTIONS[statusIndex].label,
      thresholdDraft: fenToYuan(item.thresholdFen || 0),
      amountDraft: fenToYuan(item.amountFen || 0),
      totalStockDraft: String(item.totalStock || 0),
      validFromDraft: item.validFrom || '',
      validToDraft: item.validTo || '',
      claimedText: String(item.claimedCount || 0),
      saving: false
    }
  },

  async loadCoupons() {
    this.setData({ couponsLoading: true })
    try {
      const res = await call('coupon', {
        action: 'adminList',
        adminKey: this.data.adminKey
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ couponsLoading: false })
        return
      }
      const newDraft = this.formatCouponTemplate({
        title: '',
        thresholdFen: 0,
        amountFen: 1000,
        totalStock: 100,
        validFrom: '',
        validTo: '',
        scope: 'all',
        status: 'active',
        claimedCount: 0
      }, true)
      this.setData({
        couponsLoading: false,
        coupons: [newDraft].concat((res.list || []).map(item => this.formatCouponTemplate(item, false)))
      })
    } catch (e) {
      wx.showToast({ title: '优惠券加载失败', icon: 'none' })
      this.setData({ couponsLoading: false })
    }
  },

  inputCouponField(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    if (!Number.isInteger(index) || !field) return
    this.setData({ [`coupons[${index}].${field}`]: e.detail.value })
  },

  pickCouponStatus(e) {
    const index = Number(e.currentTarget.dataset.index)
    const statusIndex = Number(e.detail.value) || 0
    if (!Number.isInteger(index)) return
    this.setData({
      [`coupons[${index}].statusIndex`]: statusIndex,
      [`coupons[${index}].statusText`]: COUPON_TEMPLATE_STATUS_OPTIONS[statusIndex].label
    })
  },

  async saveCoupon(e) {
    const index = Number(e.currentTarget.dataset.index)
    const coupon = this.data.coupons[index]
    if (!coupon || coupon.saving) return
    const thresholdFen = yuanToFen(coupon.thresholdDraft)
    const amountFen = yuanToFen(coupon.amountDraft)
    const totalStock = Number(coupon.totalStockDraft)
    const status = COUPON_TEMPLATE_STATUS_OPTIONS[coupon.statusIndex].value
    if (!coupon.title || thresholdFen == null || amountFen == null || amountFen <= 0 || !Number.isInteger(totalStock) || totalStock < 0) {
      wx.showToast({ title: '优惠券参数错误', icon: 'none' })
      return
    }
    this.setData({ [`coupons[${index}].saving`]: true })
    try {
      const res = await call('coupon', {
        action: 'adminSave',
        adminKey: this.data.adminKey,
        couponId: coupon.isNew ? '' : coupon._id,
        title: coupon.title,
        thresholdFen,
        amountFen,
        totalStock,
        validFrom: coupon.validFromDraft,
        validTo: coupon.validToDraft,
        scope: coupon.scope || 'all',
        status
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`coupons[${index}].saving`]: false })
        return
      }
      wx.showToast({ title: '优惠券已保存' })
      this.loadCoupons()
    } catch (e) {
      wx.showToast({ title: '保存失败', icon: 'none' })
      this.setData({ [`coupons[${index}].saving`]: false })
    }
  },

  async loadContent() {
    this.setData({ contentLoading: true })
    try {
      const [res, settingsRes] = await Promise.all([
        call('content', {
          action: 'adminList',
          adminKey: this.data.adminKey
        }),
        call('settings', {
          action: 'adminList',
          adminKey: this.data.adminKey
        }).catch(() => null)
      ])
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ contentLoading: false })
        return
      }
      this.setData({
        banners: (res.banners || []).map(item => ({
          ...item,
          sortDraft: String(item.sort || 0),
          statusDraft: item.status || 'active',
          saving: false
        })),
        articles: (res.articles || []).map(item => ({
          ...item,
          sortDraft: String(item.sort || 0),
          statusDraft: item.status || 'active',
          saving: false
        })),
        supportSettings: settingsRes && settingsRes.ok ? settingsRes.support : this.data.supportSettings,
        contentLoading: false
      })
    } catch (e) {
      wx.showToast({ title: '内容加载失败', icon: 'none' })
      this.setData({ contentLoading: false })
    }
  },

  inputSupportField(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    this.setData({ [`supportSettings.${field}`]: e.detail.value })
  },

  inputBannerField(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    if (!Number.isInteger(index) || !field) return
    this.setData({ [`banners[${index}].${field}`]: e.detail.value })
  },

  inputArticleField(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    if (!Number.isInteger(index) || !field) return
    this.setData({ [`articles[${index}].${field}`]: e.detail.value })
  },

  toggleBannerStatus(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (!Number.isInteger(index)) return
    this.setData({ [`banners[${index}].statusDraft`]: e.detail.value ? 'active' : 'hidden' })
  },

  toggleArticleStatus(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (!Number.isInteger(index)) return
    this.setData({ [`articles[${index}].statusDraft`]: e.detail.value ? 'active' : 'hidden' })
  },

  async saveSupportSettings() {
    if (this.data.supportSettingsSaving) return
    const support = this.data.supportSettings || {}
    if (!support.serviceHours || !support.promise) {
      wx.showToast({ title: '请填写服务时间和说明', icon: 'none' })
      return
    }
    this.setData({ supportSettingsSaving: true })
    try {
      const res = await call('settings', {
        action: 'adminSaveSupport',
        adminKey: this.data.adminKey,
        support
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ supportSettingsSaving: false })
        return
      }
      this.setData({
        supportSettings: res.support || support,
        supportSettingsSaving: false
      })
      wx.showToast({ title: '客服设置已保存' })
    } catch (e) {
      wx.showToast({ title: '保存失败', icon: 'none' })
      this.setData({ supportSettingsSaving: false })
    }
  },

  async saveBanner(e) {
    const index = Number(e.currentTarget.dataset.index)
    const banner = this.data.banners[index]
    if (!banner || banner.saving) return
    const sort = Number(banner.sortDraft)
    if (!banner.title || !Number.isFinite(sort)) {
      wx.showToast({ title: 'Banner 参数错误', icon: 'none' })
      return
    }
    this.setData({ [`banners[${index}].saving`]: true })
    try {
      const res = await call('content', {
        action: 'adminSaveBanner',
        adminKey: this.data.adminKey,
        bannerId: banner._id,
        title: banner.title,
        subtitle: banner.subtitle,
        image: banner.image,
        linkType: banner.linkType,
        linkValue: banner.linkValue,
        sort,
        status: banner.statusDraft
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`banners[${index}].saving`]: false })
        return
      }
      wx.showToast({ title: 'Banner 已保存' })
      this.setData({ [`banners[${index}].saving`]: false })
    } catch (err) {
      wx.showToast({ title: '保存失败', icon: 'none' })
      this.setData({ [`banners[${index}].saving`]: false })
    }
  },

  async saveArticle(e) {
    const index = Number(e.currentTarget.dataset.index)
    const article = this.data.articles[index]
    if (!article || article.saving) return
    const sort = Number(article.sortDraft)
    if (!article.title || !article.summary || !article.content || !Number.isFinite(sort)) {
      wx.showToast({ title: '文章参数错误', icon: 'none' })
      return
    }
    this.setData({ [`articles[${index}].saving`]: true })
    try {
      const res = await call('content', {
        action: 'adminSaveArticle',
        adminKey: this.data.adminKey,
        articleId: article._id,
        title: article.title,
        summary: article.summary,
        cover: article.cover,
        category: article.category,
        content: article.content,
        sort,
        status: article.statusDraft
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`articles[${index}].saving`]: false })
        return
      }
      wx.showToast({ title: '文章已保存' })
      this.setData({ [`articles[${index}].saving`]: false })
    } catch (err) {
      wx.showToast({ title: '保存失败', icon: 'none' })
      this.setData({ [`articles[${index}].saving`]: false })
    }
  },

  async loadAdminLogs() {
    this.setData({ adminLogsLoading: true })
    try {
      const res = await call('adminLog', {
        action: 'list',
        adminKey: this.data.adminKey,
        limit: 80
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ adminLogsLoading: false })
        return
      }
      const adminLogs = (res.list || []).map(item => {
        const targetLabel = ADMIN_LOG_TARGET_LABELS[item.targetType] || item.targetType || '对象'
        return {
          ...item,
          actionText: ADMIN_LOG_ACTION_LABELS[item.action] || item.action || '操作',
          targetText: `${targetLabel} ${item.targetId || ''}`,
          detailText: logDetailText(item.detail),
          createdText: formatDate(item.createdAt)
        }
      })
      this.setData({ adminLogs, adminLogsLoading: false })
    } catch (e) {
      wx.showToast({ title: '日志加载失败', icon: 'none' })
      this.setData({ adminLogsLoading: false })
    }
  },

  async loadProducts() {
    this.setData({ productsLoading: true })
    try {
      const res = await call('product', {
        action: 'adminList',
        adminKey: this.data.adminKey
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ productsLoading: false })
        return
      }
      const products = (res.list || []).map(product => ({
        ...product,
        saleText: product.onSale ? '已上架' : '已下架',
        skus: (product.skus || []).map(sku => {
          const batchStatusIndex = Math.max(0, BATCH_STATUS_OPTIONS.findIndex(option => option.value === (sku.batch && sku.batch.status)))
          return {
            ...sku,
            specText: joinSpec(sku),
            priceDraft: fenToYuan(sku.priceFen),
            marketDraft: fenToYuan(sku.marketPriceFen),
            memberDraft: fenToYuan(sku.memberPriceFen),
            stockDraft: String(sku.stock == null ? 0 : sku.stock),
            limitDraft: String(sku.limitPerUser || 0),
            batchQuotaDraft: sku.batch ? String(sku.batch.quotaStock || 0) : '',
            batchStatusIndex,
            batchStatusText: BATCH_STATUS_OPTIONS[batchStatusIndex].label,
            saving: false,
            savingBatch: false
          }
        })
      }))
      this.setData({ products, productsLoading: false })
    } catch (e) {
      wx.showToast({ title: '商品加载失败', icon: 'none' })
      this.setData({ productsLoading: false })
    }
  },

  async toggleProductSale(e) {
    const index = Number(e.currentTarget.dataset.index)
    const product = this.data.products[index]
    if (!product) return
    const onSale = e.detail.value
    this.setData({
      [`products[${index}].onSale`]: onSale,
      [`products[${index}].saleText`]: onSale ? '已上架' : '已下架'
    })
    try {
      const res = await call('product', {
        action: 'adminUpdateProduct',
        adminKey: this.data.adminKey,
        spuId: product._id,
        onSale
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({
          [`products[${index}].onSale`]: !onSale,
          [`products[${index}].saleText`]: !onSale ? '已上架' : '已下架'
        })
        return
      }
      wx.showToast({ title: onSale ? '已上架' : '已下架' })
    } catch (err) {
      wx.showToast({ title: '更新失败', icon: 'none' })
      this.setData({
        [`products[${index}].onSale`]: !onSale,
        [`products[${index}].saleText`]: !onSale ? '已上架' : '已下架'
      })
    }
  },

  inputSkuField(e) {
    const productIndex = Number(e.currentTarget.dataset.productIndex)
    const skuIndex = Number(e.currentTarget.dataset.skuIndex)
    const field = e.currentTarget.dataset.field
    if (!Number.isInteger(productIndex) || !Number.isInteger(skuIndex) || !field) return
    this.setData({ [`products[${productIndex}].skus[${skuIndex}].${field}`]: e.detail.value })
  },

  pickBatchStatus(e) {
    const productIndex = Number(e.currentTarget.dataset.productIndex)
    const skuIndex = Number(e.currentTarget.dataset.skuIndex)
    const batchStatusIndex = Number(e.detail.value) || 0
    if (!Number.isInteger(productIndex) || !Number.isInteger(skuIndex)) return
    this.setData({
      [`products[${productIndex}].skus[${skuIndex}].batchStatusIndex`]: batchStatusIndex,
      [`products[${productIndex}].skus[${skuIndex}].batchStatusText`]: BATCH_STATUS_OPTIONS[batchStatusIndex].label
    })
  },

  async saveSku(e) {
    const productIndex = Number(e.currentTarget.dataset.productIndex)
    const skuIndex = Number(e.currentTarget.dataset.skuIndex)
    const sku = this.data.products[productIndex] && this.data.products[productIndex].skus[skuIndex]
    if (!sku || sku.saving) return

    const priceFen = yuanToFen(sku.priceDraft)
    const marketPriceFen = yuanToFen(sku.marketDraft)
    const memberPriceFen = yuanToFen(sku.memberDraft)
    const stock = Number(sku.stockDraft)
    const limitPerUser = Number(sku.limitDraft)
    if ([priceFen, marketPriceFen, memberPriceFen].some(value => value == null) ||
        !Number.isInteger(stock) || stock < 0 ||
        !Number.isInteger(limitPerUser) || limitPerUser < 0) {
      wx.showToast({ title: '价格或库存格式错误', icon: 'none' })
      return
    }

    this.setData({ [`products[${productIndex}].skus[${skuIndex}].saving`]: true })
    try {
      const res = await call('product', {
        action: 'adminUpdateSku',
        adminKey: this.data.adminKey,
        skuId: sku._id,
        priceFen,
        marketPriceFen,
        memberPriceFen,
        stock,
        limitPerUser
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`products[${productIndex}].skus[${skuIndex}].saving`]: false })
        return
      }
      wx.showToast({ title: 'SKU 已保存' })
      this.setData({ [`products[${productIndex}].skus[${skuIndex}].saving`]: false })
    } catch (err) {
      wx.showToast({ title: '保存失败', icon: 'none' })
      this.setData({ [`products[${productIndex}].skus[${skuIndex}].saving`]: false })
    }
  },

  async saveBatch(e) {
    const productIndex = Number(e.currentTarget.dataset.productIndex)
    const skuIndex = Number(e.currentTarget.dataset.skuIndex)
    const sku = this.data.products[productIndex] && this.data.products[productIndex].skus[skuIndex]
    if (!sku || !sku.batch || sku.savingBatch) return

    const quotaStock = Number(sku.batchQuotaDraft)
    const option = BATCH_STATUS_OPTIONS[sku.batchStatusIndex]
    if (!Number.isInteger(quotaStock) || quotaStock < 0 || !option) {
      wx.showToast({ title: '档期参数错误', icon: 'none' })
      return
    }

    this.setData({ [`products[${productIndex}].skus[${skuIndex}].savingBatch`]: true })
    try {
      const res = await call('product', {
        action: 'adminUpdateBatch',
        adminKey: this.data.adminKey,
        batchId: sku.batch._id,
        quotaStock,
        status: option.value
      })
      if (!res || !res.ok) {
        wx.showToast({ title: this.errorText(res && res.msg), icon: 'none' })
        this.setData({ [`products[${productIndex}].skus[${skuIndex}].savingBatch`]: false })
        return
      }
      wx.showToast({ title: '档期已保存' })
      this.setData({ [`products[${productIndex}].skus[${skuIndex}].savingBatch`]: false })
    } catch (err) {
      wx.showToast({ title: '保存失败', icon: 'none' })
      this.setData({ [`products[${productIndex}].skus[${skuIndex}].savingBatch`]: false })
    }
  },

  errorText(msg) {
    const map = {
      ADMIN_KEY_NOT_CONFIGURED: '未配置运营密钥',
      NO_PERMISSION: '运营密钥不正确',
      BAD_PARAMS: '参数不完整',
      BAD_AMOUNT: '金额格式错误',
      REASON_REQUIRED: '请填写原因',
      CARD_ID_REQUIRED: '礼品卡缺失',
      CARD_NOT_FOUND: '礼品卡不存在',
      CARD_NOT_REFUNDABLE: '礼品卡不可退',
      REFUND_GT_BALANCE: '退款金额不能超过余额',
      WECHAT_REFUND_NOT_CONFIGURED: '微信退款未配置',
      STOCK_LT_CLAIMED: '库存不能小于已领取数',
      SPU_ID_REQUIRED: '商品缺失',
      SKU_ID_REQUIRED: '规格缺失',
      BATCH_ID_REQUIRED: '档期缺失',
      ORDER_NOT_FOUND: '订单不存在',
      ORDER_NOT_PAID: '订单不是待发货',
      ORDER_NOT_PENDING: '订单不是待付款',
      AFTERSALE_NOT_FOUND: '售后记录不存在',
      BAD_REFUND_AMOUNT: '赔付金额格式错误',
      REFUND_AMOUNT_TOO_HIGH: '赔付金额不能超过实付',
      LOGISTICS_NOT_FOUND: '物流单不存在',
      UNKNOWN_ACTION: '操作不存在'
    }
    return map[msg] || '操作失败'
  }
})
