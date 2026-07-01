const { call } = require('../../../utils/cloud.js')
const { formatPrice, formatDate } = require('../../../utils/util.js')

Page({
  data: {
    loading: true,
    user: null,
    level: null,
    nextLevel: null,
    levels: [],
    logs: [],
    paidText: '0.00',
    remainText: '0.00',
    progressPercent: 0
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const profile = await call('member', { action: 'profile' })
      if (!profile || !profile.ok) {
        wx.showToast({ title: this.errorText(profile && profile.msg), icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const logsRes = await call('member', { action: 'pointsLogs' })
      const user = profile.user || {}
      const level = profile.level || {}
      const nextLevel = profile.nextLevel || null
      const paidAmountFen = user.paidAmountFen || 0
      const progressBase = nextLevel ? Math.max(1, nextLevel.thresholdFen - level.thresholdFen) : 1
      const progressValue = nextLevel ? Math.max(0, paidAmountFen - level.thresholdFen) : progressBase

      this.setData({
        loading: false,
        user,
        level,
        nextLevel,
        levels: (profile.levels || []).map(item => ({
          ...item,
          thresholdText: formatPrice(item.thresholdFen || 0)
        })),
        logs: (logsRes && logsRes.ok ? logsRes.list || [] : []).map(item => ({
          ...item,
          changeText: item.change > 0 ? `+${item.change}` : String(item.change || 0),
          createdText: formatDate(item.createdAt)
        })),
        paidText: formatPrice(paidAmountFen),
        remainText: formatPrice(profile.remainFen || 0),
        progressPercent: Math.min(100, Math.round((progressValue / progressBase) * 100))
      })
    } catch (e) {
      wx.showToast({ title: '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  errorText(msg) {
    const map = {
      NOT_LOGIN: '请先登录',
      USER_NOT_FOUND: '请先登录'
    }
    return map[msg] || '加载失败'
  }
})
