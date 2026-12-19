<div align="center">

<img src="docs/images/banner.webp" alt="LG-TV-devmode-autoreset" width="100%">

# LG TV 开发者模式 —— 自动续期

按计划为未 root 的 LG webOS 电视续期开发者模式会话的 Cloudflare Worker。

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![LG webOS](https://img.shields.io/badge/LG-webOS-A50034?logo=lg&logoColor=white)](https://webostv.developer.lge.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

🇷🇺 [Русский](README.md) · 🇬🇧 [English](README.en.md) · 🇨🇳 **中文**

</div>

---

LG 开发者模式只在有限时间内有效。会话时间用完后，电视重启时会关闭开发者模式，并删除在该模式下安装的应用
（[LG 文档](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)）。
Worker 每周为所有电视发送一次与 Developer Mode 应用中 *Extend* 按钮相同的请求。

## 工作原理

- **按计划（Cron）** —— 对每个 `TOKEN_TV*` 变量发送
  `GET https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=<token>`，所有电视并行，超时 15 秒。
- **成功** —— HTTP 2xx 且响应中 `"result": "success"`。任一失败或没有配置任何令牌时，本次 Cron 运行失败，
  并显示在 Worker 指标中。
- **日志** —— 每台电视记录：变量名、HTTP 状态、错误类别（`lg_rejected`、`invalid_json`、`timeout`、`network`）。
  令牌和响应文本不会写入日志。
- **对 Worker 的 HTTP 请求**只返回配置情况，不执行续期：

  ```json
  { "ok": true, "configured_tvs": 3, "reset_performed": false }
  ```

## 准备工作

1. **电视上的开发者模式** —— LG Content Store 中的 *Developer Mode* 应用和
   [LG Developer](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app) 账户。
2. **每台电视的会话令牌：**
   - [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) 的终端：`cat /var/luna/preferences/devmode_enabled`；
   - [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-introduction)，其中 `tv` 是 `ares-setup-device` 中的设备名：
     `ares-novacom --device tv --run "cat /var/luna/preferences/devmode_enabled"`。
3. **用于安装的应用** —— 可选：
   - [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) —— 在未 root 的电视上安装 `.ipk`；
   - [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) —— 非官方 webOS 应用商店；
   - 社区应用目录 —— [webosbrew.org](https://www.webosbrew.org/)。

## 部署

### 1. Cloudflare 控制台

1. *Workers & Pages → Create* → *Hello World* → 名称 `lg-tv-devmode-reset` → *Deploy*。
2. *Edit code* → 粘贴 [`worker.js`](worker.js) → *Deploy*。
3. *Settings → Variables and Secrets* → 每台电视一个 secret：`TOKEN_TV1`、`TOKEN_TV2`……（类型 **Secret**）。
4. *Settings → Triggers → Cron Triggers* → *Add* → 例如 `1 21 * * sun`（周日 21:01 UTC）。

从 Git 部署会覆盖在控制台中所做的修改。

### 2. Wrangler

需要 Node.js 22.19+。在 [`wrangler.toml`](wrangler.toml) 中填写自己的 `account_id`，或删除该行。

```bash
git clone https://github.com/a-demidenko/LG-TV-devmode-autoreset.git
cd LG-TV-devmode-autoreset
npm ci
npx wrangler login
npx wrangler secret put TOKEN_TV1      # 每台电视各执行一次
npx wrangler deploy                    # Cron 取自 wrangler.toml
```

### 3. GitHub Actions

push 到 `main` 且 `worker.js`、`wrangler.toml`、`package.json` 或 `package-lock.json` 有改动时，
[`deploy.yml`](.github/workflows/deploy.yml) 运行测试和 `wrangler deploy`。需要仓库 secret `CLOUDFLARE_API_TOKEN`
（令牌模板 **Edit Cloudflare Workers**）。手动运行：*Actions → Run workflow*，仅限 `main`。`TOKEN_TV*` secret 只需在 Cloudflare
中设置一次，部署时会保留。

## 检查

- 测试（不联网，`fetch` 被模拟）：`npm test`。
- 打开 Worker 地址 —— `configured_tvs` 等于电视数量。
- 续期结果 —— Cron 运行后查看 *Workers & Pages → lg-tv-devmode-reset → Observability → Logs*。

## 限制

- 非官方方法：webOS Dev Manager 发送相同的请求，但 LG 可能不经通知更改它。
- 开发者模式需要在电视上手动开启；Worker 只为正在运行的会话续期。
- 重新开启开发者模式后，令牌可能改变 —— 请更新 secret。

## 许可证

[MIT](LICENSE)
