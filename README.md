<div align="center">

<img src="docs/images/banner.webp" alt="LG-TV-devmode-autoreset" width="100%">

# LG TV Developer Mode — автопродление

Cloudflare Worker по расписанию продлевает сессию режима разработчика на телевизорах LG webOS без root.

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![LG webOS](https://img.shields.io/badge/LG-webOS-A50034?logo=lg&logoColor=white)](https://webostv.developer.lge.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

🇷🇺 **Русский** · 🇬🇧 [English](README.en.md) · 🇨🇳 [中文](README.zh-CN.md)

</div>

---

Режим разработчика LG включается на ограниченное время. Когда время сессии кончается, после перезагрузки телевизор
выключает режим и удаляет приложения, установленные в нём ([документация LG](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)).
Воркер раз в неделю вызывает тот же запрос, что кнопка *Extend* в приложении Developer Mode, — для всех телевизоров сразу.

## Как работает

- **По расписанию (Cron)** — для каждой переменной `TOKEN_TV*` запрос
  `GET https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=<токен>`, все телевизоры параллельно,
  тайм-аут 15 с.
- **Успех** — HTTP 2xx и в ответе `"result": "success"`. Хоть один отказ или нет ни одного токена — запуск Cron
  завершается ошибкой и виден в метриках воркера.
- **Журнал** — по каждому телевизору: имя переменной, HTTP-статус, категория ошибки (`lg_rejected`, `invalid_json`,
  `timeout`, `network`). Токены и текст ответов в журнал не пишутся.
- **HTTP-запрос к воркеру** только показывает настройку и ничего не продлевает:

  ```json
  { "ok": true, "configured_tvs": 3, "reset_performed": false }
  ```

## Что понадобится

1. **Режим разработчика на телевизоре** — приложение *Developer Mode* из LG Content Store и аккаунт
   [LG Developer](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app).
2. **Токен сессии каждого телевизора.** Способы:
   - терминал в [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop): `cat /var/luna/preferences/devmode_enabled`;
   - [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-introduction), где `tv` — имя устройства из `ares-setup-device`:
     `ares-novacom --device tv --run "cat /var/luna/preferences/devmode_enabled"`.
3. **Приложения для установки** — по желанию:
   - [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) — установка `.ipk` на телевизор без root;
   - [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) — неофициальный каталог приложений для webOS;
   - каталог приложений сообщества — [webosbrew.org](https://www.webosbrew.org/).

## Выкладка

### 1. Панель Cloudflare

1. *Workers & Pages → Create* → *Hello World* → имя `lg-tv-devmode-reset` → *Deploy*.
2. *Edit code* → вставить [`worker.js`](worker.js) → *Deploy*.
3. *Settings → Variables and Secrets* → для каждого телевизора секрет `TOKEN_TV1`, `TOKEN_TV2`, … (тип **Secret**).
4. *Settings → Triggers → Cron Triggers* → *Add* → например `1 21 * * sun` (воскресенье, 21:01 UTC).

Выкладка из Git перезаписывает правки, сделанные в панели.

### 2. Wrangler

Node.js 22.19+. `account_id` в [`wrangler.toml`](wrangler.toml) — свой или удалить строку.

```bash
git clone https://github.com/a-demidenko/LG-TV-devmode-autoreset.git
cd LG-TV-devmode-autoreset
npm ci
npx wrangler login
npx wrangler secret put TOKEN_TV1      # и так для каждого телевизора
npx wrangler deploy                    # Cron берётся из wrangler.toml
```

### 3. GitHub Actions

[`deploy.yml`](.github/workflows/deploy.yml) при push в `main` запускает тесты и `wrangler deploy`, если изменены
`worker.js`, `wrangler.toml`, `package.json` или `package-lock.json`. Нужен секрет репозитория `CLOUDFLARE_API_TOKEN`
(шаблон токена **Edit Cloudflare Workers**). Ручной запуск: *Actions → Run workflow*, только из `main`. Секреты `TOKEN_TV*` задаются
один раз в Cloudflare; выкладка их сохраняет.

## Проверка

- Тесты (без сети, `fetch` подменён): `npm test`.
- Адрес воркера в браузере — `configured_tvs` равно числу телевизоров.
- Результат продления — *Workers & Pages → lg-tv-devmode-reset → Observability → Logs* после запуска Cron.

## Ограничения

- Неофициальный способ: тот же запрос делает webOS Dev Manager, но LG может изменить его без предупреждения.
- Режим разработчика нужно включить на телевизоре вручную; воркер только продлевает уже идущую сессию.
- Если режим разработчика включён заново, токен может смениться — обновите секрет.

## Лицензия

[MIT](LICENSE)
