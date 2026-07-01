const config = require('../config.js')

function getShippingTemplateId() {
  return config.subscribeTemplates && config.subscribeTemplates.shipping
    ? String(config.subscribeTemplates.shipping).trim()
    : ''
}

function canRequestShippingSubscribe() {
  return !!getShippingTemplateId() && !!wx.requestSubscribeMessage
}

function requestShippingSubscribe() {
  const tmplId = getShippingTemplateId()
  if (!tmplId || !wx.requestSubscribeMessage) {
    return Promise.resolve({ skipped: true })
  }
  return new Promise(resolve => {
    wx.requestSubscribeMessage({
      tmplIds: [tmplId],
      success: resolve,
      fail: resolve
    })
  })
}

module.exports = {
  canRequestShippingSubscribe,
  requestShippingSubscribe
}
