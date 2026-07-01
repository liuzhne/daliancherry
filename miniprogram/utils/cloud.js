// 云函数调用封装：统一返回 result，便于 await
function call(name, data = {}) {
  return wx.cloud
    .callFunction({ name, data })
    .then(res => res.result)
}

module.exports = { call }
