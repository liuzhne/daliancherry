# 集合 Schema（核心集合）

> 文档型库不强制 schema，下表为约定。金额一律用「分」整数。完整集合清单见 [`docs/05-数据模型.md`](../../docs/05-数据模型.md)。

## categories（品种分类，C 端只读）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 分类 ID |
| name | string | 品种名（美早/黑珍珠…） |
| sort | int | 排序 |
| type | string | 通用/温室/露地 |
| icon | string | 图标云存储路径 |

## products（商品 SPU，C 端只读）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | SPU ID |
| title | string | 商品标题 |
| variety | string | 品种 |
| origin | string | 产地/园区 |
| isGreenhouse | bool | 是否温室大棚 |
| isPresale | bool | 是否预售 |
| onSale | bool | 是否上架 |
| cover | string | 主图（云存储 fileID，空则前端占位） |
| minPriceFen | int | 起价（分，列表展示用，冗余字段） |
| tags | array | 卖点标签 |
| sales | int | 销量 |
| detail | string | 详情文案 |

**索引**：`onSale`、`isPresale`

## banners（首页 Banner）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | Banner ID |
| title | string | 主标题 |
| subtitle | string | 副标题 |
| image | string | 图片路径，可用小程序本地资源或云存储 fileID |
| linkType | string | none/product/article |
| linkValue | string | 商品 SPU ID 或文章 ID |
| sort | int | 排序 |
| status | string | active/hidden |
| updatedAt | date | 更新时间 |

**索引**：`status`、`sort`

## articles（内容文章）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 文章 ID |
| title | string | 标题 |
| summary | string | 摘要 |
| cover | string | 封面图片路径 |
| category | string | 分类，如产地故事/挑选科普/送礼指南 |
| content | string | 正文，按段落展示 |
| sort | int | 排序 |
| status | string | active/hidden |
| updatedAt | date | 更新时间 |

**索引**：`status`、`sort`

## settings（系统配置）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 配置 ID，如 support |
| key | string | 配置键 |
| value | object | 配置值 |
| public | bool | 是否可通过 C 端公开接口读取 |
| updatedAt | date | 更新时间 |

### support.value
| 字段 | 类型 | 说明 |
|---|---|---|
| serviceHours | string | 客服服务时间 |
| phone | string | 客服电话，可为空 |
| wechat | string | 客服微信号，可为空 |
| promise | string | 售后/坏果包赔说明 |

**索引**：`key`、`public`

## skus（商品 SKU，C 端只读）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | SKU ID |
| spuId | string | 所属 SPU |
| grade | string | 分级 J/JJ/JJJ/JJJJ |
| gradeMm | string | 果径区间，如 30-32mm |
| pack | string | 包装，如「5斤礼盒」 |
| weight | string | 重量 |
| isGift | bool | 是否礼盒 |
| priceFen | int | 售价（分） |
| marketPriceFen | int | 划线价（分） |
| memberPriceFen | int | 会员价（分） |
| stock | int | **现货库存**（预售看 batch.quotaStock） |
| batchId | string\|null | 预售档期 ID，现货为 null |
| limitPerUser | int | 限购数，0 不限 |

**索引**：`spuId`、`batchId`

## presale_batches（预售档期）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 档期 ID |
| spuId | string | 所属 SPU |
| wave | string | 波次（首批/二批） |
| shipStart / shipEnd | string | 预计发货起止日 |
| quotaStock | int | **预售名额库存**（原子扣减） |
| payType | string | 定金/全款 |
| depositRate / depositFen | number/int | 定金比例或每件定金金额，`payType=定金` 时使用 |
| status | string | active/closed |

## addresses（收货地址，仅创建者可读写；也可写走云函数）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 地址 ID |
| userId | string | 用户 openid |
| name | string | 收货人 |
| phone | string | 手机号 |
| province / city / district | string | 省市区 |
| detail | string | 详细地址 |
| isDefault | bool | 是否默认地址 |
| createdAt / updatedAt | date | 创建/更新时间 |

**索引**：`userId`、`isDefault`

## cart_items（购物车，仅创建者可读写；也可写走云函数）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 购物车项 ID |
| userId | string | 用户 openid |
| skuId | string | SKU ID |
| qty | int | 数量 |
| createdAt / updatedAt | date | 创建/更新时间 |

**索引**：`userId`、`skuId`

## coupons（优惠券模板）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 券模板 ID |
| title | string | 券名称 |
| type | string | amount（满减） |
| thresholdFen | int | 使用门槛（分） |
| amountFen | int | 抵扣金额（分） |
| scope | string | 适用范围，当前先支持 all |
| status | string | active/closed |
| validFrom / validTo | string | 有效日期 YYYY-MM-DD |
| totalStock / claimedCount | int | 发放总量 / 已领取量 |
| createdAt / updatedAt | date | 创建/更新时间，运营保存时更新 `updatedAt` |

**索引**：`status`、`validFrom`、`validTo`

## shipping_templates（运费模板）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 模板 ID |
| name | string | 模板名称 |
| status | string | active/disabled |
| sort | int | 多模板时优先级，越小越优先 |
| rules | array | 地区规则列表 |
| rules[].name | string | 规则名称 |
| rules[].regions | array | 省市匹配词，`*` 表示默认规则 |
| rules[].firstWeightJin / firstFeeFen | number/int | 首重斤数 / 首重费用（分） |
| rules[].extraWeightJin / extraFeeFen | number/int | 续重斤数 / 续重费用（分） |
| rules[].remoteSurchargeFen | int | 偏远地区附加费（分） |
| rules[].freeThresholdFen | int | 普通用户包邮门槛（分） |
| rules[].memberFreeThresholdFen | object | 会员等级包邮门槛，如 `{silver,gold,black}` |

**索引**：`status`、`sort`

## user_coupons（用户优惠券）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 用户券 ID |
| userId | string | 用户 openid |
| couponId | string | 券模板 ID |
| status | string | unused/used/expired |
| claimedAt / usedAt | date | 领取/使用时间 |
| usedOrderId | string | 使用订单号 |

**索引**：`userId`、`couponId`、`status`

## orders（订单，仅创建者可读；写走云函数）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 订单号 |
| userId | string | 下单用户 openid |
| items | array | `[{skuId, qty, snapshot, priceFen}]` |
| amountFen | int | 商品总额 |
| freightFen | int | 运费 |
| discountFen | int | 优惠 |
| payAmountFen | int | 实付 |
| userCouponId | string\|null | 使用的用户券 ID |
| couponSnapshot | object\|null | 下单时的优惠券模板快照 |
| giftcardId / giftcardNo | string\|null | 礼品卡提货订单来源或储值卡抵扣来源 |
| giftcardType | string | balance/sku_right，普通订单储值卡抵扣为 balance |
| giftcardDeductFen | int | 礼品卡抵扣金额 |
| giftcardSnapshot | object\|null | 储值卡抵扣快照 |
| addressSnapshot | object | 收货地址快照 |
| type | string | presale/stock/mixed/giftcard/giftcard_purchase |
| batchId | string\|null | 预售档期 |
| status | string | pending/deposit_paid/paid/shipped/done/aftersale/refunded/canceled |
| presalePaymentMode | string | deposit/full，预售定金或全款 |
| paymentStage / finalStatus | string | deposit/final/done 与 unpaid/paid/not_required |
| totalDueFen | int | 商品、运费、优惠和礼品卡抵扣后的订单总应付 |
| depositAmountFen / depositPaidFen | int | 定金应付 / 已付 |
| finalPayAmountFen / finalPaidFen | int | 尾款应付 / 已付 |
| giftMessage | string | 送礼留言 |
| canceledAt / canceledBy / cancelReason | date/string/string | 取消时间 / 取消来源 / 原因，如 timeout_unpaid |
| createdAt / updatedAt | date | 下单/更新时间 |

**索引**：`userId`、`status`、`createdAt`

## refunds（退款 / 赔付流水）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | `refund_${aftersaleId}`，同一售后单幂等写一条 |
| refundNo | string | 退款流水号 |
| orderId | string | 关联订单号 |
| aftersaleId | string | 关联售后单 |
| userId | string | 用户 openid |
| amountFen | int | 退款/赔付金额（分） |
| method | string | manual/wechat/coupon/reship |
| reason | string | 退款原因或处理结果 |
| status | string | pending/succeeded/failed |
| source | string | aftersale/order/giftcard 等来源 |
| operator | string | 操作人标识，当前为 admin |
| orderPayAmountFen | int | 原订单实付金额快照 |
| giftcardId / cardNo | string | 礼品卡退卡时关联卡片，可为空 |
| createdAt / updatedAt | date | 创建/更新时间 |

**索引**：`orderId`、`aftersaleId`、`userId`、`status`

## aftersales（坏果包赔，仅创建者可读；写走云函数）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 售后单 ID |
| orderId | string | 关联订单号 |
| userId | string | 申请用户 openid |
| type | string | bad_fruit/other |
| reason | string | 用户说明 |
| proofImages | array | 举证图片 fileID |
| proofSecurity | object | 图片安全审核结果；测试环境可为 skipped |
| status | string | pending/approved/rejected/reshipping/paid |
| result | string | 运营处理说明 |
| refundNo / refundAmountFen | string/int | 赔付流水号 / 金额（已赔付时） |
| refundSnapshot | object | 赔付快照，含金额、方式、状态文案 |
| createdAt / updatedAt | date | 创建/更新时间 |

**索引**：`userId`、`orderId`、`status`

## member_levels（会员等级）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 等级文档 ID |
| level | string | normal/silver/gold/black |
| name | string | 等级名称 |
| thresholdFen | int | 累计消费门槛（分） |
| benefits | array | 等级权益文案 |
| sort | int | 排序 |

## points_logs（积分流水）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 流水 ID |
| userId | string | 用户 openid |
| orderId | string | 来源订单号 |
| change | int | 积分变动 |
| type | string | earn/spend/adjust |
| source | string | wechat/dev/manual 等来源 |
| remark | string | 说明 |
| createdAt | date | 创建时间 |

**索引**：`userId`、`orderId`、`createdAt`

## reviews（评价晒单）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 评价 ID |
| orderId | string | 来源订单号 |
| skuId / spuId | string | 评价商品规格 / 商品 |
| userId | string | 用户 openid |
| rating | int | 评分 1-5 |
| content | string | 评价内容 |
| images | array | 晒单图片 fileID |
| auditStatus | string | pending/approved/rejected |
| auditNote | string | 运营审核备注 |
| security | object | 文本/图片安全审核结果 |
| itemSnapshot | object | 下单时商品快照 |
| createdAt / updatedAt | date | 创建/更新时间 |

**索引**：`spuId`、`userId`、`orderId`、`auditStatus`

## giftcards（礼品卡）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 礼品卡 ID |
| cardNo | string | 卡号 |
| secretHash | string | 卡密哈希，不保存明文卡密 |
| secretCipher | string | 用户购买卡的加密卡密，便于买家支付后查看并赠予 |
| type | string | sku_right/balance |
| status | string | pending_payment/active/redeemed/disabled/expired/refunded/refund_pending |
| buyerId / ownerId | string | 购买人 / 绑定人 |
| purchaseSource / purchaseOrderId | string | user_purchase/admin_issue / 购买订单号 |
| title | string | 卡面名称 |
| skuId / qty | string/int | 提货权规格与数量 |
| skuSnapshot | object | 发卡时商品快照 |
| balanceFen / initialBalanceFen | int | 面额卡当前余额 / 初始面额，提货权卡为 0 |
| redeemedOrderId | string | 核销生成的订单 |
| shareId / shareClaimedAt | string/date | 微信赠送卡片领取记录，可为空 |
| refundNo / refundAmountFen | string/int | 退卡退款流水号 / 金额 |
| refundMethod / refundReason | string | 退卡方式 manual/wechat / 原因 |
| refundedAt | date | 退卡时间 |
| redeemLogs | array | 核销记录 |
| expiresAt | string | 有效期 YYYY-MM-DD |
| createdAt / updatedAt | date | 创建/更新时间 |

**索引**：`cardNo`、`ownerId`、`status`

## giftcard_shares（礼品卡微信赠送领取码）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | `gcs_` + token 哈希前缀，不保存原始领取 token |
| giftcardId | string | 关联礼品卡 ID |
| cardNo | string | 卡号，不含卡密 |
| buyerId | string | 送礼人 openid |
| status | string | active/claimed/expired |
| expiresAtMs | number | 领取码过期时间戳，当前默认 7 天 |
| claimedBy | string | 收礼人 openid |
| claimedAt | date | 领取时间 |
| createdAt / updatedAt | date | 创建/更新时间 |

**索引**：`giftcardId`、`buyerId`、`status`、`expiresAtMs`

## giftcard_logs（礼品卡流水）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 流水 ID |
| giftcardId | string | 关联礼品卡 ID |
| cardNo | string | 卡号，不含卡密 |
| userId | string | 绑定/核销/抵扣用户 openid，可为空 |
| orderId | string | 关联订单号，可为空 |
| type | string | issue/purchase_issue/bind/share_create/share_claim/redeem/refund/refund_pending/order_deduct/order_cancel_return/order_timeout_return |
| cardType | string | sku_right/balance |
| amountFen | int | 本次提货核销、抵扣或返还金额，单位分 |
| balanceAfterFen | int | 储值卡变动后余额，提货权卡为 0 |
| qty | int | 提货权数量，储值卡为 0 |
| operator | string | admin/user/system |
| source | string | mini_admin/mini_user/createOrder/cancelOrder/orderMaintenance |
| remark | string | 流水说明 |
| createdAt | date | 创建时间 |

**索引**：`giftcardId`、`userId`、`orderId`、`type`、`createdAt`

## logistics（物流）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | `logi_${orderId}` |
| orderId | string | 关联订单号 |
| company | string | 快递公司 |
| waybillNo | string | 运单号 |
| traces | array | 物流轨迹列表 |
| traces[].time | string | 轨迹时间，`YYYY-MM-DD HH:mm` |
| traces[].content | string | 轨迹内容 |
| traces[].location | string | 地点 |
| traces[].source | string | shipOrder/manual/provider |
| shippedAt / updatedAt | date | 发货/更新时间 |

**索引**：`orderId`、`waybillNo`

## admin_logs（运营操作日志）
| 字段 | 类型 | 说明 |
|---|---|---|
| _id | string | 日志 ID |
| action | string | 操作类型，如 order.ship / aftersale.update / sku.update |
| targetType | string | 目标类型，如 order / aftersale / sku / banner |
| targetId | string | 目标对象 ID |
| detail | object | 操作摘要，不保存运营密钥或卡密明文 |
| operator | string | 操作人标识，当前为 admin |
| source | string | 来源，当前为 mini_admin |
| createdAt | date | 创建时间 |

**索引**：`createdAt`、`action`、`targetType`
