// 环境配置：请把 envId 替换为你自己的云开发环境 ID（云开发控制台可查）
module.exports = {
  envId: 'cloud1-d8g8virdbc88d96a0', // 云开发环境 ID
  brand: '真正鲜',
  slogan: '大连樱桃 · 真正鲜',
  subscribeTemplates: {
    // 微信公众平台配置「订单发货通知」类订阅消息模板后填入模板 ID。
    shipping: ''
  },
  support: {
    serviceHours: '09:00-21:00',
    phone: '',
    wechat: '',
    promise: '坏果包赔申请提交后，客服会按订单、图片和说明记录处理结果。'
  },
  // 仅用于云开发测试环境：订单详情展示“开发标记已付款”入口。
  // 生产发布必须保持 false，并关闭 pay 云函数 ENABLE_DEV_PAY。
  enableDevPay: false
}
