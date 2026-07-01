# 数据库 · 集合与种子数据

云开发使用文档型数据库（NoSQL）。本目录提供集合 schema 说明与可导入的种子数据。

## 金额约定 ⚠️

所有金额字段以 **分（整数）** 存储（如 `priceFen: 13800` 表示 ¥138.00），与微信支付一致、避免浮点误差。前端展示时除以 100，见 `miniprogram/utils/util.js` 的 `formatPrice`。

## 导入步骤

1. 云开发控制台 → 数据库 → 新建集合（集合名见 [`schema/collections.md`](./schema/collections.md)）。
2. 选择集合 → 「导入」→ 上传 `seed/*.json`（**JSON Lines** 格式，每行一条记录）→ 冲突处理选 `insert`。
3. 按 `schema/collections.md` 的「索引」建立索引（如 `skus.spuId`、`orders.userId`）。
4. 设置集合权限：C 端只读集合（products/skus/categories/banners/articles）设为「所有用户可读」；用户私有集合（orders/addresses 等）设为「仅创建者可读写」，敏感写操作一律走云函数。

## 命令行导入

当前仓库提供 CloudBase CLI 导入脚本，可按 `_id` 幂等 upsert 种子数据，重复执行不会生成重复记录：

```bash
node scripts/import-seed-to-cloudbase.js --env-id cloud1-d8g8virdbc88d96a0
```

脚本会导入 `categories`、`products`、`skus`、`presale_batches`、`coupons`、`shipping_templates`、`member_levels`、`banners`、`articles`、`settings`、`admin_logs` 十一个种子集合，并在导入后输出云端 count。随后会用“插入临时初始化文档再删除”的方式初始化运行时集合：`users`、`addresses`、`cart_items`、`orders`、`payments`、`refunds`、`giftcards`、`giftcard_shares`、`giftcard_logs`、`user_coupons`、`points_logs`、`logistics`、`aftersales`、`reviews`，避免云函数首次写入时报集合不存在。若本地普通终端读不到 `tcb` 登录态，需要先执行 `tcb login`，或在 Codex 中以提权方式运行该脚本。

## 种子数据一览

| 文件 | 集合 | 内容 |
|---|---|---|
| `seed/categories.json` | categories | 品种分类：美早/黑珍珠/雷尼/红灯 |
| `seed/products.json` | products | 4 个 SPU：露地美早、温室美早(预售)、雷尼黄樱桃、黑珍珠 |
| `seed/skus.json` | skus | 各 SPU 的「分级×包装」SKU（JJ/JJJ/JJJJ × 3斤/5斤） |
| `seed/presale_batches.json` | presale_batches | 温室美早首批预售档期，默认 20% 定金 |
| `seed/coupons.json` | coupons | 3 张测试满减券：满 128 减 10、满 198 减 20、满 318 减 30 |
| `seed/shipping_templates.json` | shipping_templates | 全国冷链运费模板：地区首重/续重、偏远加价、会员包邮门槛 |
| `seed/member_levels.json` | member_levels | 普通/银卡/金卡/黑卡等级门槛与权益 |
| `seed/banners.json` | banners | 首页轮播 Banner：当季鲜发、礼盒送礼 |
| `seed/articles.json` | articles | 产地故事、挑选科普、送礼指南三篇内容 |
| `seed/settings.json` | settings | 客服联系方式、服务时间和售后说明 |
| `seed/admin_logs.json` | admin_logs | 操作日志集合初始化记录 |
