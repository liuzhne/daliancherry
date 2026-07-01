# 云函数（后端）

按业务模块拆分。当前已先落地当季现货 MVP 的交易、取消回补、最小发货和基础售后函数，后续按 [`docs/06-实现路线图.md`](../docs/06-实现路线图.md) 扩展（presale / giftcard / logistics / admin）。

| 函数 | 职责 | 关键点 |
|---|---|---|
| `login` | 静默登录，按 openid upsert 用户 | 取 `getWXContext().OPENID` |
| `address` | 收货地址列表 / 新增编辑 / 默认地址 / 删除 | 用户只能管理自己的地址；订单保存地址快照 |
| `cart` | 购物车列表 / 添加 / 改数量 / 移除 / 清空 | 用户只能管理自己的购物车；列表返回商品/SKU 快照 |
| `coupon` | 优惠券模板运营维护 / 领取 / 我的券 / 下单可用券 | C 端领券与下单可用券；运营端 `adminList/adminSave` 需 `ADMIN_KEY`；`createOrder` 事务内二次校验并锁定用户券 |
| `shipping` | 冷链运费试算 | 读取 `shipping_templates`，按地区、重量、偏远加价和会员包邮门槛计算 |
| `content` | 首页装修 / 内容文章 | 首页读取 Banner 和文章；运营通过 `ADMIN_KEY` 维护上下架、排序和正文 |
| `settings` | 系统配置 / 客服与售后说明 | C 端公开读取客服设置；运营通过 `ADMIN_KEY` 维护服务时间、联系方式和售后说明 |
| `member` | 会员等级 / 积分 / 流水查询 | `profile/pointsLogs`；支付成功后由 `pay` 发放积分和升级等级 |
| `giftcard` | 礼品卡发放 / 购买 / 微信赠送 / 绑定 / 提货核销 / 储值卡余额 / 退卡 / 对账 / 流水查询 | 运营发提货权卡或面额储值卡；用户可购买储值卡、生成微信赠送卡片、绑定后提货或在普通订单抵扣；运营可手工退卡并查看基础对账；关键变动写入 `giftcard_logs` |
| `dashboard` | 运营数据看板聚合 | 通过 `ADMIN_KEY` 汇总订单、售后、评价、礼品卡、库存、会员和优惠券指标 |
| `adminLog` | 运营操作日志查询 | 通过 `ADMIN_KEY` 读取 `admin_logs`，关键运营写操作由业务函数写入 |
| `product` | 商品列表 / 详情（含 SKU、预售档期）；运营商品维护 | C 端 `list/detail`；运营端 `adminList/adminUpdateProduct/adminUpdateSku/adminUpdateBatch` 需 `ADMIN_KEY` |
| `createOrder` | 单商品/购物车多商品下单：校验 + **原子扣减库存** + 建单 | `db.runTransaction` 事务防超卖 |
| `pay` | 发起微信支付 / 预售尾款支付；未配置时返回 `PAY_NOT_CONFIGURED` | 预留云支付统一下单和支付回调幂等更新；测试环境可临时启用 `devMarkPaid/devMarkFinalPaid` |
| `order` | 用户订单列表 / 详情 / 确认收货；运营订单查询 | 用户只能读取自己的订单；`confirmReceipt` 推进 `shipped → done`；`adminList` 需 `ADMIN_KEY` |
| `orderMaintenance` | 订单维护 | 通过 `ADMIN_KEY` 批量取消超时待付款订单，并回补库存/预售名额/优惠券 |
| `cancelOrder` | 取消待付款订单并回补库存 | 仅 `pending` 订单可取消 |
| `shipOrder` | 单票 / 批量发货入口 | `ADMIN_KEY` 保护，回填运单并改为 `shipped`，支持 `batchShip` 汇总成功/失败 |
| `logistics` | 物流轨迹查询 / 运营维护 | 用户读取本人订单轨迹；运营通过 `ADMIN_KEY` 追加人工轨迹 |
| `aftersale` | 坏果包赔申请 / 处理记录 / 人工赔付流水 | 用户创建和查看处理结果；运营通过 `ADMIN_KEY` 更新结果，已赔付时写入 `refunds` |
| `review` | 评价晒单 / 商品评价展示 / 运营审核 | 已完成订单可评价；商品详情展示已通过评价；运营审核需 `ADMIN_KEY` |

## 部署

1. 微信开发者工具中右键对应函数目录 → **上传并部署：云端安装依赖**。
2. 每个函数依赖 `wx-server-sdk`（见各自 `package.json`），云端会自动安装。
3. `cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })` 自动使用当前云环境，无需硬编码 envId。

也可使用微信开发者工具 CLI 一次性部署全部 MVP 云函数：

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli cloud functions deploy \
  --env cloud1-d8g8virdbc88d96a0 \
  --names login address cart coupon shipping content settings member giftcard dashboard adminLog product createOrder pay order orderMaintenance cancelOrder shipOrder logistics aftersale review \
  --remote-npm-install \
  --project /Users/derrick/Desktop/cdxProject/daliancherry \
  --port 58694
```

若首次创建新函数时出现 `当前函数处于Creating状态`，等待十几秒后对失败的函数名重试部署即可。

## 开发期支付调试

真实微信支付未配置前，可在测试云环境临时打开待付款订单标记能力，用来继续验证发货、确认收货和售后：

1. `miniprogram/config.js` 设置 `enableDevPay: true`，订单详情页会显示开发支付按钮。
2. `pay` 云函数环境变量设置 `ENABLE_DEV_PAY=true`，并重新部署 `pay` 函数。预售定金订单可先标记定金已付，再在待尾款状态标记尾款已付。
3. 生产发布前必须关闭 `enableDevPay`，并移除或改回 `ENABLE_DEV_PAY=false`。

## 预售定金

`presale_batches.payType=定金` 时，`createOrder` 只允许同一档期的纯预售商品生成定金订单，暂不叠加优惠券或礼品卡抵扣。订单会记录 `presalePaymentMode=deposit`、`depositAmountFen`、`finalPayAmountFen` 和 `totalDueFen`；定金支付后状态变为 `deposit_paid`，尾款通过 `pay.requestFinal` 或开发调试 `pay.devMarkFinalPaid` 支付完成后才变为 `paid` 待发货。`shipOrder` 仍只处理 `paid` 订单，避免未付尾款订单被误发。

## 运营密钥

最小运营入口依赖 `ADMIN_KEY` 保护。当前测试云环境已给 `dashboard`、`adminLog`、`coupon`、`content`、`settings`、`product`、`order`、`orderMaintenance`、`shipOrder`、`logistics`、`aftersale`、`review`、`giftcard` 配置同一个 `ADMIN_KEY`，本机密钥保存在 `.env.local`。生产环境应使用独立强密钥，并通过 CloudBase 环境变量配置，不要写入仓库。

## 发货订阅消息

前端 `miniprogram/config.js` 的 `subscribeTemplates.shipping` 填入微信公众平台配置的发货通知模板 ID 后，用户可在下单或待发货订单详情页授权通知。云函数 `shipOrder` 需要配置同一个模板 ID 到环境变量 `SHIP_SUBSCRIBE_TEMPLATE_ID`；可选 `MINIPROGRAM_STATE=trial|developer|formal` 控制通知跳转的小程序版本。模板未配置或发送失败不会回滚发货，运营端会在发送失败时给出提示。

## 物流轨迹

`shipOrder` 发货时会创建 `logistics` 文档并写入首条“商家已发货”轨迹。运营台待发货订单既可逐单录入快递和运单号，也可通过 `shipOrder.batchShip` 粘贴 `订单号 快递公司 运单号` 表格批量发货；批量接口会逐单事务处理并返回成功/失败明细。运营台已发货订单可调用 `logistics.adminAppendTrace` 追加时间、地点和轨迹内容；用户订单详情会按时间线展示 `logistics.traces`。当前为人工维护轨迹，后续可在同一集合字段上接快递 100 / 顺丰轨迹同步。

## 售后图片安全

`aftersale` 默认不阻塞坏果举证图提交，记录 `proofSecurity.skipped=true`。生产环境可给 `aftersale` 云函数配置 `ENABLE_IMAGE_SECURITY_CHECK=true`，函数会下载用户上传到云存储的举证图并调用微信 `imgSecCheck`；命中风险时返回 `IMAGE_RISKY`，不创建售后单。

## 售后赔付

运营端把售后状态更新为“已赔付”时必须录入赔付金额。`aftersale.adminUpdate` 会在事务中更新售后单，并按 `refund_${aftersaleId}` 幂等写入 `refunds` 集合，记录 `amountFen`、`method=manual`、原因、订单实付快照和状态。当前先覆盖人工退款/赔付对账；微信退款接口后续接入时可沿用 `refunds.method/status/refundNo` 字段。

## 评价内容安全

`review` 默认允许用户评价后直接展示，便于测试环境调试。生产环境可给 `review` 云函数配置 `ENABLE_REVIEW_SECURITY_CHECK=true`，函数会对评价文本调用 `msgSecCheck`、对晒单图片调用 `imgSecCheck`；命中风险时返回 `TEXT_RISKY` 或 `IMAGE_RISKY`，不创建评价。运营端评价审核同样依赖 `ADMIN_KEY`。

## 会员价与积分

等级会员下单时，`product/detail` 和 `cart/list` 会返回 `effectivePriceFen` 供前端展示，`createOrder` 在服务端再次按当前 `memberLevel` 计算最终单价并保存原价、会员优惠和订单会员等级。支付成功时，`pay` 只在订单 `pending → paid` 的事务路径里发放积分、累计消费、写入 `points_logs`，并按累计消费升级 `memberLevel`，重复支付回调不会重复发放。

## 冷链运费

`shipping.quote` 供订单确认页按收货地区、SKU 重量、商品金额和会员等级试算运费；`createOrder` 会在服务端读取同一个 `shipping_templates` 模板重新计算并落入订单 `freightFen` 与 `shippingQuote`，前端试算结果不作为最终金额依据。默认种子模板覆盖辽宁省内、华北华东、偏远地区和全国默认规则，支持首重/续重、偏远附加费、普通包邮门槛和会员包邮门槛。

## 优惠券

`coupon.list` 返回当前可领取的活动券，`claim/my/available` 覆盖用户领券、我的券和下单可用券。运营台“优惠券”页签通过 `coupon.adminList/adminSave` 维护满减券名称、使用门槛、优惠金额、适用范围、发放库存、有效期和上下架状态，写操作依赖 `ADMIN_KEY`，会校验库存不能小于已领取量，并写入 `admin_logs`。

## 首页装修与内容

`content.home` 给首页返回 `banners` 和 `articles`；Banner 支持跳转商品详情或文章详情，文章详情页通过 `content.articleDetail` 读取。运营台“内容装修”页签通过 `content.adminList/adminSaveBanner/adminSaveArticle` 维护标题、副标题、图片、链接、排序、上下架和文章正文，运营接口依赖 `ADMIN_KEY`。

## 系统配置

`settings.public` 给 C 端返回公开配置，当前包含客服服务时间、电话、微信号和售后说明。运营台“内容装修”页签里的“客服与售后”块通过 `settings.adminList/adminSaveSupport` 读取和保存 `settings.support`，写操作依赖 `ADMIN_KEY`，并写入 `admin_logs`。

## 礼品卡

当前已落地两类卡：提货权卡和面额储值卡。运营在小程序运营台生成卡号/卡密，卡密只返回一次；用户在「我的 → 礼品卡」绑定。用户也可创建储值卡购买订单，订单类型为 `giftcard_purchase`；支付成功后 `pay` 云函数会激活对应 `pending_payment` 礼品卡、写入 `purchase_issue` 流水，并把电子卡订单置为完成。买家可在礼品卡页复制卡号/卡密，或调用 `giftcard.createShare` 生成 7 天有效的微信赠送卡片；分享 URL 只携带一次性 token，云端以 token 哈希写入 `giftcard_shares`，收礼人通过 `giftcard.claimShare` 事务内绑定卡片，避免把卡密暴露在聊天链接中。提货权卡可选择收货地址核销，`giftcard.redeem` 在事务内校验卡状态、扣减库存/预售名额、创建 `type=giftcard` 且 `status=paid` 的 0 元提货订单，并写入 `payments` 的 `source=giftcard` 流水。面额储值卡可在普通订单确认页选择，`createOrder` 在事务内扣减 `balanceFen`、记录 `giftcardDeductFen/giftcardSnapshot`；若全额抵扣则订单直接进入 `paid`，部分抵扣则剩余金额继续走支付。待付款订单取消或超时清理会返还已锁定余额；未支付的储值卡购买订单取消或超时会停用待支付卡。运营端通过 `giftcard.adminList/adminRefund/adminReconcile` 查看卡片、手工退卡并统计发卡面额、剩余余额、订单抵扣、取消返还和退卡金额；退卡会停用卡片、清零储值余额、写入 `refunds`、`giftcard_logs` 和 `admin_logs`，并让未领取的分享码失效。发卡、生成赠送卡片、领取赠送卡片、绑定、提货权核销、储值卡订单抵扣、取消返还、超时返还和退卡会写入 `giftcard_logs`，用户礼品卡列表展示最近流水，运营台通过 `giftcard.adminLogs` 查看最近流水用于基础对账。

## 数据看板

`dashboard` 是只读聚合函数，供小程序内运营台默认页签使用。它会读取最近订单样本并汇总今日订单、收入、待发货、售后待处理、评价待审核、礼品卡核销、优惠券领取、会员等级和低库存 SKU；函数不写业务集合，仍需配置 `ADMIN_KEY` 后才能调用。

## 订单维护

`orderMaintenance.expirePending` 通过 `ADMIN_KEY` 批量扫描 30 分钟前仍为 `pending` 的订单，事务内取消订单、回补现货库存或预售名额，并释放已锁定优惠券。运营台看板提供手动触发入口；云函数也支持 `dryRun=true` 做只读扫描验证。成功执行会写入 `admin_logs`。

## 操作日志

关键运营写操作会在成功变更后尽力写入 `admin_logs`，包括单票/批量发货、追加物流轨迹、售后处理/赔付、评价审核、优惠券模板保存、礼品卡发放/退卡、内容装修保存、商品/SKU/预售档期维护。日志写入失败不回滚主业务。运营台“操作日志”页签通过 `adminLog.list` 查看最近日志，查询接口依赖 `ADMIN_KEY`。

## 防超卖（createOrder 核心）

现货扣 `skus.stock`、预售扣 `presale_batches.quotaStock`，均在 `db.runTransaction` 事务内「先校验后扣减」，库存不足直接抛错回滚。配合 `skus.limitPerUser` 限购。购物车多商品下单会逐项扣减库存；优惠券在下单事务内校验门槛并标记为 `used`；面额储值卡在下单事务内锁定余额并抵扣应付金额；待付款订单取消时由 `cancelOrder` 按订单项回补库存或预售名额，并释放优惠券和礼品卡余额。

## 后续补强

- `pay`：需配置云支付商户参数后启用真实支付；开发期可保持未配置状态，或临时启用 `ENABLE_DEV_PAY=true` 调试后续订单链路
- `giftcard`：提货权卡与面额储值卡发放/购买/微信好友卡片化赠予/绑定/核销/普通下单抵扣、退卡、抵扣返还流水和基础对账已具备；后续补完整财务对账
- `aftersale`：人工赔付流水和可选图片内容安全已具备；后续补微信退款接口、自动赔付规则和完整后台页面
- `logistics`：后续补第三方轨迹查询
- `admin`：后续升级为管理后台 HTTP 入口（RBAC 鉴权）；当前先用小程序内简易运营入口查看数据看板、操作日志，并维护订单单票/批量发货、售后、客服设置、优惠券模板和商品/SKU/库存
