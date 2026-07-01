# 真正鲜 · 大连樱桃自营小程序

> **大连樱桃 · 真正鲜** — 单商家自营 · 产地直发 · 全国冷链 · 坏果包赔

一款面向「真正鲜」品牌的大连樱桃自营售卖微信小程序系统。技术栈：**微信原生小程序 + 微信云开发（腾讯 CloudBase / Serverless）**。

樱桃是**强季节性、强损耗、按分级定价**的高价生鲜，本系统围绕「品种 × 分级（果径）× 包装」的商品模型、预售档期、全国冷链履约、坏果包赔与会员/礼品卡复购展开设计。

## 当前阶段目标（2026-06-02 调整）

当前已进入大连露地樱桃销售窗口（约 5 月中至 7 月初）。项目优先级从「完整商城能力一次性规划」收敛为：

> **先上线现货直购 MVP，确保能真实收款、扣库存、发货和处理基础售后。**

已在成交闭环基础上补齐购物车、多商品结算、预售定金/尾款、优惠券领取/抵扣/运营维护、会员等级/积分、评价晒单、提货权礼品卡、面额储值卡购买/微信赠送/退卡/抵扣与礼品卡流水和基础对账、客服入口、小程序内运营台、数据看板、售后赔付指标、人工物流轨迹、操作日志和首页内容装修。完整管理后台 SPA、第三方物流同步和真实退款能力仍后置，不阻塞当季现货售卖。

当前本机已安装微信开发者工具 CLI，可通过命令行打开、预览和生成小程序二维码，后续 LLM 开发时应优先使用 CLI 做基础运行验证，再配合真机扫码确认支付、云函数和云数据库链路。

---

## 📁 目录结构

```
daliancherry/
├── README.md               # 本文件
├── docs/                   # 设计文档（需求/角色/功能/架构/数据模型/路线图）
├── miniprogram/            # C 端：微信原生小程序
│   ├── app.js / app.json   # 小程序入口与全局配置
│   ├── pages/              # 页面（首页 / 商品详情 / 订单 / 售后 / 我的 …）
│   │   └── admin/          # 简易运营入口（数据看板 / 发货 / 售后 / 商品维护）
│   ├── utils/              # 云调用封装、工具函数
│   └── config.js           # 环境配置（云环境 ID 等）
├── cloudfunctions/         # 后端：云函数（按业务模块拆分）
│   ├── login/              # 登录 / 用户 upsert
│   ├── address/            # 收货地址管理
│   ├── cart/               # 购物车管理
│   ├── coupon/             # 优惠券领取与下单抵扣
│   ├── shipping/           # 冷链运费试算与模板读取
│   ├── content/            # 首页装修 / Banner / 内容文章
│   ├── settings/           # 系统配置 / 客服与售后说明
│   ├── member/             # 会员等级 / 积分 / 流水
│   ├── giftcard/           # 礼品卡发放 / 绑定 / 提货核销 / 储值卡余额
│   ├── dashboard/          # 运营数据看板聚合
│   ├── adminLog/           # 运营操作日志查询
│   ├── product/            # 商品列表 / 详情
│   ├── createOrder/        # 下单（含原子扣减库存，防超卖）
│   ├── pay/                # 支付发起 / 回调占位
│   ├── order/              # 订单列表 / 详情
│   ├── orderMaintenance/   # 订单维护：超时未支付取消
│   ├── cancelOrder/        # 取消待付款订单并回补库存
│   ├── shipOrder/          # 最小发货入口
│   ├── logistics/          # 物流轨迹查询 / 运营维护
│   ├── aftersale/          # 坏果包赔申请 / 处理记录
│   └── review/             # 评价晒单 / 商品评价展示 / 运营审核
└── database/               # 云数据库集合 schema 与种子数据
    ├── schema/             # 各集合字段说明
    └── seed/               # 大连樱桃品种 / 商品 / SKU 种子数据
```

## 🚀 快速开始

> 前置：注册微信小程序、开通**云开发**环境，安装[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。

1. **配置云环境**：在 `miniprogram/config.js` 填入你的云环境 ID（`envId`）。
2. **导入小程序**：微信开发者工具 → 导入项目，目录选择仓库根目录，AppID 填你自己的。
3. **部署云函数**：右键 `cloudfunctions/` 下各函数 → 「上传并部署：云端安装依赖」；或按 `cloudfunctions/README.md` 使用微信开发者工具 CLI 一次性部署全部函数。
4. **初始化数据库**：可运行 `node scripts/import-seed-to-cloudbase.js --env-id cloud1-d8g8virdbc88d96a0` 导入 `database/seed/` 种子数据（含商品、SKU、预售档期和优惠券模板）；也可在云开发控制台按 `database/schema/` 建集合后手动导入。
5. **运行**：编译预览，首页应显示樱桃商品列表、Banner 和产地/挑选文章，进入详情可选「分级 × 包装」，可立即购买或加入购物车多商品结算。用户可在「我的 → 收货地址」维护地址，在「我的 → 优惠券」领券，在「我的 → 会员中心」查看等级、积分和积分流水，在「我的 → 礼品卡」购买面额储值卡、生成微信赠送卡片或复制卡号卡密赠予他人、绑定提货权卡并核销成待发货订单，也可绑定面额储值卡并在普通下单时抵扣余额、查看最近礼品卡流水；「我的 → 联系客服」提供微信客服、电话/微信配置入口和售后记录入口。下单时会优先读取默认地址，并按 `shipping_templates` 试算冷链运费，预售定金档期会先付定金、定金已付后在订单详情支付尾款，尾款完成后进入待发货；非定金订单可选择可用优惠券和礼品卡抵扣，等级会员自动使用 SKU 会员价和更低包邮门槛。微信支付需完成云支付商户配置；未配置时订单会停留在待付款或待付尾款，可在订单详情继续处理，未付款订单可取消并回补库存、释放优惠券/礼品卡余额；储值卡购买订单支付成功后会自动发卡，未支付取消或超时会停用待支付卡；运营台看板可批量清理 30 分钟前未付款订单并自动回补库存/优惠券/礼品卡余额，待发货订单页支持单票录入或粘贴表格批量发货，优惠券页可维护满减券名称、门槛、金额、库存、有效期和上下架，礼品卡页可发卡、查看卡片和流水、执行手工退卡并查看基础对账汇总。当前测试环境可打开 `miniprogram/config.js` 的 `enableDevPay`，并在 `pay` 云函数配置 `ENABLE_DEV_PAY=true`，通过订单详情的开发按钮把订单推进到已付定金、待发货或完成电子储值卡发卡，便于调试发货、积分和售后链路；订单完成后可评价晒单，商品详情展示已通过评价。配置 `subscribeTemplates.shipping` 与 `shipOrder` 云函数 `SHIP_SUBSCRIBE_TEMPLATE_ID` 后，用户授权过的订单发货时会尝试发送微信订阅消息。当前测试环境已给运营函数配置 `ADMIN_KEY`，本机密钥保存在 `.env.local`；在「我的 → 运营入口」输入该密钥即可查看数据看板，并处理待发货订单、待尾款订单、物流轨迹、售后申请、评价审核、优惠券模板、礼品卡发放、礼品卡退卡/对账、内容装修、商品/SKU/库存维护和操作日志追踪。

### 命令行运行/预览

当前 macOS 环境的微信开发者工具 CLI 路径：

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli
```

后续 LLM 可在仓库根目录使用以下命令打开项目或生成预览二维码：

```bash
MP_IDE_PORT=$(find "$HOME/Library/Application Support/微信开发者工具" -name .cli -maxdepth 4 -print -quit | xargs cat)
MP_IDE_PORT=${MP_IDE_PORT:-9420}

/Applications/wechatwebdevtools.app/Contents/MacOS/cli open \
  --project /Users/derrick/Desktop/cdxProject/daliancherry \
  --port "$MP_IDE_PORT"

/Applications/wechatwebdevtools.app/Contents/MacOS/cli preview \
  --project /Users/derrick/Desktop/cdxProject/daliancherry \
  --qr-format image \
  --qr-output /private/tmp/daliancherry-preview.png \
  --port "$MP_IDE_PORT"
```

若 CLI 提示未登录或端口不可用，先打开微信开发者工具完成登录/授权，并在「设置 → 安全设置」开启「服务端口」；必要时再更换 `--port`。真机支付、云支付回调和云数据库权限仍需扫码预览后在真实小程序环境验证。生产发布前必须关闭 `enableDevPay`，并移除 `pay` 云函数的 `ENABLE_DEV_PAY`。

### 本地检查

```bash
node scripts/check-project.js
```

该脚本会检查云函数、小程序页面/工具 JS 语法，并解析 `app.json`、`project.config.json` 与 `database/seed/*.json` 的 JSONL 种子数据。小程序 WXML/WXSS 编译仍以微信开发者工具 CLI `preview` 为准。

详见 [`docs/06-实现路线图.md`](./docs/06-实现路线图.md) 的 Phase 0 / Phase 1A-1C、Phase 3 与 Phase 4 当前进展。

## 🧭 设计文档

| 文档 | 内容 |
|---|---|
| [01 需求与品类调研](./docs/01-需求与品类调研.md) | 背景、樱桃品类特性、竞品现状、关键决策 |
| [02 用户角色与权限](./docs/02-用户角色与权限.md) | C 端 / 管理端角色区分与 RBAC 权限矩阵 |
| [03 功能设计](./docs/03-功能设计.md) | 商品分级模型、预售、交易、会员、礼品卡、履约、售后 |
| [04 架构设计](./docs/04-架构设计.md) | 总体架构、云开发后端、第三方对接、技术难点 |
| [05 数据模型](./docs/05-数据模型.md) | 云数据库集合与字段定义 |
| [06 实现路线图](./docs/06-实现路线图.md) | 2026-06-02 调整版路线图：先现货直购 MVP，再扩展预售/运营/送礼 |
