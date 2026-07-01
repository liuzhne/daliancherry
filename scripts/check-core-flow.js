#!/usr/bin/env node

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

function parseJson(rel) {
  return JSON.parse(read(rel))
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function includesAll(text, rel, patterns) {
  patterns.forEach(pattern => {
    assert(text.includes(pattern), `${rel} missing ${pattern}`)
  })
}

function main() {
  const app = parseJson('miniprogram/app.json')
  const requiredPages = [
    'pages/product/detail',
    'pages/order/confirm/confirm',
    'pages/order/detail/detail',
    'pages/order/list/list',
    'pages/admin/index/index'
  ]
  requiredPages.forEach(page => {
    assert(app.pages.includes(page), `app.json missing page ${page}`)
  })

  const config = read('miniprogram/config.js')
  includesAll(config, 'miniprogram/config.js', [
    'envId:',
    'enableDevPay: false'
  ])

  const product = read('miniprogram/pages/product/detail.js')
  includesAll(product, 'miniprogram/pages/product/detail.js', [
    "call('product'",
    'buy()',
    '/pages/order/confirm/confirm',
    "call('cart'"
  ])

  const confirm = read('miniprogram/pages/order/confirm/confirm.js')
  includesAll(confirm, 'miniprogram/pages/order/confirm/confirm.js', [
    "call('createOrder'",
    "call('pay'",
    'wx.requestPayment',
    'waitOrderPaid',
    "call('shipping'"
  ])

  const detail = read('miniprogram/pages/order/detail/detail.js')
  includesAll(detail, 'miniprogram/pages/order/detail/detail.js', [
    "call('order'",
    'payAgain()',
    'waitForStatus',
    'confirmReceipt()'
  ])

  const createOrder = read('cloudfunctions/createOrder/index.js')
  includesAll(createOrder, 'cloudfunctions/createOrder/index.js', [
    'db.runTransaction',
    "transaction.collection('skus').doc(skuId).update",
    'stock: _.inc(-qty)',
    "transaction.collection('orders').add",
    'shippingQuote'
  ])

  const pay = read('cloudfunctions/pay/index.js')
  includesAll(pay, 'cloudfunctions/pay/index.js', [
    'cloud.cloudPay.unifiedOrder',
    'paymentCallback',
    'callbackAmountMatches',
    "status: 'paid'",
    "status: 'deposit_paid'"
  ])

  const order = read('cloudfunctions/order/index.js')
  includesAll(order, 'cloudfunctions/order/index.js', [
    'confirmReceipt',
    "status: 'done'",
    'adminList'
  ])

  const ship = read('cloudfunctions/shipOrder/index.js')
  includesAll(ship, 'cloudfunctions/shipOrder/index.js', [
    'checkAdmin',
    "order.status !== 'paid'",
    "status: 'shipped'",
    "transaction.collection('logistics')",
    'batchShip'
  ])

  const cloudbase = parseJson('cloudbaserc.json')
  assert(cloudbase.functionRoot === './cloudfunctions', 'cloudbaserc.json functionRoot must be ./cloudfunctions')
  const fnNames = new Set((cloudbase.functions || []).map(item => item.name))
  ;[
    'login',
    'product',
    'cart',
    'shipping',
    'createOrder',
    'pay',
    'order',
    'cancelOrder',
    'shipOrder',
    'logistics'
  ].forEach(name => {
    assert(fnNames.has(name), `cloudbaserc.json missing function ${name}`)
    assert(fs.existsSync(path.join(ROOT, 'cloudfunctions', name, 'index.js')), `missing cloudfunctions/${name}/index.js`)
    assert(fs.existsSync(path.join(ROOT, 'cloudfunctions', name, 'package.json')), `missing cloudfunctions/${name}/package.json`)
  })

  console.log('ok: core purchase/order/pay/shipping flow checks passed')
}

main()
