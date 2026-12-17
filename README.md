# 附件清道夫（dsh-orphan-cleaner）

DSH 插件：删工作区对话框时，DSH 会删会话记录，但**不会删附件库里的图片**。时间一长，附件库里堆的都是没人引用的“孤儿”。

这个插件把孤儿找出来，装进隔离夹；想反悔随时原样搬回。

## 能做什么

- 侧边栏入口「附件清道夫」，主面板里看缩略图、按大小/时间排、按格式搜。
- 扫描两处引用：`~/.dsh/sessions` 的会话记录，以及 `~/.dsh/backups` 和会话工作区的 `_backups`。
- 只把**没有任何引用、且超过 7 天**的附件列为可移走；7 天内的标「保护期」，不让动。
- 备份里还在引用的附件（旧会话可能还要看）会跳过，不搬。
- 「移入隔离夹」只移动文件，不删除；隔离夹里可以「还原」或手动「删除」。
- 所有动作前重新扫一遍引用，避免页面打开太久、状态过期。

## 安全边界

- 隔离夹位置：`~/.dsh/.attachment-quarantine/<批次>/`，带 `manifest.json` 清单。
- 真正删除只发生在你点「删除」或「清空隔离夹」并勾选确认时。
- 不读写 DSH 配置、不改会话记录、不联网。
- 会话记录是多帧拼接的 zstd，插件会逐帧解压；不会因为只读第一帧而误判。

## 安装

在 DSH 的插件市场（dshmarket）搜索「附件清道夫」安装；也可以在 DSH 插件页选择按仓库地址安装：

```text
https://github.com/Kevinxie024/dsh-orphan-cleaner
```

安装后出现在侧边栏（可能在「更多」里，可固定）。Host 端与客户端在同一个 bundle 里，不需要额外装服务。

## 更新

- 上架后可在 dshmarket 里点「更新」升级。
- 也可以在插件页卸载后重新安装最新版本。

## 兼容性

- 0.2.0 适配 DSH 0.3.0-rc.3（`engines.dsh` 为 `^0.3.0-rc.3`）。
- 按 0.2.2-rc.5 → 0.3.0-rc.3 的官方升级说明核对过：React 19 运行时、list slot 行根、标准 props 的变更都不需要改本插件的代码；界面与功能保持不变。
- 若 DSH 之后再升级到 0.4.x，需要重新核对兼容范围。

## 开发

```text
lib/engine.js   扫描、隔离、还原、清空（纯 Node，可以单独跑）
lib/host.js     挂在 /dsh-orphan-cleaner 下的 HTTP 接口
lib/client.js   侧边栏图标 + 主面板页面（React，无构建步骤）
```

接口：

- `GET  /dsh-orphan-cleaner/api/state`
- `POST /dsh-orphan-cleaner/api/scan`
- `POST /dsh-orphan-cleaner/api/quarantine` `{ hashes: [...] }`
- `POST /dsh-orphan-cleaner/api/restore` `{ items: [{ hash, batch }] }`
- `POST /dsh-orphan-cleaner/api/purge` `{ items: [...] }` 或 `{ all: true }`
- `GET  /dsh-orphan-cleaner/api/thumb?hash=...&scope=store|quarantine&batch=...`

## 卸载

在 DSH 插件页停用/移除即可。隔离夹里的文件不会跟着消失，确认不需要后手动删除 `~/.dsh/.attachment-quarantine`。

## 已知限制

- 附件库对象按 `hash[0:2]/<hash>` 存放；如果 DSH 未来改布局，需要同步改 `lib/engine.js`。
- 备份引用用「保守匹配」：备份文本里出现 64 位 hex 就当引用，宁可少清几张，不误搬。
- 清空隔离夹不可撤销。
