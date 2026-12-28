window.__ModuleLoader__.load({
  id: 'dsh-attachment-cleaner',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    const PANEL_ID = 'attachment-cleaner'
    const API = '/dsh-attachment-cleaner/api'

    const STYLE = `
:root { --oc-radius: 22px; }
.oc-page {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0 clamp(18px, 4vw, 48px) 56px;
  color: var(--dsw-alias-label-primary, #1d2430);
  background:
    radial-gradient(900px 420px at 82% -140px, color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, transparent), transparent 70%),
    var(--dsw-alias-bg-base, #fff);
  font-family: var(--dsw-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  font-size: 14px;
  line-height: 1.5;
  scrollbar-gutter: stable;
}
.oc-inner { width: 100%; max-width: 1080px; margin: 0 auto; }
.oc-top { padding-top: 26px; }
html[data-platform='darwin'] .oc-top { padding-top: calc(26px + var(--dsh-frame-top-clearance, 48px)); }
@media (max-width: 720px) { .oc-page { padding-inline: 14px; } .oc-top { padding-top: 16px; } }

/* Hero */
.oc-hero {
  position: relative;
  overflow: hidden;
  border-radius: 30px;
  padding: 30px 34px 30px;
  color: #f4f8ff;
  background:
    radial-gradient(520px 240px at 88% -40px, rgba(94, 234, 212, .33), transparent 68%),
    radial-gradient(440px 260px at 12% 120%, rgba(59, 130, 246, .34), transparent 70%),
    linear-gradient(132deg, #061426 0%, #0b2a4a 48%, #103e66 100%);
  box-shadow: 0 30px 70px -46px rgba(4, 22, 43, .9), inset 0 1px 0 rgba(255, 255, 255, .12);
  isolation: isolate;
}
.oc-hero::after {
  content: '';
  position: absolute;
  inset: 0;
  background-image: radial-gradient(rgba(255, 255, 255, .16) 1px, transparent 1px);
  background-size: 22px 22px;
  opacity: .16;
  pointer-events: none;
  mask-image: linear-gradient(115deg, transparent 20%, #000 90%);
}
.oc-bubble { position: absolute; border-radius: 999px; border: 1px solid rgba(255, 255, 255, .18); pointer-events: none; }
.oc-bubble.b1 { width: 150px; height: 150px; right: -34px; top: -54px; background: radial-gradient(circle at 35% 30%, rgba(255,255,255,.18), transparent 62%); }
.oc-bubble.b2 { width: 64px; height: 64px; right: 150px; top: 36px; background: rgba(125, 211, 252, .1); }
.oc-bubble.b3 { width: 20px; height: 20px; right: 250px; top: 110px; background: rgba(255,255,255,.14); }
.oc-hero-top { position: relative; z-index: 1; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.oc-eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: rgba(220, 238, 255, .68); }
.oc-live { width: 7px; height: 7px; border-radius: 999px; background: #5eead4; box-shadow: 0 0 0 4px rgba(94, 234, 212, .15); }
.oc-hero h1 { position: relative; z-index: 1; margin: 14px 0 6px; font-size: clamp(26px, 3.2vw, 34px); line-height: 1.15; letter-spacing: -.03em; font-weight: 650; }
.oc-hero-sub { position: relative; z-index: 1; max-width: 560px; margin: 0; color: rgba(219, 235, 255, .74); font-size: 13px; }
.oc-hero-main { position: relative; z-index: 1; display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin-top: 26px; }
.oc-big { font-size: clamp(38px, 5.4vw, 54px); line-height: 1; font-weight: 680; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
.oc-big span { font-size: .42em; font-weight: 500; letter-spacing: 0; margin-left: 4px; color: rgba(219, 238, 255, .62); }
.oc-bigcap { margin-top: 8px; color: rgba(201, 226, 255, .6); font-size: 12px; }
.oc-hero-actions { display: flex; gap: 8px; flex-wrap: wrap; }

.oc-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  height: 34px; padding: 0 14px; border-radius: 11px; border: 1px solid transparent;
  font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; user-select: none;
  transition: background .16s ease, border-color .16s ease, transform .16s ease, opacity .16s ease;
  white-space: nowrap;
}
.oc-btn:active { transform: translateY(1px) scale(.995); }
.oc-btn[disabled] { opacity: .45; cursor: not-allowed; transform: none; }
.oc-btn-primary { background: #e9f3ff; color: #0a2b4d; box-shadow: 0 10px 24px -14px rgba(8, 47, 84, .9); }
.oc-btn-primary:hover { background: #fff; }
.oc-btn-ghost { background: rgba(255, 255, 255, .07); border-color: rgba(255, 255, 255, .16); color: #e9f4ff; }
.oc-btn-ghost:hover { background: rgba(255, 255, 255, .13); }
.oc-btn-soft { background: var(--dsw-alias-bg-layer-2, #f2f4f8); border-color: var(--dsw-alias-border-l1, #e4e8f0); color: var(--dsw-alias-label-primary, #1d2430); }
.oc-btn-soft:hover { background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, #f2f4f8) 78%, var(--dsw-alias-brand-primary, #4d6bfe)); }
.oc-btn-danger { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 13%, transparent); color: var(--dsw-alias-state-error-primary, #d13438); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 22%, transparent); }
.oc-btn-danger:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 20%, transparent); }
.oc-btn-icon { width: 34px; padding: 0; }

.oc-bar { position: relative; z-index: 1; margin-top: 24px; }
.oc-bar-track { display: flex; height: 8px; border-radius: 999px; overflow: hidden; background: rgba(255, 255, 255, .12); }
.oc-seg { height: 100%; transition: width .5s cubic-bezier(.22, 1, .36, 1); }
.oc-seg.live { background: linear-gradient(90deg, #7dd3fc, #38bdf8); }
.oc-seg.ready { background: linear-gradient(90deg, #5eead4, #2dd4bf); }
.oc-seg.protected { background: linear-gradient(90deg, #fcd34d, #f59e0b); }
.oc-legend { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 10px; font-size: 11px; color: rgba(214, 234, 255, .66); }
.oc-legend i { display: inline-block; width: 7px; height: 7px; border-radius: 2px; margin-right: 5px; vertical-align: 1px; }

/* Stat cards */
.oc-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 16px; }
.oc-stat {
  position: relative; overflow: hidden;
  padding: 15px 17px 14px; border-radius: 18px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 92%, transparent);
  border: 1px solid var(--dsw-alias-border-l1, #e6eaf1);
  box-shadow: 0 12px 30px -26px rgba(15, 35, 64, .45);
}
.oc-stat::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 3px; border-radius: 3px; opacity: .8; }
.oc-stat.c-ready::before { background: #2dd4bf; }
.oc-stat.c-rescue::before { background: #60a5fa; }
.oc-stat.c-protect::before { background: #fbbf24; }
.oc-stat.c-quar::before { background: #a78bfa; }
.oc-stat-label { color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11px; display: flex; align-items: center; gap: 6px; }
.oc-stat-value { margin-top: 4px; font-size: 22px; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.oc-stat-value small { font-size: 12px; font-weight: 450; color: var(--dsw-alias-label-secondary, #6b7280); margin-left: 2px; }
.oc-stat-foot { margin-top: 3px; font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Toolbar */
.oc-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 26px 0 14px; flex-wrap: wrap; }
.oc-tabs { display: inline-flex; padding: 3px; border-radius: 12px; background: var(--dsw-alias-bg-layer-2, #f2f4f8); border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); }
.oc-tab { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border: 0; border-radius: 9px; background: transparent; color: var(--dsw-alias-label-secondary, #6b7280); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; }
.oc-tab.on { background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #1d2430); box-shadow: 0 2px 8px rgba(15, 35, 64, .08); }
.oc-tab b { font-weight: 600; font-variant-numeric: tabular-nums; }
.oc-tab.on b { color: var(--dsw-alias-brand-primary, #4d6bfe); }
.oc-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.oc-search { position: relative; }
.oc-search input {
  width: 176px; height: 34px; box-sizing: border-box; padding: 0 12px 0 32px;
  border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); border-radius: 11px;
  background: var(--dsw-alias-bg-layer-1, #fff); color: inherit; font: inherit; font-size: 12px;
  outline: none; transition: border-color .16s ease, box-shadow .16s ease;
}
.oc-search input:focus { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 55%, var(--dsw-alias-border-l1, #e6eaf1)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 12%, transparent); }
.oc-search svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--dsw-alias-label-secondary, #8a93a3); pointer-events: none; }
.oc-select { height: 34px; padding: 0 30px 0 11px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); background: var(--dsw-alias-bg-layer-1, #fff); color: inherit; font: inherit; font-size: 12px; cursor: pointer; appearance: none; background-image: linear-gradient(45deg, transparent 50%, var(--dsw-alias-label-secondary, #6b7280) 50%), linear-gradient(135deg, var(--dsw-alias-label-secondary, #6b7280) 50%, transparent 50%); background-position: calc(100% - 15px) 15px, calc(100% - 10px) 15px; background-size: 5px 5px, 5px 5px; background-repeat: no-repeat; }
.oc-filters { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }
.oc-chip { height: 28px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); background: transparent; color: var(--dsw-alias-label-secondary, #6b7280); font: inherit; font-size: 12px; cursor: pointer; }
.oc-chip.on { background: var(--dsw-alias-label-primary, #1d2430); border-color: var(--dsw-alias-label-primary, #1d2430); color: var(--dsw-alias-bg-base, #fff); }
.oc-selectall { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); cursor: pointer; user-select: none; }
.oc-selectall input { accent-color: var(--dsw-alias-brand-primary, #4d6bfe); width: 14px; height: 14px; }

/* Grid */
.oc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(206px, 1fr)); gap: 13px; }
.oc-card {
  position: relative; display: flex; flex-direction: column; min-width: 0;
  border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); border-radius: 18px; overflow: hidden;
  background: var(--dsw-alias-bg-layer-1, #fff); cursor: pointer; outline: none;
  transition: transform .18s cubic-bezier(.22, 1, .36, 1), box-shadow .18s ease, border-color .18s ease;
  animation: oc-in .34s cubic-bezier(.22, 1, .36, 1) both;
}
@keyframes oc-in { from { opacity: 0; transform: translateY(6px) scale(.99); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .oc-card { animation: none; transition: none; } }
.oc-card:hover { transform: translateY(-3px); box-shadow: 0 18px 36px -26px rgba(10, 38, 70, .55); }
.oc-card:focus-visible { box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 35%, transparent); }
.oc-card.sel { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 70%, var(--dsw-alias-border-l1, #e6eaf1)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 16%, transparent); }
.oc-card.locked { cursor: default; }
.oc-thumb {
  position: relative; aspect-ratio: 4 / 3; overflow: hidden;
  background-color: #eef1f6;
  background-image:
    linear-gradient(45deg, rgba(15, 35, 64, .045) 25%, transparent 25%, transparent 75%, rgba(15, 35, 64, .045) 75%),
    linear-gradient(45deg, rgba(15, 35, 64, .045) 25%, transparent 25%, transparent 75%, rgba(15, 35, 64, .045) 75%);
  background-size: 18px 18px; background-position: 0 0, 9px 9px;
}
@media (prefers-color-scheme: dark) {
  .oc-thumb { background-color: #1a2230; background-image: linear-gradient(45deg, rgba(255,255,255,.05) 25%, transparent 25%, transparent 75%, rgba(255,255,255,.05) 75%), linear-gradient(45deg, rgba(255,255,255,.05) 25%, transparent 25%, transparent 75%, rgba(255,255,255,.05) 75%); }
}
.oc-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .3s ease; }
.oc-card:hover .oc-thumb img { transform: scale(1.025); }
.oc-thumb-fallback { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: #8893a5; font-size: 11px; letter-spacing: .04em; }
.oc-badge { position: absolute; top: 8px; right: 8px; display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 999px; background: rgba(8, 20, 35, .6); color: #eef6ff; font-size: 10px; font-weight: 600; letter-spacing: .04em; backdrop-filter: blur(6px); }
.oc-lock { position: absolute; left: 8px; bottom: 8px; display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 999px; background: rgba(120, 72, 8, .72); color: #fff4d6; font-size: 10px; font-weight: 600; backdrop-filter: blur(6px); }
.oc-cbox { position: absolute; top: 8px; left: 8px; width: 20px; height: 20px; border-radius: 7px; border: 1.5px solid rgba(255, 255, 255, .8); background: rgba(8, 20, 35, .28); display: flex; align-items: center; justify-content: center; color: #fff; opacity: 0; transform: scale(.85); transition: opacity .15s ease, transform .15s ease, background .15s ease; }
.oc-card:hover .oc-cbox, .oc-card.sel .oc-cbox { opacity: 1; transform: none; }
.oc-card.sel .oc-cbox { background: var(--dsw-alias-brand-primary, #4d6bfe); border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.oc-meta { padding: 10px 12px 11px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.oc-meta-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.oc-size { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.oc-hash { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; color: var(--dsw-alias-label-secondary, #6b7280); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-date { font-size: 10px; color: var(--dsw-alias-label-secondary, #8a93a3); }

/* 通用文件卡片（PDF / Office / 压缩包 / 安装包 / 音视频……） */
.oc-thumb-file {
  display: flex; align-items: center; justify-content: center;
  background-image: linear-gradient(140deg, var(--tone-a, #eef2f8), var(--tone-b, #e2e8f2)) !important;
  background-size: auto !important; background-position: 0 0 !important;
}
.oc-fart {
  position: relative; width: 78px; height: 96px; border-radius: 10px;
  background: rgba(255, 255, 255, .93);
  box-shadow: 0 12px 26px -16px rgba(10, 30, 60, .5), inset 0 0 0 1px rgba(15, 35, 64, .07);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  color: var(--tone-ink, #334155);
}
.oc-fart::before {
  content: ''; position: absolute; top: 0; right: 0; width: 20px; height: 20px; border-radius: 0 10px 0 10px;
  background: linear-gradient(225deg, rgba(255, 255, 255, .7) 48%, transparent 50%), var(--tone-a, #cbd5e1);
}
.oc-fart svg { width: 30px; height: 30px; opacity: .92; }
.oc-fart-ext { font-size: 12px; font-weight: 750; letter-spacing: .06em; line-height: 1; padding: 3px 6px; border-radius: 6px; background: var(--tone-a, #e2e8f0); color: var(--tone-ink, #334155); }
.oc-fart-name { max-width: 126px; font-size: 10px; color: rgba(15, 35, 64, .55); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-meta-sub { font-size: 10px; color: var(--dsw-alias-label-secondary, #8a93a3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Empty */
.oc-empty { margin-top: 8px; padding: 46px 24px; text-align: center; border: 1px dashed var(--dsw-alias-border-l2, #d4dae5); border-radius: 22px; color: var(--dsw-alias-label-secondary, #6b7280); }
.oc-empty-art { width: 92px; height: 92px; margin: 0 auto 14px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 16%, transparent), transparent 70%); }
.oc-empty h3 { margin: 0 0 5px; color: var(--dsw-alias-label-primary, #1d2430); font-size: 15px; font-weight: 600; }
.oc-empty p { margin: 0; font-size: 12px; }

/* Quarantine */
.oc-qhead { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; margin-bottom: 12px; flex-wrap: wrap; }
.oc-qhead h2 { margin: 0; font-size: 16px; font-weight: 620; }
.oc-qhead p { margin: 2px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); }
.oc-qlist { display: flex; flex-direction: column; gap: 8px; }
.oc-qrow { display: flex; align-items: center; gap: 12px; padding: 9px 12px 9px 9px; border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); border-radius: 15px; background: var(--dsw-alias-bg-layer-1, #fff); }
.oc-qthumb { width: 52px; height: 52px; flex: none; border-radius: 10px; overflow: hidden; background: #eef1f6; }
.oc-qthumb .oc-thumb { width: 100%; height: 100%; aspect-ratio: auto; }
.oc-qthumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.oc-qthumb .oc-thumb-file { background-image: none !important; background: linear-gradient(140deg, var(--tone-a, #eef2f8), var(--tone-b, #e2e8f2)); background-size: auto !important; }
.oc-qthumb .oc-fart { width: 38px; height: 44px; border-radius: 7px; gap: 0; box-shadow: 0 6px 12px -8px rgba(10, 30, 60, .45), inset 0 0 0 1px rgba(15, 35, 64, .07); }
.oc-qthumb .oc-fart::before { width: 10px; height: 10px; border-radius: 0 7px 0 7px; }
.oc-qthumb .oc-fart svg { display: none; }
.oc-qthumb .oc-fart-ext { font-size: 8px; padding: 2px 3px; border-radius: 3px; letter-spacing: .02em; }
.oc-qthumb .oc-fart-name { display: none; }
.oc-qinfo { min-width: 0; flex: 1; }
.oc-qhash { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-qhash.oc-qfile { font-family: inherit; font-size: 12px; font-weight: 600; }
.oc-qsub { margin-top: 2px; font-size: 10px; color: var(--dsw-alias-label-secondary, #6b7280); }
.oc-qactions { display: flex; gap: 6px; flex: none; }
.oc-qactions .oc-btn { height: 30px; padding: 0 10px; font-size: 12px; }

/* Batch bar */
.oc-batch {
  position: sticky; bottom: 14px; z-index: 20;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-top: 16px; padding: 10px 12px 10px 16px; border-radius: 16px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #1d2430) 92%, transparent);
  color: var(--dsw-alias-bg-base, #fff);
  box-shadow: 0 18px 44px -20px rgba(5, 20, 40, .55);
  backdrop-filter: blur(14px);
  animation: oc-rise .2s ease both;
}
@keyframes oc-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.oc-batch b { font-weight: 650; }
.oc-batch .oc-btn { background: #e9f3ff; color: #0a2b4d; }
.oc-batch .oc-btn:hover { background: #fff; }
.oc-batch-clear { height: 30px; padding: 0 10px; border: 0; border-radius: 9px; background: rgba(255,255,255,.1); color: inherit; font: inherit; font-size: 12px; cursor: pointer; }
.oc-batch-clear:hover { background: rgba(255,255,255,.18); }

/* Modal / toast */
.oc-overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(3, 12, 24, .52); backdrop-filter: blur(5px); animation: oc-fade .16s ease both; }
@keyframes oc-fade { from { opacity: 0; } to { opacity: 1; } }
.oc-modal { width: 100%; max-width: 420px; border-radius: 22px; padding: 22px; background: var(--dsw-alias-bg-overlay, #fff); border: 1px solid var(--dsw-alias-border-l2, #d4dae5); box-shadow: 0 30px 80px -30px rgba(3, 12, 24, .6); animation: oc-pop .18s cubic-bezier(.22, 1, .36, 1) both; }
@keyframes oc-pop { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: none; } }
.oc-modal-icon { width: 40px; height: 40px; border-radius: 13px; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 12%, transparent); color: var(--dsw-alias-brand-primary, #4d6bfe); margin-bottom: 12px; }
.oc-modal-icon.danger { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 12%, transparent); color: var(--dsw-alias-state-error-primary, #d13438); }
.oc-modal h3 { margin: 0 0 6px; font-size: 16px; font-weight: 650; }
.oc-modal p { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); line-height: 1.65; }
.oc-modal-summary { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 16px; }
.oc-pill { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, #f2f4f8); color: var(--dsw-alias-label-primary, #1d2430); font-size: 11px; }
.oc-pill.warn { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #c98a00) 12%, transparent); color: var(--dsw-alias-state-warn-primary, #a16207); }
.oc-check { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 16px; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); cursor: pointer; user-select: none; }
.oc-check input { margin-top: 2px; accent-color: var(--dsw-alias-state-error-primary, #d13438); }
.oc-modal-actions { display: flex; justify-content: flex-end; gap: 8px; }
.oc-modal-actions .oc-btn { min-width: 74px; }
.oc-toast { position: fixed; left: 50%; bottom: 30px; z-index: 1100; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; max-width: min(86vw, 520px); padding: 10px 16px; border-radius: 13px; background: rgba(10, 25, 42, .94); color: #f0f7ff; font-size: 12px; box-shadow: 0 18px 44px -18px rgba(3, 12, 24, .7); animation: oc-rise .2s ease both; }
.oc-toast svg { flex: none; }
.oc-toast.err { background: rgba(95, 18, 24, .96); }

/* Loading / error */
.oc-loading { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; min-height: 52vh; color: var(--dsw-alias-label-secondary, #6b7280); font-size: 13px; }
.oc-spinner { width: 22px; height: 22px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 22%, transparent); border-top-color: var(--dsw-alias-brand-primary, #4d6bfe); animation: oc-spin .8s linear infinite; }
@keyframes oc-spin { to { transform: rotate(360deg); } }
.oc-skel { border-radius: 20px; background: linear-gradient(100deg, var(--dsw-alias-bg-layer-2, #f2f4f8) 20%, color-mix(in srgb, var(--dsw-alias-bg-layer-2, #f2f4f8) 55%, #fff) 40%, var(--dsw-alias-bg-layer-2, #f2f4f8) 60%); background-size: 220% 100%; animation: oc-shimmer 1.4s ease-in-out infinite; }
@keyframes oc-shimmer { to { background-position: -120% 0; } }
.oc-error { margin: 40px auto; max-width: 520px; padding: 26px; border-radius: 20px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 30%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 6%, transparent); }
.oc-error h3 { margin: 0 0 6px; font-size: 15px; }
.oc-error p { margin: 0 0 14px; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); }
.oc-foot { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 26px; padding-top: 14px; border-top: 1px solid var(--dsw-alias-border-l1, #e6eaf1); color: var(--dsw-alias-label-secondary, #8a93a3); font-size: 11px; flex-wrap: wrap; }
.oc-path { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-width: 0; }
.oc-path code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 58vw; }
.oc-link { border: 0; background: transparent; color: var(--dsw-alias-brand-primary, #4d6bfe); font: inherit; font-size: 11px; cursor: pointer; padding: 0; }
.oc-link:hover { text-decoration: underline; }
.oc-spin-ico { animation: oc-spin .8s linear infinite; }

/* Workspace audit */
.oc-wsa { margin-top: 6px; animation: oc-in .28s cubic-bezier(.22, 1, .36, 1) both; }
.oc-wsa-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; margin-bottom: 12px; }
.oc-wsa-head h2 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -.01em; }
.oc-wsa-head p { margin: 4px 0 0; max-width: 640px; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); line-height: 1.65; }
.oc-wsa-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.oc-wsa-ws { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.oc-ws-chip { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); background: var(--dsw-alias-bg-layer-2, #f2f4f8); color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11px; }
.oc-ws-chip b { color: var(--dsw-alias-label-primary, #1d2430); font-weight: 600; }
.oc-ws-chip.err { color: #a16207; border-color: rgba(245, 158, 11, .28); background: rgba(245, 158, 11, .08); }
.oc-wsa-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.oc-wsa-tile { position: relative; overflow: hidden; padding: 12px 14px; border-radius: 16px; background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); box-shadow: 0 12px 30px -26px rgba(15, 35, 64, .45); }
.oc-wsa-tile::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 3px; border-radius: 3px; background: #94a3b8; opacity: .8; }
.oc-wsa-tile.t-total::before { background: #60a5fa; }
.oc-wsa-tile.t-wait::before { background: #fbbf24; }
.oc-wsa-tile.t-del::before { background: #f87171; }
.oc-wsa-tile.t-keep::before { background: #2dd4bf; }
.oc-wsa-tile .k { font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); }
.oc-wsa-tile .v { margin-top: 2px; font-size: 20px; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.oc-wsa-tile .f { margin-top: 2px; font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.oc-wsa-note { display: flex; align-items: flex-start; gap: 8px; padding: 9px 12px; border-radius: 12px; margin-bottom: 14px; font-size: 11px; line-height: 1.65; color: var(--dsw-alias-label-secondary, #6b7280); background: color-mix(in srgb, #f59e0b 8%, transparent); border: 1px solid color-mix(in srgb, #f59e0b 22%, transparent); }
.oc-wsa-note svg { flex: none; margin-top: 2px; color: #a16207; }
.oc-wsa-note b { color: var(--dsw-alias-label-primary, #1d2430); font-weight: 600; }
.oc-wsa-toolbar { margin: 0 0 12px; }
.oc-wsa-list { display: flex; flex-direction: column; gap: 8px; }
.oc-wsrow { display: flex; gap: 12px; align-items: flex-start; padding: 12px; border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); border-radius: 16px; background: var(--dsw-alias-bg-layer-1, #fff); transition: border-color .16s ease, background .16s ease; }
.oc-wsrow.is-delete { border-color: rgba(229, 72, 77, .34); background: color-mix(in srgb, #e5484d 4%, var(--dsw-alias-bg-layer-1, #fff)); }
.oc-wsrow.is-keep { border-color: rgba(16, 185, 129, .3); }
.oc-wsicon { width: 38px; height: 38px; flex: none; border-radius: 11px; display: flex; align-items: center; justify-content: center; background: var(--dsw-alias-bg-layer-2, #f2f4f8); color: var(--dsw-alias-label-secondary, #6b7280); margin-top: 1px; }
.oc-wsrow.is-delete .oc-wsicon { color: #d13438; background: rgba(229, 72, 77, .1); }
.oc-wsrow.is-keep .oc-wsicon { color: #0d9488; background: rgba(16, 185, 129, .1); }
.oc-wsinfo { flex: 1; min-width: 0; }
.oc-wsname { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 13px; font-weight: 620; min-width: 0; }
.oc-ws-title { word-break: break-all; }
.oc-wstag { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 6px; font-size: 10px; font-weight: 600; white-space: nowrap; }
.oc-wstag.t-temp { background: rgba(229, 72, 77, .11); color: #b91c1c; }
.oc-wstag.t-cache { background: rgba(6, 182, 212, .12); color: #0e7490; }
.oc-wstag.t-build { background: rgba(245, 158, 11, .14); color: #a16207; }
.oc-wstag.t-log { background: rgba(100, 116, 139, .14); color: #475569; }
.oc-wstag.t-backup { background: rgba(16, 185, 129, .13); color: #047857; }
.oc-wsrec { font-size: 10px; color: var(--dsw-alias-label-secondary, #8a93a3); }
.oc-wsrec.del { color: #b91c1c; }
.oc-wsrec.keep { color: #047857; }
.oc-wspath { margin-top: 2px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #6b7280); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-wsmeta { margin-top: 3px; font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); }
.oc-wsreason { margin-top: 2px; font-size: 11px; color: var(--dsw-alias-label-secondary, #8a93a3); }
.oc-ws-stale { margin-top: 5px; font-size: 11px; font-weight: 500; color: #a16207; }
.oc-wsactions { display: flex; gap: 6px; align-items: center; justify-content: flex-end; flex: none; flex-wrap: wrap; }
.oc-wsvote { display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); background: transparent; color: var(--dsw-alias-label-secondary, #6b7280); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; transition: background .15s ease, color .15s ease, border-color .15s ease, opacity .15s ease; }
.oc-wsvote:hover { background: var(--dsw-alias-bg-layer-2, #f2f4f8); color: var(--dsw-alias-label-primary, #1d2430); }
.oc-wsvote[disabled] { opacity: .45; cursor: not-allowed; }
.oc-wsvote.keep.on { background: rgba(16, 185, 129, .13); border-color: rgba(16, 185, 129, .4); color: #047857; font-weight: 600; }
.oc-wsvote.del.on { background: rgba(229, 72, 77, .12); border-color: rgba(229, 72, 77, .38); color: #b91c1c; font-weight: 600; }
.oc-wsopen { width: 30px; padding: 0; }
.oc-wsrec-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 10.5px; font-weight: 650; white-space: nowrap; }
.oc-wsrec-pill.del { background: rgba(229, 72, 77, .11); color: #b91c1c; border: 1px solid rgba(229, 72, 77, .24); }
.oc-wsrec-pill.rev { background: rgba(245, 158, 11, .13); color: #b45309; border: 1px solid rgba(245, 158, 11, .28); }
.oc-wsrec-pill.keep { background: rgba(16, 185, 129, .12); color: #047857; border: 1px solid rgba(16, 185, 129, .25); }
.oc-wsverdict { margin-top: 7px; font-size: 12.5px; font-weight: 650; line-height: 1.45; }
.oc-wsverdict.v-del { color: #b91c1c; }
.oc-wsverdict.v-rev { color: #92400e; }
.oc-wsverdict.v-keep { color: #065f46; }
.oc-wsreasons { margin: 4px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 2px; }
.oc-wsreasons li { font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary, #6b7280); display: flex; gap: 6px; align-items: flex-start; word-break: break-word; }
.oc-wsreasons li::before { content: ''; width: 4px; height: 4px; border-radius: 50%; background: #b6becb; margin-top: 6.5px; flex: none; }
.oc-wsexpand { margin-top: 8px; display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); background: var(--dsw-alias-bg-layer-2, #f6f7fa); color: var(--dsw-alias-label-primary, #1d2430); font: inherit; font-size: 11.5px; font-weight: 550; cursor: pointer; transition: background .15s ease, border-color .15s ease; }
.oc-wsexpand:hover { background: var(--dsw-alias-bg-layer-3, #eef1f6); border-color: #cbd5e1; }
.oc-wsexpand .arw { font-size: 10px; color: var(--dsw-alias-label-secondary, #6b7280); transition: transform .15s ease; display: inline-block; }
.oc-wsexpand.open .arw { transform: rotate(90deg); }
.oc-wsdetail { margin-top: 9px; padding: 10px 12px; border-radius: 12px; background: var(--dsw-alias-bg-layer-2, #f6f7fa); border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); }
.oc-wsdetail-kpis { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.oc-wskpi { font-size: 11px; padding: 2px 8px; border-radius: 7px; background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid var(--dsw-alias-border-l1, #e6eaf1); color: var(--dsw-alias-label-secondary, #6b7280); }
.oc-wskpi b { color: var(--dsw-alias-label-primary, #1d2430); font-weight: 600; }
.oc-wssec { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary, #6b7280); margin: 6px 0 4px; }
.oc-wsext { display: inline-block; margin: 0 5px 4px 0; padding: 1px 7px; border-radius: 6px; background: rgba(100, 116, 139, .1); font-size: 10.5px; color: var(--dsw-alias-label-secondary, #6b7280); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.oc-wstop { display: flex; flex-direction: column; gap: 3px; margin-bottom: 4px; }
.oc-wstop-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11px; padding: 4px 8px; border-radius: 7px; background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1, #e6eaf1) 75%, transparent); }
.oc-wstop-name { font-weight: 600; color: var(--dsw-alias-label-primary, #1d2430); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; word-break: break-all; min-width: 80px; }
.oc-wstop-meta { color: var(--dsw-alias-label-secondary, #6b7280); font-variant-numeric: tabular-nums; }
.oc-wstop-note { margin-left: auto; font-size: 10.5px; color: #64748b; }
.oc-wssamples { display: flex; flex-direction: column; gap: 2px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #6b7280); word-break: break-all; }
.oc-wssamples span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-wsdetail-foot { margin-top: 8px; font-size: 10.5px; color: #8a93a3; line-height: 1.5; }
.oc-ws-mylab { font-size: 11px; color: var(--dsw-alias-label-secondary, #8a93a3); align-self: center; margin-right: 2px; white-space: nowrap; }
.oc-wsa-foot { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 12px; font-size: 11px; color: var(--dsw-alias-label-secondary, #8a93a3); }
@media (max-width: 860px) {
  .oc-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .oc-hero-main { align-items: flex-start; flex-direction: column; gap: 16px; }
  .oc-hero-actions { width: 100%; }
  .oc-hero-actions .oc-btn { flex: 1; }
  .oc-wsa-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .oc-wsrow { flex-wrap: wrap; }
  .oc-wsactions { width: 100%; justify-content: flex-start; padding-left: 50px; }
}
@media (max-width: 560px) {
  .oc-hero { padding: 22px 20px; border-radius: 24px; }
  .oc-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
  .oc-meta { padding: 8px 9px 9px; }
  .oc-search input { width: 130px; }
  .oc-batch { bottom: 8px; }
}
`

    const Svg = (props, children) => {
      const { size, width, children: _children, ...rest } = props
      return h('svg', {
        viewBox: '0 0 24 24', width: size || 16, height: size || 16,
        fill: 'none', stroke: 'currentColor', strokeWidth: width || 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', ...rest,
      }, children)
    }

    const Icon = {
      fish: (p) => Svg(p, [
        h('path', { key: 'a', d: 'M3.2 12.1c2.9-4.3 7.5-5.4 11.2-3.2l3.8-2.3v5.2l3.2 2-3.2 2v5.2l-3.8-2.3c-3.7 2.2-8.3 1.1-11.2-3.2Z' }),
        h('circle', { key: 'b', cx: 8, cy: 11, r: .7, fill: 'currentColor', stroke: 'none' }),
      ]),
      spark: (p) => Svg(p, [h('path', { key: 'a', d: 'M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9Z' }), h('path', { key: 'b', d: 'M18.5 4.5 19 6l1.5.5L19 7l-.5 1.5L18 7l-1.5-.5L18 6Z' })]),
      search: (p) => Svg(p, [h('circle', { key: 'a', cx: 11, cy: 11, r: 6.5 }), h('path', { key: 'b', d: 'm16 16 4.5 4.5' })]),
      refresh: (p) => Svg(p, [h('path', { key: 'a', d: 'M20 11a8 8 0 1 0 2 5.3' }), h('path', { key: 'b', d: 'M20 4v7h-7' })]),
      box: (p) => Svg(p, [h('path', { key: 'a', d: 'M4 7.5 12 3l8 4.5v9L12 21l-8-4.5Z' }), h('path', { key: 'b', d: 'm4 7.5 8 4.5 8-4.5M12 12v9' })]),
      shield: (p) => Svg(p, [h('path', { key: 'a', d: 'M12 3 19 6v5.5c0 4.4-2.9 7.9-7 9.5-4.1-1.6-7-5.1-7-9.5V6Z' }), h('path', { key: 'b', d: 'm9 12 2 2 4-4' })]),
      archive: (p) => Svg(p, [h('rect', { key: 'a', x: 3, y: 4, width: 18, height: 5, rx: 1.5 }), h('path', { key: 'b', d: 'M5 9v10h14V9M10 13h4' })]),
      check: (p) => Svg(p, [h('path', { key: 'a', d: 'm5 12.5 4.5 4.5L19 7.5' })]),
      lock: (p) => Svg(p, [h('rect', { key: 'a', x: 5, y: 10.5, width: 14, height: 9.5, rx: 2 }), h('path', { key: 'b', d: 'M8 10.5V8a4 4 0 0 1 8 0v2.5' })]),
      trash: (p) => Svg(p, [h('path', { key: 'a', d: 'M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13M10 11v5M14 11v5' })]),
      restore: (p) => Svg(p, [h('path', { key: 'a', d: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1' }), h('path', { key: 'b', d: 'M3 4v5h5' })]),
      folder: (p) => Svg(p, [h('path', { key: 'a', d: 'M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2h7.5A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5Z' })]),
      alert: (p) => Svg(p, [h('path', { key: 'a', d: 'M12 3.5 21 20H3Z' }), h('path', { key: 'b', d: 'M12 9v5M12 17.2v.3' })]),
      arrow: (p) => Svg(p, [h('path', { key: 'a', d: 'M5 12h13M13 6.5 18.5 12 13 17.5' })]),
      file: (p) => Svg(p, [h('path', { key: 'a', d: 'M6.5 3h7l4 4v14h-11Z' }), h('path', { key: 'b', d: 'M13.5 3v4h4' }), h('path', { key: 'c', d: 'M9 12.5h6M9 16h6' })]),
    }

    function formatBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
      const units = ['B', 'KB', 'MB', 'GB']
      let value = bytes
      let unit = 0
      while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1 }
      return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
    }

    function formatCount(n) {
      return Number(n || 0).toLocaleString('zh-CN')
    }

    function formatDate(iso) {
      if (!iso) return '—'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '—'
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }

    async function api(path, options) {
      const res = await fetch(`${API}/${path}`, {
        headers: { 'content-type': 'application/json' },
        ...options,
      })
      let data = null
      try { data = await res.json() } catch { /* 页面会把非 JSON 当成失败 */ }
      if (!res.ok || !data || data.ok === false) {
        throw new Error(data?.error || `HTTP ${res.status}`)
      }
      return data
    }

    function kindOf(item) {
      return item?.kind === 'file' ? 'file' : 'image'
    }

    function itemId(item) {
      return item?.id || `${kindOf(item)}:${item?.hash || ''}`
    }

    function shortHash(hash) {
      return String(hash || '').slice(0, 12)
    }

    function extLabel(item) {
      const raw = String(item?.ext || '').replace('.', '').toUpperCase()
      if (raw) return raw
      return kindOf(item) === 'file' ? 'FILE' : 'IMG'
    }

    function displayTitle(item) {
      if (kindOf(item) === 'file') return item.fileName || `${shortHash(item.hash)}…`
      return `${shortHash(item.hash)}…`
    }

    function fileToneVars(item) {
      const ext = String(item?.ext || '').toLowerCase()
      const mime = String(item?.mime || '').toLowerCase()
      const has = (...list) => list.includes(ext)
      let tone = 'file'
      if (has('.pdf')) tone = 'pdf'
      else if (has('.doc', '.docx', '.wps', '.rtf', '.odt', '.txt', '.md')) tone = 'doc'
      else if (has('.xls', '.xlsx', '.et', '.ods', '.csv', '.tsv')) tone = 'sheet'
      else if (has('.ppt', '.pptx', '.dps', '.odp')) tone = 'slides'
      else if (has('.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.iso')) tone = 'archive'
      else if (has('.exe', '.msi', '.bat', '.cmd', '.ps1', '.apk', '.dmg', '.deb', '.rpm', '.appimage', '.sh')) tone = 'app'
      else if (mime.startsWith('audio/') || has('.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a')) tone = 'audio'
      else if (mime.startsWith('video/') || has('.mp4', '.mov', '.mkv', '.avi', '.wmv', '.webm', '.flv')) tone = 'video'
      else if (mime.startsWith('image/') || has('.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg', '.heic', '.tif', '.tiff')) tone = 'imagefile'
      else if (has('.json', '.xml', '.html', '.htm', '.yaml', '.yml', '.js', '.ts', '.py', '.log')) tone = 'code'
      const tones = {
        pdf: ['#fee2e2', '#fecaca', '#b91c1c'],
        doc: ['#dbeafe', '#bfdbfe', '#1d4ed8'],
        sheet: ['#dcfce7', '#bbf7d0', '#15803d'],
        slides: ['#ffedd5', '#fed7aa', '#c2410c'],
        archive: ['#ede9fe', '#ddd6fe', '#6d28d9'],
        app: ['#e2e8f0', '#cbd5e1', '#334155'],
        audio: ['#fce7f3', '#fbcfe8', '#be185d'],
        video: ['#cffafe', '#a5f3fc', '#0e7490'],
        imagefile: ['#ccfbf1', '#99f6e4', '#0f766e'],
        code: ['#e0e7ff', '#c7d2fe', '#4338ca'],
        file: ['#e2e8f0', '#cbd5e1', '#475569'],
      }
      const t = tones[tone]
      return { '--tone-a': t[0], '--tone-b': t[1], '--tone-ink': t[2] }
    }

    function selectAllReady(items) {
      return new Set(items.filter((item) => !item.protected).map(itemId))
    }

    function Hero({ state, scanning, onScan, onQuarantineAll, onReveal }) {
      const store = state.store.bytes || 1
      const live = Math.max(0, state.store.bytes - state.bytes.orphan)
      const ready = state.bytes.ready
      const protectedBytes = state.bytes.protected
      const pct = (n) => `${Math.max(0, Math.min(100, (n / store) * 100))}%`
      return h('section', { className: 'oc-hero' }, [
        h('div', { className: 'oc-bubble b1', key: 'b1' }),
        h('div', { className: 'oc-bubble b2', key: 'b2' }),
        h('div', { className: 'oc-bubble b3', key: 'b3' }),
        h('div', { className: 'oc-hero-top', key: 'top' }, [
          h('div', { className: 'oc-eyebrow', key: 'eye' }, [
            h('span', { className: 'oc-live', key: 'live' }),
            h('span', { key: 't' }, '本地运行 · 只搬不删'),
          ]),
          h('div', { className: 'oc-hero-actions', key: 'actions' }, [
            h('button', {
              key: 'reveal', type: 'button', className: 'oc-btn oc-btn-ghost', onClick: onReveal,
              title: '在资源管理器里打开隔离夹',
            }, [h(Icon.folder, { key: 'i', size: 15 }), h('span', { key: 't' }, '隔离夹')]),
            h('button', {
              key: 'scan', type: 'button', className: 'oc-btn oc-btn-ghost', onClick: onScan, disabled: scanning,
            }, [h(Icon.refresh, { key: 'i', size: 15, className: scanning ? 'oc-spin-ico' : undefined }), h('span', { key: 't' }, scanning ? '正在扫描…' : '重新扫描')]),
          ]),
        ]),
        h('h1', { key: 'h1' }, '聊天附件清道夫'),
        h('p', { className: 'oc-hero-sub', key: 'sub' }, '删掉会话之后，图片、PDF、Office 文档、压缩包、安装包……还住在硬盘里。把它们捞出来，搬进隔离夹——想起来了还能原样搬回。'),
        h('div', { className: 'oc-hero-main', key: 'main' }, [
          h('div', { key: 'stat' }, [
            h('div', { className: 'oc-big', key: 'big' }, [formatBytes(ready), h('span', { key: 'u' }, '可回收')]),
            h('div', { className: 'oc-bigcap', key: 'cap' }, `${formatCount(state.counts.ready)} 个可以移走 · 备份里还保着 ${formatCount(state.counts.rescued)} 个`),
          ]),
          h('button', {
            key: 'go', type: 'button', className: 'oc-btn oc-btn-primary', onClick: onQuarantineAll,
            disabled: state.counts.ready === 0 || scanning,
          }, [h(Icon.archive, { key: 'i', size: 15 }), h('span', { key: 't' }, '一键移入隔离夹')]),
        ]),
        h('div', { className: 'oc-bar', key: 'bar' }, [
          h('div', { className: 'oc-bar-track', key: 'track' }, [
            h('div', { key: 'live', className: 'oc-seg live', style: { width: pct(live) }, title: `还在用 ${formatBytes(live)}` }),
            h('div', { key: 'ready', className: 'oc-seg ready', style: { width: pct(ready) }, title: `可回收 ${formatBytes(ready)}` }),
            h('div', { key: 'prot', className: 'oc-seg protected', style: { width: pct(protectedBytes) }, title: `保护期 ${formatBytes(protectedBytes)}` }),
          ]),
          h('div', { className: 'oc-legend', key: 'legend' }, [
            h('span', { key: 'l1' }, [h('i', { key: 'i', style: { background: '#38bdf8' } }), `还在用 ${formatBytes(live)}`]),
            h('span', { key: 'l2' }, [h('i', { key: 'i', style: { background: '#2dd4bf' } }), `可回收 ${formatBytes(ready)}`]),
            h('span', { key: 'l3' }, [h('i', { key: 'i', style: { background: '#f59e0b' } }), `保护期 ${formatBytes(protectedBytes)}`]),
          ]),
        ]),
      ])
    }

    function StatCards({ state, onReveal }) {
      const kinds = state.counts.kinds || {}
      const readyKinds = kinds.image || {}
      const readyFiles = kinds.file || {}
      const cards = [
        { key: 'ready', cls: 'c-ready', icon: Icon.spark, label: '可以移走', value: formatBytes(state.bytes.ready), foot: `${formatCount(state.counts.ready)} 个可移 · 图片 ${formatCount(readyKinds.ready)} / 文件 ${formatCount(readyFiles.ready)}` },
        { key: 'rescue', cls: 'c-rescue', icon: Icon.shield, label: '备份里还活着', value: `${formatCount(state.counts.rescued)} 个`, foot: '被旧会话备份引用，跳过不搬' },
        { key: 'protect', cls: 'c-protect', icon: Icon.lock, label: '7 天保护期', value: `${formatCount(state.counts.protected)} 个`, foot: '刚生成不久，先留着不动' },
        { key: 'quar', cls: 'c-quar', icon: Icon.archive, label: '隔离夹', value: `${formatCount(state.counts.quarantine)} 个`, foot: `${formatBytes(state.bytes.quarantine)} · 点这里打开`, onClick: onReveal },
      ]
      return h('section', { className: 'oc-stats' }, cards.map((card) =>
        h('div', {
          key: card.key, className: `oc-stat ${card.cls}`, role: card.onClick ? 'button' : undefined,
          tabIndex: card.onClick ? 0 : undefined, onClick: card.onClick,
          onKeyDown: card.onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.onClick() } } : undefined,
          style: card.onClick ? { cursor: 'pointer' } : undefined,
        }, [
          h('div', { key: 'l', className: 'oc-stat-label' }, [h(card.icon, { key: 'i', size: 13 }), card.label]),
          h('div', { key: 'v', className: 'oc-stat-value' }, card.value),
          h('div', { key: 'f', className: 'oc-stat-foot' }, card.foot),
        ]),
      ))
    }

    function Thumb({ item, scope, batch }) {
      const [broken, setBroken] = useState(false)
      const isImage = kindOf(item) === 'image' && String(item.mime || '').startsWith('image/')
      if (!isImage) {
        return h('div', { className: 'oc-thumb oc-thumb-file', style: fileToneVars(item) }, [
          h('div', { key: 'doc', className: 'oc-fart' }, [
            h(Icon.file, { key: 'i', size: 30 }),
            h('span', { key: 'e', className: 'oc-fart-ext' }, extLabel(item)),
            h('span', { key: 'n', className: 'oc-fart-name' }, displayTitle(item)),
          ]),
        ])
      }
      const src = scope === 'quarantine'
        ? `${API}/thumb?scope=quarantine&hash=${item.hash}&batch=${encodeURIComponent(batch || '')}`
        : `${API}/thumb?hash=${item.hash}`
      const label = (item.ext || (item.mime === 'image/png' ? '.png' : '')).replace('.', '').toUpperCase() || 'IMG'
      return h('div', { className: 'oc-thumb' }, [
        !broken && h('img', {
          key: 'img', src, alt: '', loading: 'lazy', decoding: 'async',
          onError: () => setBroken(true),
        }),
        broken && h('div', { key: 'fb', className: 'oc-thumb-fallback' }, [
          h(Icon.fish, { key: 'i', size: 26 }),
          h('span', { key: 't' }, label),
        ]),
      ])
    }

    function Card({ item, index, selected, onToggle }) {
      const locked = item.protected
      const toggle = () => { if (!locked) onToggle(itemId(item)) }
      return h('div', {
        role: 'checkbox', 'aria-checked': selected, 'aria-disabled': locked, tabIndex: 0,
        className: `oc-card${selected ? ' sel' : ''}${locked ? ' locked' : ''}`,
        style: { animationDelay: `${Math.min(index * 18, 220)}ms` },
        onClick: toggle,
        onKeyDown: (e) => { if (!locked && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle() } },
        title: locked ? '7 天保护期内，暂时不能移走' : '点击选择',
      }, [
        h(Thumb, { key: 'thumb', item }),
        h('span', { key: 'badge', className: 'oc-badge' }, extLabel(item)),
        locked && h('span', { key: 'lock', className: 'oc-lock' }, [h(Icon.lock, { key: 'i', size: 11 }), '保护期']),
        !locked && h('span', { key: 'cb', className: 'oc-cbox' }, selected ? h(Icon.check, { key: 'c', size: 13 }) : null),
        h('div', { key: 'meta', className: 'oc-meta' }, [
          h('div', { key: 'top', className: 'oc-meta-top' }, [
            h('span', { key: 'size', className: 'oc-size' }, formatBytes(item.size)),
            h('span', { key: 'age', className: 'oc-date' }, `${item.ageDays} 天前`),
          ]),
          h('div', { key: 'hash', className: 'oc-meta-sub' }, kindOf(item) === 'file'
            ? `${displayTitle(item)}${Array.isArray(item.names) && item.names.length > 1 ? ` · ${item.names.length} 个名字` : ''}`
            : `${shortHash(item.hash)}…`),
          h('div', { key: 'date', className: 'oc-date' }, formatDate(item.mtime)),
        ]),
      ])
    }

    function Empty({ kind, onScan }) {
      const copy = kind === 'quarantine'
        ? { title: '隔离夹是空的', body: '移走的附件会先住在这里，随时可以搬回去。' }
        : { title: '干净得像刚擦过的鱼缸', body: '没有等待清理的孤儿附件。下次删完会话再来看看。' }
      return h('div', { className: 'oc-empty' }, [
        h('div', { key: 'art', className: 'oc-empty-art' }, h(Icon.fish, { key: 'i', size: 44 })),
        h('h3', { key: 't' }, copy.title),
        h('p', { key: 'b' }, copy.body),
        kind !== 'quarantine' && h('button', { key: 'scan', type: 'button', className: 'oc-btn oc-btn-soft', style: { marginTop: '14px' }, onClick: onScan }, [h(Icon.refresh, { key: 'i', size: 14 }), h('span', { key: 't' }, '再扫一遍')]),
      ])
    }

    function QuarantineList({ state, busy, onRestore, onPurge, onPurgeAll }) {
      const items = state.quarantine.items || []
      return h('section', null, [
        h('div', { key: 'head', className: 'oc-qhead' }, [
          h('div', { key: 'copy' }, [
            h('h2', { key: 't' }, '隔离夹'),
            h('p', { key: 'p' }, `共 ${formatCount(state.counts.quarantine)} 个附件 · ${formatBytes(state.bytes.quarantine)}。还原是原样搬回，删除才是真删。满 ${state.retentionDays || 30} 天自动清空。`),
          ]),
          h('button', {
            key: 'all', type: 'button', className: 'oc-btn oc-btn-danger', disabled: busy || items.length === 0,
            onClick: onPurgeAll,
          }, [h(Icon.trash, { key: 'i', size: 14 }), h('span', { key: 't' }, '清空隔离夹')]),
        ]),
        items.length === 0
          ? h(Empty, { key: 'empty', kind: 'quarantine' })
          : h('div', { key: 'list', className: 'oc-qlist' }, items.map((item) =>
            h('div', { key: `${item.batch}:${itemId(item)}`, className: 'oc-qrow' }, [
              h('div', { key: 'thumb', className: 'oc-qthumb' }, h(Thumb, { item, scope: 'quarantine', batch: item.batch })),
              h('div', { key: 'info', className: 'oc-qinfo' }, [
                h('div', { key: 'h', className: `oc-qhash${kindOf(item) === 'file' ? ' oc-qfile' : ''}` }, kindOf(item) === 'file' ? displayTitle(item) : `${item.hash.slice(0, 20)}…`),
                h('div', { key: 's', className: 'oc-qsub' }, `${formatBytes(item.size)} · ${Array.isArray(item.names) && item.names.length > 1 ? `${item.names.length} 个名字 · ` : ''}${item.batch || '—'} · ${formatDate(item.removedAt)}`),
              ]),
              h('div', { key: 'actions', className: 'oc-qactions' }, [
                h('button', { key: 'restore', type: 'button', className: 'oc-btn oc-btn-soft', disabled: busy, onClick: () => onRestore(item) }, [h(Icon.restore, { key: 'i', size: 13 }), h('span', { key: 't' }, '还原')]),
                h('button', { key: 'purge', type: 'button', className: 'oc-btn oc-btn-danger', disabled: busy, onClick: () => onPurge(item) }, [h(Icon.trash, { key: 'i', size: 13 }), h('span', { key: 't' }, '删除')]),
              ]),
            ]),
          )),
      ])
    }

    function Modal({ modal, state, busy, onCancel, onConfirm, checked, onChecked }) {
      if (!modal) return null
      const isPurge = modal.kind === 'purge' || modal.kind === 'purgeAll'
      const count = modal.count || 0
      const bytes = modal.bytes || 0
      const title = modal.kind === 'quarantine'
        ? `把 ${count} 个附件搬进隔离夹？`
        : modal.kind === 'restore'
          ? `还原 ${count} 个附件？`
          : modal.kind === 'purgeAll'
            ? '清空整个隔离夹？'
            : `永久删除这 ${count} 个附件？`
      const body = modal.kind === 'quarantine'
        ? '它们会离开附件库，搬进隔离夹。不是删除，随时可以还原。搬之前会再检查一遍引用，备份里还在用的不会动。'
        : modal.kind === 'restore'
          ? '原样搬回附件库，之前引用过它们的旧会话就能重新打开这些附件。'
          : modal.kind === 'purgeAll'
            ? `隔离夹里的 ${count} 个附件会直接从硬盘删除，无法撤销。`
            : '只删除隔离夹里的这一份，无法撤销。确认它不是还需要的东西。'
      return h('div', {
        className: 'oc-overlay', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onCancel() },
      }, h('div', { className: 'oc-modal', role: 'dialog', 'aria-modal': 'true' }, [
        h('div', { key: 'icon', className: `oc-modal-icon${isPurge ? ' danger' : ''}` }, h(isPurge ? Icon.alert : Icon.archive, { size: 20 })),
        h('h3', { key: 'title' }, title),
        h('p', { key: 'body' }, body),
        h('div', { key: 'summary', className: 'oc-modal-summary' }, [
          h('span', { key: 'c', className: 'oc-pill' }, `${formatCount(count)} 个`),
          h('span', { key: 'b', className: 'oc-pill' }, formatBytes(bytes)),
          isPurge && h('span', { key: 'w', className: 'oc-pill warn' }, '不可撤销'),
        ]),
        isPurge && h('label', { key: 'check', className: 'oc-check' }, [
          h('input', { key: 'i', type: 'checkbox', checked, onChange: (e) => onChecked(e.target.checked) }),
          h('span', { key: 't' }, '我知道删除后无法恢复，确定要删。'),
        ]),
        h('div', { key: 'actions', className: 'oc-modal-actions' }, [
          h('button', { key: 'cancel', type: 'button', className: 'oc-btn oc-btn-soft', onClick: onCancel, disabled: busy }, '先不'),
          h('button', {
            key: 'ok', type: 'button',
            className: `oc-btn ${isPurge ? 'oc-btn-danger' : 'oc-btn-primary'}`,
            style: isPurge ? undefined : { background: 'var(--dsw-alias-label-primary, #1d2430)', color: 'var(--dsw-alias-bg-base, #fff)' },
            disabled: busy || (isPurge && !checked),
            onClick: onConfirm,
          }, busy ? '处理中…' : (isPurge ? '确认删除' : '确认')),
        ]),
      ]))
    }

    const WS_CATS = {
      temp: { label: '临时', cls: 'temp' },
      cache: { label: '缓存', cls: 'cache' },
      build: { label: '中间产物', cls: 'build' },
      log: { label: '日志', cls: 'log' },
      backup: { label: '备份', cls: 'backup' },
    }

    const WS_REC = {
      delete: { label: '建议删除', cls: 'del', vcls: 'v-del' },
      review: { label: '看一眼再定', cls: 'rev', vcls: 'v-rev' },
      keep: { label: '建议保留', cls: 'keep', vcls: 'v-keep' },
    }

    function formatDateTime(iso) {
      if (!iso) return '—'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '—'
      return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    }

    function WorkspaceTrashModal({ modal, busy, checked, onChecked, onCancel, onConfirm }) {
      if (!modal) return null
      return h('div', {
        className: 'oc-overlay', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onCancel() },
      }, h('div', { className: 'oc-modal', role: 'dialog', 'aria-modal': 'true' }, [
        h('div', { key: 'icon', className: 'oc-modal-icon danger' }, h(Icon.trash, { size: 20 })),
        h('h3', { key: 'title' }, `把 ${modal.count} 项送进系统回收站？`),
        h('p', { key: 'body' }, '这些是你标了「可删除」的项。它们会从工作区消失，先进 Windows 系统回收站——一般还能从回收站还原，但这里没有插件的「隔离夹」兜底。不是永久删除，也请确认不是还要用的东西。'),
        h('div', { key: 'summary', className: 'oc-modal-summary' }, [
          h('span', { key: 'c', className: 'oc-pill' }, `${formatCount(modal.count)} 项`),
          h('span', { key: 'b', className: 'oc-pill' }, formatBytes(modal.bytes)),
          modal.backupCount > 0 && h('span', { key: 'w', className: 'oc-pill warn' }, `含 ${modal.backupCount} 项备份`),
        ]),
        h('label', { key: 'check', className: 'oc-check' }, [
          h('input', { key: 'i', type: 'checkbox', checked, onChange: (e) => onChecked(e.target.checked) }),
          h('span', { key: 't' }, '我确认这些都是不要的，送进回收站。'),
        ]),
        h('div', { key: 'actions', className: 'oc-modal-actions' }, [
          h('button', { key: 'cancel', type: 'button', className: 'oc-btn oc-btn-soft', onClick: onCancel, disabled: busy }, '再想想'),
          h('button', {
            key: 'ok', type: 'button', className: 'oc-btn oc-btn-danger',
            disabled: busy || !checked, onClick: onConfirm,
          }, busy ? '正在送…' : '送进回收站'),
        ]),
      ]))
    }

    const SORT_OPTIONS = [
      { value: 'rec-first', label: '软件建议优先' },
      { value: 'size-desc', label: '大小：从大到小' },
      { value: 'size-asc', label: '大小：从小到大' },
      { value: 'time-desc', label: '日期：从近到远' },
      { value: 'time-asc', label: '日期：从远到近' },
    ]

    function sortByMode(list, sort) {
      const time = (item) => new Date(item.mtime).getTime() || 0
      const tie = (a, b) => String(a.relPath || a.hash || '').localeCompare(String(b.relPath || b.hash || ''), 'zh-CN')
      const next = [...list]
      if (sort === 'rec-first') {
        const rank = { delete: 0, review: 1, keep: 2 }
        return next.sort((a, b) => (rank[a.recommendation] ?? 1) - (rank[b.recommendation] ?? 1) || b.size - a.size || tie(a, b))
      }
      if (sort === 'size-asc') return next.sort((a, b) => a.size - b.size || tie(a, b))
      if (sort === 'time-asc') return next.sort((a, b) => time(a) - time(b) || tie(a, b))
      if (sort === 'time-desc') return next.sort((a, b) => time(b) - time(a) || tie(a, b))
      return next.sort((a, b) => b.size - a.size || tie(a, b))
    }

    function WsContentsDetail({ item }) {
      const c = item.contents || {}
      const kpis = [
        h('span', { key: 'size', className: 'oc-wskpi' }, ['体积 ', h('b', { key: 'v' }, formatBytes(item.size))]),
        h('span', { key: 'fc', className: 'oc-wskpi' }, [item.type === 'dir' ? '文件总数 ' : '文件 ', h('b', { key: 'v' }, `${formatCount(c.extCount ?? item.fileCount)} 个`)]),
      ]
      if (item.type === 'dir') {
        kpis.push(h('span', { key: 'doc', className: 'oc-wskpi' }, ['文档/表格 ', h('b', { key: 'v' }, `${formatCount(c.officeCount || 0)} 个`)]))
        kpis.push(h('span', { key: 'code', className: 'oc-wskpi' }, ['代码/脚本 ', h('b', { key: 'v' }, `${formatCount(c.codeCount || 0)} 个`)]))
        kpis.push(h('span', { key: 'rt', className: 'oc-wskpi' }, ['运行库散件占 ', h('b', { key: 'v' }, `${c.runtimePct || 0}%`)]))
      }
      const exts = c.topExts || []
      const tops = c.topFolders || []
      const samples = c.samples || []
      return h('div', { className: 'oc-wsdetail' }, [
        h('div', { key: 'kpis', className: 'oc-wsdetail-kpis' }, kpis),
        exts.length > 0 && h('div', { key: 'exts' }, [
          h('div', { key: 'h', className: 'oc-wssec' }, '里面最多的文件类型'),
          h('div', { key: 'b' }, exts.map((e) => h('span', { key: e.ext, className: 'oc-wsext' }, `${e.ext} ${formatCount(e.count)}`))),
        ]),
        tops.length > 0 && h('div', { key: 'tops' }, [
          h('div', { key: 'h', className: 'oc-wssec' }, '主要子文件夹（按大小排前几个）'),
          h('div', { key: 'b', className: 'oc-wstop' }, tops.map((t) => h('div', { key: t.name, className: 'oc-wstop-row' }, [
            h('span', { key: 'n', className: 'oc-wstop-name' }, `${t.name}/`),
            h('span', { key: 's', className: 'oc-wstop-meta' }, `${formatBytes(t.size)} · ${formatCount(t.files)} 个文件 · ${t.ageDays <= 0 ? '今天刚动过' : `${t.ageDays} 天没动`}`),
            h('span', { key: 'k', className: 'oc-wstop-note' }, t.kindNote),
          ]))),
        ]),
        samples.length > 0 && h('div', { key: 'smp' }, [
          h('div', { key: 'h', className: 'oc-wssec' }, '挑几行给你看里面大概装的是啥（相对这个目录的路径）'),
          h('div', { key: 'b', className: 'oc-wssamples' }, samples.map((s, i) => h('span', { key: `${i}:${s}`, title: s }, s))),
        ]),
        h('div', { key: 'foot', className: 'oc-wsdetail-foot' },
          '判断只看了文件名、扩展名、目录结构、大小和最后改动时间，再跟「交付」目录对了一下成品名——没读文件正文、没联网。拿不准就点右侧文件夹图标去资源管理器亲眼看看。'),
      ])
    }

    function WorkspaceAudit() {
      const [ws, setWs] = useState(null)
      const [loading, setLoading] = useState(true)
      const [scanning, setScanning] = useState(false)
      const [error, setError] = useState('')
      const [busyId, setBusyId] = useState(null)
      const [busy, setBusy] = useState(false)
      const [toast, setToast] = useState(null)
      const [rf, setRf] = useState('all')
      const [dfilter, setDfilter] = useState('all')
      const [catFilter, setCatFilter] = useState('all')
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState('rec-first')
      const [modal, setModal] = useState(null)
      const [checked, setChecked] = useState(false)
      const [expanded, setExpanded] = useState({})
      const aliveRef = useRef(true)

      useEffect(() => {
        aliveRef.current = true
        return () => { aliveRef.current = false }
      }, [])

      const showToast = useCallback((message, kind = 'ok') => {
        setToast({ message, kind, id: Date.now() })
      }, [])

      useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), kindTimeout(toast))
        return () => clearTimeout(timer)
      }, [toast])

      function kindTimeout(t) { return t.kind === 'err' ? 5200 : 3600 }

      useEffect(() => {
        if (!modal) return undefined
        const onKey = (e) => { if (e.key === 'Escape' && !busy) { setModal(null); setChecked(false) } }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [modal, busy])

      const load = useCallback(async (force = false) => {
        setError('')
        if (force) setScanning(true)
        try {
          const data = force
            ? await api('workspace/scan', { method: 'POST', body: '{}' })
            : await api('workspace/state')
          if (!aliveRef.current) return
          setWs(data.state)
        } catch (err) {
          if (aliveRef.current) setError(err.message || '巡检失败')
        } finally {
          if (aliveRef.current) { setLoading(false); setScanning(false) }
        }
      }, [])

      useEffect(() => { load(false) }, [load])

      const decide = useCallback(async (item, next) => {
        if (busyId || busy || scanning) return
        const decision = item.decision === next ? null : next
        setBusyId(item.id)
        try {
          const data = await api('workspace/decide', {
            method: 'POST', body: JSON.stringify({ id: item.id, decision }),
          })
          if (!aliveRef.current) return
          setWs(data.state)
          if (decision === 'delete') showToast('已标为可删除。不会自动动，点右上角「送进回收站」并二次确认才会移走。')
          else if (decision === 'keep') showToast('已标为保留，不会进回收站。再点一次可取消标记。')
        } catch (err) {
          if (aliveRef.current) showToast(`标记没存上：${err.message}`, 'err')
        } finally {
          if (aliveRef.current) setBusyId(null)
        }
      }, [busyId, busy, scanning, showToast])

      const reveal = useCallback(async (item) => {
        if (busyId || busy) return
        setBusyId(item.id)
        try {
          const res = await api('workspace/reveal', { method: 'POST', body: JSON.stringify({ id: item.id }) })
          if (res.ok && aliveRef.current) showToast('已在资源管理器打开所在位置。')
          else if (aliveRef.current) showToast('资源管理器没打开，可以照上面的相对路径自己找一下。', 'err')
        } catch (err) {
          if (aliveRef.current) showToast(`打不开：${err.message}`, 'err')
        } finally {
          if (aliveRef.current) setBusyId(null)
        }
      }, [busyId, busy, showToast])

      const items = useMemo(() => ws?.items || [], [ws])
      const filtered = useMemo(() => {
        let list = items
        if (rf !== 'all') list = list.filter((item) => (item.recommendation || 'review') === rf)
        if (dfilter === 'undecided') list = list.filter((item) => !item.decision)
        else if (dfilter === 'delete') list = list.filter((item) => item.decision === 'delete')
        else if (dfilter === 'keep') list = list.filter((item) => item.decision === 'keep')
        if (catFilter !== 'all') list = list.filter((item) => item.category === catFilter)
        const q = query.trim().toLowerCase()
        if (q) {
          const reasons = Array.isArray(item.reasons) ? item.reasons.join(' ') : ''
          list = list.filter((item) => `${item.name} ${item.relPath} ${item.workspace} ${item.verdict || ''} ${reasons} ${WS_CATS[item.category]?.label || ''}`.toLowerCase().includes(q))
        }
        return sortByMode(list, sort)
      }, [items, rf, dfilter, catFilter, query, sort])

      const openTrash = () => {
        const targets = items.filter((item) => item.decision === 'delete')
        if (!targets.length) return
        setChecked(false)
        setModal({
          count: targets.length,
          bytes: targets.reduce((sum, item) => sum + item.size, 0),
          backupCount: targets.filter((item) => item.category === 'backup').length,
          ids: targets.map((item) => item.id),
        })
      }

      const doTrash = async () => {
        if (!modal || busy) return
        setBusy(true)
        try {
          const data = await api('workspace/trash', { method: 'POST', body: JSON.stringify({ ids: modal.ids }) })
          const result = data.result || {}
          const skipped = result.skipped || []
          if (aliveRef.current) {
            setWs(data.state)
            setModal(null)
            setChecked(false)
            if (result.moved > 0) {
              showToast(`已把 ${formatCount(result.moved)} 项送进系统回收站，腾出 ${formatBytes(result.bytes || 0)}${skipped.length ? `，跳过 ${skipped.length} 项` : ''}。`)
            } else {
              showToast(`没有送进回收站：${skipped[0]?.message || '这些项可能已经不在了，重新巡检看看'}。`, 'err')
            }
          }
        } catch (err) {
          if (aliveRef.current) showToast(`没送成：${err.message}`, 'err')
        } finally {
          if (aliveRef.current) setBusy(false)
        }
      }

      if (loading && !ws) {
        return h('div', { className: 'oc-wsa' }, h('div', { className: 'oc-loading' }, [
          h('div', { key: 's', className: 'oc-spinner' }),
          h('div', { key: 't' }, '正在翻工作区里的临时和备份文件…'),
        ]))
      }

      if (error && !ws) {
        return h('div', { className: 'oc-wsa' }, h('div', { className: 'oc-error' }, [
          h('h3', { key: 't' }, '工作区巡检没跑起来'),
          h('p', { key: 'p' }, `${error}。先确认「聊天附件清道夫」的 Host 端也启用了，再试一次。`),
          h('button', { key: 'b', type: 'button', className: 'oc-btn oc-btn-soft', onClick: () => load(true) }, '重试'),
        ]))
      }

      if (!ws) return null
      const counts = ws.counts
      const busyAll = busy || scanning
      const deleteCount = counts.delete || 0
      const recChips = [
        { key: 'all', label: '全部', n: counts.total },
        { key: 'delete', label: '建议删除', n: counts.recDelete ?? items.filter((i) => i.recommendation === 'delete').length },
        { key: 'review', label: '看一眼再定', n: counts.recReview ?? items.filter((i) => i.recommendation === 'review').length },
        { key: 'keep', label: '建议保留', n: counts.recKeep ?? items.filter((i) => i.recommendation === 'keep').length },
      ]
      const chips = [
        { key: 'all', label: '全部', n: counts.total },
        { key: 'undecided', label: '待决定', n: counts.undecided },
        { key: 'delete', label: '可删除', n: counts.delete },
        { key: 'keep', label: '保留', n: counts.keep },
      ]
      const backupCount = ws.counts.byCategory?.backup?.count || 0

      return h(React.Fragment, null, [
        h('section', { key: 'wsa', className: 'oc-wsa' }, [
          h('div', { key: 'head', className: 'oc-wsa-head' }, [
              h('div', { key: 'copy' }, [
                h('h2', { key: 't' }, '工作区巡检'),
                h('p', { key: 'p' }, '把名字像临时、备份、缓存、构建产物的东西找出来，再看一眼里面装的是文档、源码还是运行库，给你三档建议：建议删除 / 看一眼再定 / 建议保留。'),
              ]),
            h('div', { key: 'acts', className: 'oc-wsa-actions' }, [
              h('button', {
                key: 'scan', type: 'button', className: 'oc-btn oc-btn-soft', disabled: scanning || busy, onClick: () => load(true),
              }, [h(Icon.refresh, { key: 'i', size: 14, className: scanning ? 'oc-spin-ico' : undefined }), h('span', { key: 't' }, scanning ? '正在巡检…' : '重新巡检')]),
              h('button', {
                key: 'trash', type: 'button', className: 'oc-btn oc-btn-danger', disabled: deleteCount === 0 || scanning || busy, onClick: openTrash,
              }, [h(Icon.trash, { key: 'i', size: 14 }), h('span', { key: 't' }, deleteCount > 0 ? `送进回收站（${formatCount(deleteCount)}）` : '送进回收站')]),
            ]),
          ]),
          h('div', { key: 'ws', className: 'oc-wsa-ws' }, (ws.workspaces || []).length === 0
            ? [h('span', { key: 'none', className: 'oc-ws-chip' }, '还没登记任何工作区')]
            : (ws.workspaces || []).map((w, i) => h('span', {
              key: `${w.name}:${i}`, className: `oc-ws-chip${w.error ? ' err' : ''}`,
              title: w.error || `${w.name}：发现 ${w.candidateCount} 项，共 ${formatBytes(w.candidateBytes)}`,
            }, w.error
              ? [h('span', { key: 'n' }, w.name), ' · ', w.error]
              : [
                h('span', { key: 'n' }, w.name),
                h('b', { key: 'c' }, `${formatCount(w.candidateCount)} 项`),
                h('span', { key: 's' }, formatBytes(w.candidateBytes)),
              ]))),
          h('div', { key: 'stats', className: 'oc-wsa-stats' }, [
            h('div', { key: 'total', className: 'oc-wsa-tile t-total' }, [
              h('div', { key: 'k', className: 'k' }, '共发现'), h('div', { key: 'v', className: 'v' }, `${formatCount(counts.total)} 项`), h('div', { key: 'f', className: 'f' }, `${formatBytes(counts.totalBytes)} · 备份 ${formatCount(backupCount)} 项`),
            ]),
            h('div', { key: 'wait', className: 'oc-wsa-tile t-wait' }, [
              h('div', { key: 'k', className: 'k' }, '还没决定'), h('div', { key: 'v', className: 'v' }, formatCount(counts.undecided)), h('div', { key: 'f', className: 'f' }, formatBytes(counts.undecidedBytes)),
            ]),
            h('div', { key: 'del', className: 'oc-wsa-tile t-del' }, [
              h('div', { key: 'k', className: 'k' }, '标了可删除'), h('div', { key: 'v', className: 'v' }, formatCount(counts.delete)), h('div', { key: 'f', className: 'f' }, formatBytes(counts.deleteBytes)),
            ]),
            h('div', { key: 'keep', className: 'oc-wsa-tile t-keep' }, [
              h('div', { key: 'k', className: 'k' }, '标了保留'), h('div', { key: 'v', className: 'v' }, formatCount(counts.keep)), h('div', { key: 'f', className: 'f' }, formatBytes(counts.keepBytes)),
            ]),
          ]),
            h('div', { key: 'note', className: 'oc-wsa-note' }, [
              h(Icon.shield, { key: 'i', size: 14 }),
              h('div', { key: 't' }, [
                h('b', { key: 'b' }, '建议只是建议，绝不自动帮你标，更不自动删。'),
                ' 软件只看文件名、类型、大小、改动时间和「交付」目录对账来判断（纯本地，不读正文、不联网）。点「里面有啥」能展开看理由和里面装的啥。只有你亲手点「可删除」，再点右上角「送进回收站」并二次确认后，才会送进 Windows 系统回收站。',
                backupCount > 0 ? ` 备份 ${formatCount(backupCount)} 项软件默认建议保留，但你有最终决定权。` : '',
              ]),
            ]),
            h('div', { key: 'toolbar', className: 'oc-toolbar oc-wsa-toolbar' }, [
              h('div', { key: 'recbar', className: 'oc-filters', style: { marginBottom: '8px', width: '100%', alignItems: 'center' } }, [
                h('span', { key: 'lab', className: 'oc-ws-mylab' }, '软件建议：'),
                ...recChips.map((c) => h('button', {
                  key: c.key, type: 'button', className: `oc-chip${rf === c.key ? ' on' : ''}`, onClick: () => setRf(c.key),
                }, `${c.label} ${formatCount(c.n || 0)}`)),
              ]),
              h('div', { key: 'chips', className: 'oc-filters', style: { marginBottom: 0 } }, [
                h('span', { key: 'lab', className: 'oc-ws-mylab' }, '我的标记：'),
                ...chips.map((c) =>
                  h('button', {
                    key: c.key, type: 'button', className: `oc-chip${dfilter === c.key ? ' on' : ''}`, onClick: () => setDfilter(c.key),
                  }, `${c.label} ${formatCount(c.n || 0)}`)),
              ]),
              h('div', { key: 'tools', className: 'oc-tools' }, [
                h('label', { key: 'search', className: 'oc-search' }, [
                  h(Icon.search, { key: 'i', size: 14 }),
                  h('input', { key: 'in', value: query, onChange: (e) => setQuery(e.target.value), placeholder: '搜文件名 / 理由 / 类型', spellCheck: false }),
                ]),
              h('select', { key: 'cat', className: 'oc-select', value: catFilter, onChange: (e) => setCatFilter(e.target.value), 'aria-label': '类别' }, [
                h('option', { key: 'all', value: 'all' }, '全部类别'),
                h('option', { key: 'temp', value: 'temp' }, '临时'),
                h('option', { key: 'cache', value: 'cache' }, '缓存'),
                h('option', { key: 'build', value: 'build' }, '中间产物 / 预览'),
                h('option', { key: 'log', value: 'log' }, '日志'),
                h('option', { key: 'backup', value: 'backup' }, '备份'),
              ]),
              h('select', { key: 'sort', className: 'oc-select', value: sort, onChange: (e) => setSort(e.target.value), 'aria-label': '排序' },
                SORT_OPTIONS.map((option) => h('option', { key: option.value, value: option.value }, option.label))),
            ]),
          ]),
          filtered.length === 0
            ? h('div', { key: 'empty', className: 'oc-empty' }, [
              h('div', { key: 'art', className: 'oc-empty-art' }, h(Icon.fish, { key: 'i', size: 44 })),
              h('h3', { key: 't' }, items.length === 0 ? '工作区清清爽爽' : '这一栏没有符合条件的项'),
              h('p', { key: 'b' }, items.length === 0 ? '没发现名字像临时、缓存、构建中间产物、日志或备份的东西。' : '换个筛选、清空搜索再看看。'),
            ])
            : h('div', { key: 'list', className: 'oc-wsa-list' }, filtered.map((item) => {
              const cat = WS_CATS[item.category] || { label: item.category || '其他', cls: 'log' }
              const rec = WS_REC[item.recommendation] || WS_REC.review
              const isDir = item.type === 'dir'
              const isBusyRow = busyId === item.id
              const isOpen = !!expanded[item.id]
              const meta = `${isDir ? `整个文件夹 · ${formatCount(item.fileCount)} 个文件` : '单个文件'} · ${formatBytes(item.size)} · 最近改动 ${formatDate(item.mtime)}（${item.ageDays} 天前）`
              const reasonList = Array.isArray(item.reasons) && item.reasons.length > 0
                ? item.reasons
                : [item.reason || '']
              return h('div', { key: item.id, className: `oc-wsrow${item.decision ? ` is-${item.decision}` : ''}` }, [
                h('div', { key: 'icon', className: 'oc-wsicon' }, h(isDir ? Icon.folder : Icon.file, { size: 19 })),
                h('div', { key: 'info', className: 'oc-wsinfo' }, [
                  h('div', { key: 'name', className: 'oc-wsname' }, [
                    h('span', { key: 't', className: 'oc-ws-title' }, item.name),
                    h('span', { key: 'cat', className: `oc-wstag t-${cat.cls}` }, cat.label),
                    h('span', { key: 'rec', className: `oc-wsrec-pill ${rec.cls}` }, `软件：${rec.label}`),
                  ]),
                  h('div', { key: 'path', className: 'oc-wspath', title: `${item.workspace} / ${item.relPath}` }, `${item.workspace} / ${item.relPath}`),
                  h('div', { key: 'meta', className: 'oc-wsmeta' }, meta),
                  item.verdict
                    ? h('div', { key: 'verdict', className: `oc-wsverdict ${rec.vcls}` }, item.verdict)
                    : null,
                  h('ul', { key: 'reasons', className: 'oc-wsreasons' }, reasonList.map((r, ri) => h('li', { key: ri }, r))),
                  item.note && h('div', { key: 'note', className: 'oc-wsreason' }, `补充：${item.note}`),
                  item.staleDecision && h('div', { key: 'stale', className: 'oc-ws-stale' }, '上次标过，但扫描后发现内容变过，旧标记已作废，请重新确认。'),
                  h('button', {
                    key: 'exp', type: 'button',
                    className: `oc-wsexpand${isOpen ? ' open' : ''}`,
                    'aria-expanded': isOpen ? 'true' : 'false',
                    onClick: () => setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] })),
                  }, [
                    h('span', { key: 'a', className: 'arw' }, '▸'),
                    h('span', { key: 't' }, isOpen ? '收起「里面有啥」' : '展开「里面有啥」'),
                  ]),
                  isOpen && h(WsContentsDetail, { key: 'detail', item }),
                ]),
                h('div', { key: 'acts', className: 'oc-wsactions' }, [
                  h('button', {
                    key: 'keep', type: 'button', disabled: isBusyRow || busyAll,
                    className: `oc-wsvote keep${item.decision === 'keep' ? ' on' : ''}`,
                    title: item.decision === 'keep' ? '再点一次取消标记' : '标为保留',
                    onClick: () => decide(item, 'keep'),
                  }, [item.decision === 'keep' ? h(Icon.check, { key: 'c', size: 12 }) : null, h('span', { key: 't' }, item.decision === 'keep' ? '已标保留' : '保留')]),
                  h('button', {
                    key: 'del', type: 'button', disabled: isBusyRow || busyAll,
                    className: `oc-wsvote del${item.decision === 'delete' ? ' on' : ''}`,
                    title: item.decision === 'delete' ? '再点一次取消标记' : '标为可删除（不会自动删）',
                    onClick: () => decide(item, 'delete'),
                  }, [item.decision === 'delete' ? h(Icon.check, { key: 'c', size: 12 }) : null, h('span', { key: 't' }, item.decision === 'delete' ? '已标可删除' : '可删除')]),
                  h('button', {
                    key: 'open', type: 'button', disabled: isBusyRow || busyAll,
                    className: 'oc-btn oc-btn-soft oc-wsopen', title: '在资源管理器里打开所在位置', 'aria-label': '打开所在位置',
                    onClick: () => reveal(item),
                  }, h(Icon.folder, { size: 14 })),
                ]),
              ])
            })),
          h('div', { key: 'foot', className: 'oc-wsa-foot' }, [
            h('span', { key: 'l' }, `上次巡检 ${formatDateTime(ws.scannedAt)} · 用时 ${ws.elapsedMs} ms · 只看登记的工作区`),
            h('span', { key: 'r' }, '点一下标记，再点一下取消 · 送进回收站前会二次确认'),
          ]),
        ]),
        h(WorkspaceTrashModal, {
          key: 'modal', modal, busy, checked,
          onChecked: setChecked,
          onCancel: () => { if (!busy) { setModal(null); setChecked(false) } },
          onConfirm: doTrash,
        }),
        toast && h('div', { key: 'toast', className: `oc-toast${toast.kind === 'err' ? ' err' : ''}` }, [
          h(toast.kind === 'err' ? Icon.alert : Icon.check, { key: 'i', size: 14 }),
          h('span', { key: 't' }, toast.message),
        ]),
      ])
    }

    function Page() {
      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(true)
      const [scanning, setScanning] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [tab, setTab] = useState('orphans')
      const [filter, setFilter] = useState('ready')
      const [kindFilter, setKindFilter] = useState('all')
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState('size-desc')
      const [selected, setSelected] = useState(() => new Set())
      const [modal, setModal] = useState(null)
      const [confirmChecked, setConfirmChecked] = useState(false)
      const [toast, setToast] = useState(null)
      const [copied, setCopied] = useState(false)
      const aliveRef = useRef(true)

      useEffect(() => {
        aliveRef.current = true
        return () => { aliveRef.current = false }
      }, [])

      const showToast = useCallback((message, kind = 'ok') => {
        setToast({ message, kind, id: Date.now() })
      }, [])

      useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), 4200)
        return () => clearTimeout(timer)
      }, [toast])

      useEffect(() => {
        if (!modal) return undefined
        const onKey = (e) => { if (e.key === 'Escape' && !busy) { setModal(null); setConfirmChecked(false) } }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [modal, busy])

      const applyState = useCallback((next) => {
        setState(next)
        setSelected((prev) => {
          const exists = new Set(next.orphans.filter((item) => !item.protected).map(itemId))
          const kept = new Set([...prev].filter((id) => exists.has(id)))
          return kept
        })
      }, [])

      const load = useCallback(async (force = false) => {
        setError('')
        if (force) setScanning(true)
        try {
          const data = force ? await api('scan', { method: 'POST', body: '{}' }) : await api('state')
          const next = data.state
          if (!aliveRef.current) return
          applyState(next)
          if (next?.autoPurged?.removed > 0) {
            showToast(`顺手清掉了 ${next.autoPurged.removed} 个满 30 天的隔离附件。`)
          }
        } catch (err) {
          if (aliveRef.current) setError(err.message || '扫描失败')
        } finally {
          if (aliveRef.current) { setLoading(false); setScanning(false) }
        }
      }, [applyState, showToast])

      useEffect(() => { load(false) }, [load])

      const runScan = useCallback(async () => {
        if (scanning || busy) return
        await load(true)
      }, [load, scanning, busy])

      const readyItems = useMemo(() => (state?.orphans || []).filter((item) => !item.protected), [state])
      const items = useMemo(() => {
        if (!state) return []
        let list = state.orphans
        if (filter === 'ready') list = list.filter((item) => !item.protected)
        if (filter === 'protected') list = list.filter((item) => item.protected)
        if (kindFilter !== 'all') list = list.filter((item) => kindOf(item) === kindFilter)
        const q = query.trim().toLowerCase()
        if (q) {
          list = list.filter((item) => {
            const names = Array.isArray(item.names) ? item.names.join(' ') : ''
            const text = `${item.hash} ${item.mime || ''} ${item.ext || ''} ${item.fileName || ''} ${names}`.toLowerCase()
            return text.includes(q)
          })
        }
        return sortByMode(list, sort)
      }, [state, filter, kindFilter, query, sort])

      const selectedItems = useMemo(() => (state?.orphans || []).filter((item) => selected.has(itemId(item)) && !item.protected), [state, selected])
      const selectedBytes = selectedItems.reduce((sum, item) => sum + item.size, 0)
      const allReadySelected = readyItems.length > 0 && readyItems.every((item) => selected.has(itemId(item)))

      const toggle = useCallback((id) => {
        setSelected((prev) => {
          const next = new Set(prev)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      }, [])

      const toggleAll = () => {
        if (allReadySelected) setSelected(new Set())
        else setSelected(selectAllReady(state.orphans))
      }

      const openQuarantine = (picked) => {
        const ids = new Set((picked || []).map((entry) => typeof entry === 'string' ? entry : itemId(entry)))
        const list = state.orphans.filter((item) => (ids.has(itemId(item)) || ids.has(item.hash)) && !item.protected)
        if (list.length === 0) return
        setConfirmChecked(false)
        setModal({
          kind: 'quarantine',
          items: list.map((item) => ({ hash: item.hash, kind: kindOf(item) })),
          count: list.length,
          bytes: list.reduce((sum, item) => sum + item.size, 0),
        })
      }

      const openPurge = (item) => {
        setConfirmChecked(false)
        setModal({ kind: 'purge', items: [{ hash: item.hash, kind: kindOf(item), batch: item.batch }], count: 1, bytes: item.size })
      }

      const openPurgeAll = () => {
        if (!state?.quarantine.items?.length) return
        setConfirmChecked(false)
        setModal({ kind: 'purgeAll', count: state.counts.quarantine, bytes: state.bytes.quarantine })
      }

      const doQuarantine = async () => {
        if (!modal || busy) return
        setBusy(true)
        try {
          const data = await api('quarantine', { method: 'POST', body: JSON.stringify({ items: modal.items, hashes: modal.items.map((item) => item.hash) }) })
          applyState(data.state)
          const moved = data.result?.moved || 0
          const skipped = data.result?.skipped?.filter((s) => s.reason === 'protected').length || 0
          showToast(`已搬走 ${moved} 个附件${skipped ? `，跳过 ${skipped} 个保护期` : ''}。想反悔就去隔离夹还原。`)
          setModal(null)
        } catch (err) { showToast(`没搬成：${err.message}`, 'err') } finally { setBusy(false) }
      }

      const doRestore = async (item) => {
        if (busy) return
        setBusy(true)
        try {
          const data = await api('restore', { method: 'POST', body: JSON.stringify({ items: [{ hash: item.hash, kind: kindOf(item), batch: item.batch }] }) })
          applyState(data.state)
          showToast('已经原样搬回附件库。')
        } catch (err) { showToast(`没还原成：${err.message}`, 'err') } finally { setBusy(false) }
      }

      const doPurge = async () => {
        if (!modal || busy) return
        setBusy(true)
        try {
          const body = modal.kind === 'purgeAll'
            ? { all: true }
            : { items: modal.items }
          const data = await api('purge', { method: 'POST', body: JSON.stringify(body) })
          applyState(data.state)
          showToast(`已删除 ${data.result?.removed || 0} 个附件，腾出 ${formatBytes(data.result?.bytes || 0)}。`)
          setModal(null)
        } catch (err) { showToast(`没删成：${err.message}`, 'err') } finally { setBusy(false) }
      }

      const reveal = async () => {
        try {
          const res = await api('reveal', { method: 'POST', body: '{}' })
          if (res.ok) {
            showToast('已在资源管理器打开隔离夹。')
            return
          }
          try { await navigator.clipboard.writeText(res.path || state.paths.quarantine) } catch { /* ignore */ }
          showToast('资源管理器没打开，隔离夹路径已复制，粘到地址栏就行。', 'err')
        } catch (err) { showToast(`打不开：${err.message}`, 'err') }
      }

      const copyPath = async () => {
        try {
          await navigator.clipboard.writeText(state.paths.quarantine)
          setCopied(true)
          setTimeout(() => setCopied(false), 1600)
        } catch { showToast('复制失败，可以手动选中路径。', 'err') }
      }

      if (loading && !state) {
        return h('div', { className: 'oc-page' }, h('div', { className: 'oc-inner oc-loading' }, [
          h('div', { key: 's', className: 'oc-spinner' }),
          h('div', { key: 't' }, '正在翻附件库和会话记录…'),
        ]))
      }

      if (error && !state) {
        return h('div', { className: 'oc-page' }, h('div', { className: 'oc-inner' },
          h('div', { className: 'oc-error' }, [
            h('h3', { key: 't' }, '扫描没跑起来'),
            h('p', { key: 'p' }, `${error}。先确认「聊天附件清道夫」的 Host 端也启用了，再试一次。`),
            h('button', { key: 'b', type: 'button', className: 'oc-btn oc-btn-soft', onClick: () => load(true) }, '重试'),
          ]),
        ))
      }

      if (!state) return null

      const selectedCount = selectedItems.length
      const showBatch = tab === 'orphans' && selectedCount > 0

      return h('div', { className: 'oc-page' }, h('div', { className: 'oc-inner' }, [
        h('div', { key: 'top', className: 'oc-top' }, [
          h(Hero, { key: 'hero', state, scanning, onScan: runScan, onQuarantineAll: () => openQuarantine(readyItems), onReveal: reveal }),
          h(StatCards, { key: 'stats', state, onReveal: reveal }),
          h('div', { key: 'toolbar', className: 'oc-toolbar' }, [
            h('div', { key: 'tabs', className: 'oc-tabs' }, [
              h('button', { key: 'o', type: 'button', className: `oc-tab${tab === 'orphans' ? ' on' : ''}`, onClick: () => setTab('orphans') }, ['待清理', h('b', { key: 'b' }, formatCount(state.counts.orphan))]),
              h('button', { key: 'q', type: 'button', className: `oc-tab${tab === 'quarantine' ? ' on' : ''}`, onClick: () => setTab('quarantine') }, ['隔离夹', h('b', { key: 'b' }, formatCount(state.counts.quarantine))]),
              h('button', { key: 'w', type: 'button', className: `oc-tab${tab === 'workspace' ? ' on' : ''}`, onClick: () => setTab('workspace') }, ['巡检工作区']),
            ]),
            tab === 'orphans' && h('div', { key: 'tools', className: 'oc-tools' }, [
              h('label', { key: 'search', className: 'oc-search' }, [
                h(Icon.search, { key: 'i', size: 14 }),
                h('input', { key: 'in', value: query, onChange: (e) => setQuery(e.target.value), placeholder: '搜文件名 / hash / 格式', spellCheck: false }),
              ]),
              h('select', { key: 'kind', className: 'oc-select', value: kindFilter, onChange: (e) => setKindFilter(e.target.value), 'aria-label': '附件类型' }, [
                h('option', { key: 'all', value: 'all' }, '全部类型'),
                h('option', { key: 'image', value: 'image' }, '图片'),
                h('option', { key: 'file', value: 'file' }, '文件（PDF / Office 等）'),
              ]),
              h('select', { key: 'sort', className: 'oc-select', value: sort, onChange: (e) => setSort(e.target.value), 'aria-label': '排序' },
                SORT_OPTIONS.map((option) => h('option', { key: option.value, value: option.value }, option.label))),
            ]),
          ]),
          tab === 'orphans' && h('div', { key: 'filters', className: 'oc-filters' }, [
            h('button', { key: 'a', type: 'button', className: `oc-chip${filter === 'ready' ? ' on' : ''}`, onClick: () => setFilter('ready') }, `可移入 ${formatCount(state.counts.ready)}`),
            h('button', { key: 'b', type: 'button', className: `oc-chip${filter === 'all' ? ' on' : ''}`, onClick: () => setFilter('all') }, `全部 ${formatCount(state.counts.orphan)}`),
            h('button', { key: 'c', type: 'button', className: `oc-chip${filter === 'protected' ? ' on' : ''}`, onClick: () => setFilter('protected') }, `保护期 ${formatCount(state.counts.protected)}`),
            filter !== 'protected' && h('label', { key: 'sel', className: 'oc-selectall', style: { marginLeft: '6px' } }, [
              h('input', { key: 'i', type: 'checkbox', checked: allReadySelected, onChange: toggleAll, disabled: readyItems.length === 0 }),
              h('span', { key: 't' }, allReadySelected ? '取消全选' : '全选可移入'),
            ]),
          ]),
        ]),
        tab === 'orphans'
          ? (items.length === 0
            ? h(Empty, { key: 'empty', kind: 'orphan', onScan: runScan })
            : h('div', { key: 'grid', className: 'oc-grid' }, items.map((item, index) =>
              h(Card, { key: itemId(item), item, index, selected: selected.has(itemId(item)), onToggle: toggle }))))
          : tab === 'quarantine'
            ? h(QuarantineList, { key: 'q', state, busy, onRestore: doRestore, onPurge: openPurge, onPurgeAll: openPurgeAll })
            : h(WorkspaceAudit, { key: 'w' }),
        showBatch && h('div', { key: 'batch', className: 'oc-batch' }, [
          h('div', { key: 'info' }, ['已选 ', h('b', { key: 'n' }, formatCount(selectedCount)), ' 个 · ', h('b', { key: 'b' }, formatBytes(selectedBytes))]),
          h('div', { key: 'acts', style: { display: 'flex', gap: '8px', alignItems: 'center' } }, [
            h('button', { key: 'clear', type: 'button', className: 'oc-batch-clear', onClick: () => setSelected(new Set()) }, '清空选择'),
            h('button', { key: 'go', type: 'button', className: 'oc-btn', onClick: () => openQuarantine(selectedItems) }, [h(Icon.archive, { key: 'i', size: 14 }), h('span', { key: 't' }, '移入隔离夹')]),
          ]),
        ]),
        h('div', { key: 'foot', className: 'oc-foot' }, [
          h('div', { key: 'note' }, `扫描 ${formatCount(state.transcripts.count)} 份会话 + ${formatCount(state.backups.count)} 份备份 · ${state.elapsedMs} ms · 7 天内不动`),
          h('div', { key: 'path', className: 'oc-path' }, [
            h('span', { key: 'l' }, '隔离夹：'),
            h('code', { key: 'c', title: state.paths.quarantine }, state.paths.quarantine),
            h('button', { key: 'copy', type: 'button', className: 'oc-link', onClick: copyPath }, copied ? '已复制' : '复制'),
          ]),
        ]),
        h(Modal, { key: 'modal', modal, state, busy, checked: confirmChecked, onChecked: setConfirmChecked, onCancel: () => { setModal(null); setConfirmChecked(false) }, onConfirm: modal?.kind === 'quarantine' ? doQuarantine : doPurge }),
        toast && h('div', { key: 'toast', className: `oc-toast${toast.kind === 'err' ? ' err' : ''}` }, [
          h(toast.kind === 'err' ? Icon.alert : Icon.check, { key: 'i', size: 14 }),
          h('span', { key: 't' }, toast.message),
        ]),
      ]))
    }

    const IconEntry = ({ size, active }) => h('svg', {
      viewBox: '0 0 24 24', width: size || 20, height: size || 20, fill: 'none',
      stroke: 'currentColor', strokeWidth: active ? 2 : 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
      'aria-hidden': 'true',
    }, [
      h('path', { key: 'a', d: 'M3.2 12.1c2.9-4.3 7.5-5.4 11.2-3.2l3.8-2.3v5.2l3.2 2-3.2 2v5.2l-3.8-2.3c-3.7 2.2-8.3 1.1-11.2-3.2Z' }),
      h('circle', { key: 'b', cx: 8, cy: 11, r: .7, fill: 'currentColor', stroke: 'none' }),
      h('path', { key: 'c', d: 'M18.2 6.4v3.2M16.6 8h3.2' }),
    ])

    function mountStyle() {
      if (document.getElementById('dsh-attachment-cleaner-style')) return
      const style = document.createElement('style')
      style.id = 'dsh-attachment-cleaner-style'
      style.textContent = STYLE
      document.head.appendChild(style)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        mountStyle()
        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
          }, Page)
        })
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          label: () => '聊天附件清道夫',
        }, IconEntry))
      },
    }
  },
})
