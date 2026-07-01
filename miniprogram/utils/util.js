// 金额：分 -> 元字符串（保留两位）
function formatPrice(fen) {
  if (fen == null) return '0.00'
  return (fen / 100).toFixed(2)
}

function formatOrderStatus(status) {
  const map = {
    pending: '待付款',
    deposit_paid: '待付尾款',
    paid: '待发货',
    shipped: '待收货',
    done: '已完成',
    aftersale: '售后中',
    refunded: '已退款',
    canceled: '已取消'
  }
  return map[status] || '未知状态'
}

function formatOrderType(type) {
  const map = {
    stock: '现货订单',
    presale: '预售订单',
    mixed: '混合订单',
    giftcard: '礼品卡提货',
    giftcard_purchase: '储值卡购买'
  }
  return map[type] || '订单'
}

function formatAftersaleStatus(status) {
  const map = {
    pending: '待审核',
    approved: '已通过',
    rejected: '已驳回',
    reshipping: '补发中',
    paid: '已赔付'
  }
  return map[status] || '处理中'
}

function formatAddress(address) {
  if (!address) return ''
  const parts = [
    address.province,
    address.city,
    address.district,
    address.detail
  ].filter(Boolean)
  return parts.join('')
}

function formatDate(value) {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

module.exports = { formatPrice, formatOrderStatus, formatOrderType, formatAftersaleStatus, formatAddress, formatDate }
