const config = require('./config.js')

App({
  globalData: {
    openid: '',
    userInfo: null
  },
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
      return
    }
    wx.cloud.init({
      env: config.envId,
      traceUser: true
    })
  }
})
