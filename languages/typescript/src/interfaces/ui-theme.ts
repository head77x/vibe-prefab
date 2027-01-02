// SPDX-License-Identifier: Apache-2.0
/**
 * The default look for controls drawn by ui-dom: a modern SaaS design system (clean surfaces, 8px corners,
 * light and dark tokens) inspired by Linear, Lark, and Notion. Class names are set by the control components
 * (pc-button, pc-edit, …). ui-dom adds this stylesheet once at start unless its theme property is "none".
 *
 * Tokens live on :root as --vp-* (and --pc-* aliases so older app CSS still works). Base rules sit in
 * @layer vp-base and use :where() so Tailwind utilities and app CSS override them without !important.
 * Light by default; dark under prefers-color-scheme: dark. data-pc-scheme="light" or "dark" on the root
 * (ui-dom's colorScheme) fixes one. data-vp-breakpoint is sm, md, or lg from the viewport width.
 */
export const DEFAULT_THEME = `
@layer vp-base {
:root{
  --vp-bg:#f7f7f5;--vp-surface:#ffffff;--vp-surface-muted:#f1f1ef;--vp-border:rgba(15,15,15,.1);
  --vp-text:#1a1a1a;--vp-text-muted:#6b6b6b;--vp-accent:#5e6ad2;--vp-accent-hover:#4f5bc0;
  --vp-accent-text:#ffffff;--vp-danger:#d14343;--vp-danger-hover:#b53636;--vp-link:#4f5bc0;
  --vp-hover:rgba(15,15,15,.05);--vp-active:rgba(15,15,15,.09);--vp-select:rgba(94,106,210,.12);
  --vp-focus:rgba(94,106,210,.45);--vp-radius:8px;--vp-radius-sm:6px;
  --vp-shadow-sm:0 1px 2px rgba(15,15,15,.06);--vp-shadow-md:0 4px 16px rgba(15,15,15,.08);
  --vp-shadow-lg:0 12px 40px rgba(15,15,15,.14);
  --vp-font-sans:-apple-system,BlinkMacSystemFont,"Segoe UI","Roboto","Helvetica Neue","Apple SD Gothic Neo","Malgun Gothic",Arial,sans-serif;
  --pc-bg:var(--vp-bg);--pc-face:var(--vp-surface-muted);--pc-window:var(--vp-surface);--pc-raised:var(--vp-surface);
  --pc-hover-raised:var(--vp-surface-muted);--pc-popover:var(--vp-surface);--pc-text:var(--vp-text);--pc-muted:var(--vp-text-muted);
  --pc-line:var(--vp-border);--pc-edge:var(--vp-border);--pc-accent:var(--vp-accent);--pc-accent-hover:var(--vp-accent-hover);
  --pc-accent-text:var(--vp-accent-text);--pc-link:var(--vp-link);--pc-hover:var(--vp-hover);--pc-active:var(--vp-active);
  --pc-select:var(--vp-select);--pc-danger:var(--vp-danger);--pc-focus:var(--vp-focus);
  --pc-shadow:var(--vp-shadow-lg);--pc-control:0 0 0 1px var(--vp-border),var(--vp-shadow-sm);
  --pc-input:0 0 0 1px var(--vp-border);--pc-input-focus:0 0 0 1px var(--vp-accent),0 0 0 3px var(--vp-focus);
  color-scheme:light;font:14px/1.28581 var(--vp-font-sans)
}
@media (prefers-color-scheme:dark){:root:not([data-pc-scheme="light"]){
  --vp-bg:#111113;--vp-surface:#1a1a1d;--vp-surface-muted:#222226;--vp-border:rgba(255,255,255,.1);
  --vp-text:#f2f2f2;--vp-text-muted:#9b9ba1;--vp-accent:#7c85e0;--vp-accent-hover:#9198e6;
  --vp-accent-text:#111113;--vp-danger:#e06c6c;--vp-danger-hover:#ea8585;--vp-link:#a8aef0;
  --vp-hover:rgba(255,255,255,.06);--vp-active:rgba(255,255,255,.1);--vp-select:rgba(124,133,224,.2);
  --vp-focus:rgba(124,133,224,.5);--vp-shadow-sm:0 1px 2px rgba(0,0,0,.35);--vp-shadow-md:0 8px 24px rgba(0,0,0,.4);
  --vp-shadow-lg:0 16px 48px rgba(0,0,0,.5);color-scheme:dark
}}
:root[data-pc-scheme="dark"]{
  --vp-bg:#111113;--vp-surface:#1a1a1d;--vp-surface-muted:#222226;--vp-border:rgba(255,255,255,.1);
  --vp-text:#f2f2f2;--vp-text-muted:#9b9ba1;--vp-accent:#7c85e0;--vp-accent-hover:#9198e6;
  --vp-accent-text:#111113;--vp-danger:#e06c6c;--vp-danger-hover:#ea8585;--vp-link:#a8aef0;
  --vp-hover:rgba(255,255,255,.06);--vp-active:rgba(255,255,255,.1);--vp-select:rgba(124,133,224,.2);
  --vp-focus:rgba(124,133,224,.5);--vp-shadow-sm:0 1px 2px rgba(0,0,0,.35);--vp-shadow-md:0 8px 24px rgba(0,0,0,.4);
  --vp-shadow-lg:0 16px 48px rgba(0,0,0,.5);color-scheme:dark
}
:where(body){background:var(--vp-bg);color:var(--vp-text)}
:where([data-ui-id]){box-sizing:border-box;color:var(--vp-text);font:inherit}
:where([data-ui-id] :focus-visible){outline:2px solid var(--vp-focus);outline-offset:2px}
:where([data-ui-id] input[type="checkbox"],[data-ui-id] input[type="radio"],[data-ui-id] input[type="range"]){accent-color:var(--vp-accent)}
:where(.pc-form){background:var(--vp-surface);border-radius:var(--vp-radius);box-shadow:var(--vp-shadow-md);overflow:hidden}
:where(.pc-form[data-border="none"],.pc-form[data-border="page"]){border:0;border-radius:0;box-shadow:none}
:where(.pc-form[data-modal]){z-index:1000;box-shadow:0 0 0 100vmax rgba(15,15,15,.45),var(--vp-shadow-lg)}
:where(.pc-form-title){position:absolute;left:0;right:0;top:0;height:44px;display:flex;align-items:center;gap:8px;padding:0 8px 0 16px;background:var(--vp-surface);box-shadow:0 1px 0 var(--vp-border);font-size:15px;font-weight:600;user-select:none;cursor:default}
:where(.pc-form-title span){flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:where(.pc-form-title button){border:0;background:none;width:32px;height:32px;border-radius:var(--vp-radius-sm);cursor:pointer;color:var(--vp-text-muted)}
:where(.pc-form-title button:hover){background:var(--vp-hover);color:var(--vp-text)}
:where(.pc-button){display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:6px 12px;border:0;border-radius:var(--vp-radius-sm);background:var(--vp-surface);box-shadow:var(--pc-control);cursor:pointer;white-space:nowrap;font:inherit;font-weight:500;color:var(--vp-text);transition:background .12s ease,box-shadow .12s ease,color .12s ease}
:where(.pc-button:hover:not(:disabled)){background:var(--vp-surface-muted)}
:where(.pc-button:active:not(:disabled),.pc-button[aria-pressed="true"]){background:var(--vp-active);box-shadow:none}
:where(.pc-button:focus-visible){outline:2px solid var(--vp-focus);outline-offset:2px}
:where(.pc-button[data-variant="primary"]){background:var(--vp-accent);color:var(--vp-accent-text);box-shadow:none}
:where(.pc-button[data-variant="primary"]:hover:not(:disabled)){background:var(--vp-accent-hover)}
:where(.pc-button[data-variant="secondary"]){background:var(--vp-surface-muted);box-shadow:none}
:where(.pc-button[data-variant="ghost"]){background:transparent;box-shadow:none}
:where(.pc-button[data-variant="ghost"]:hover:not(:disabled)){background:var(--vp-hover)}
:where(.pc-button[data-variant="danger"]){background:var(--vp-danger);color:#fff;box-shadow:none}
:where(.pc-button[data-variant="danger"]:hover:not(:disabled)){background:var(--vp-danger-hover)}
:where(.pc-button[data-flat]){box-shadow:none;background:transparent}
:where(.pc-button[data-flat]:hover:not(:disabled)){background:var(--vp-hover)}
:where(.pc-button[data-icon-position="top"]){flex-direction:column;padding:6px}
:where(.pc-button img){width:16px;height:16px}
:where(.pc-button:disabled,[aria-disabled="true"]){opacity:.5;cursor:not-allowed}
:where(.pc-label){display:flex;align-items:center;overflow:hidden}
:where(.pc-label[data-wrap]){align-items:flex-start;white-space:normal}
:where(.pc-label a){color:var(--vp-link)}
:where(.pc-edit){display:flex;flex-direction:column;gap:6px}
:where(.pc-edit[data-label-position="left"]){flex-direction:row;align-items:center;gap:10px}
:where(.pc-edit span){font-size:12px;color:var(--vp-text-muted);white-space:nowrap}
:where(.pc-edit input,.pc-memo,.pc-combo select,.pc-combo input,.pc-date input,.pc-dialog-box input,.pc-find input[type="text"],.pc-property-grid input:not([type="checkbox"]):not([type="color"]),.pc-property-grid select,.pc-property-grid textarea){box-sizing:border-box;width:100%;min-width:0;height:100%;min-height:32px;padding:0 10px;border:0;border-radius:var(--vp-radius-sm);background:var(--vp-surface);box-shadow:var(--pc-input);color:var(--vp-text);font:inherit;outline:0;transition:box-shadow .12s ease}
:where(.pc-edit input::placeholder,.pc-memo::placeholder){color:var(--vp-text-muted)}
:where(.pc-memo){resize:none;padding:8px 10px;line-height:1.45}
:where(.pc-rich-text){box-sizing:border-box;width:100%;height:100%;min-height:80px;padding:10px 12px;overflow:auto;background:var(--vp-surface);box-shadow:var(--pc-input);border-radius:var(--vp-radius-sm);line-height:1.55;white-space:pre-wrap;word-break:break-word}
:where(.pc-rich-text:focus){box-shadow:var(--pc-input-focus);outline:0}
:where(.pc-rich-text p,.pc-rich-text h1,.pc-rich-text h2,.pc-rich-text h3,.pc-rich-text h4,.pc-rich-text h5,.pc-rich-text h6,.pc-rich-text li){margin:0 0 .4em}
:where(.pc-rich-text table){border-collapse:collapse;margin:0 0 .4em}
:where(.pc-rich-text td){border:1px solid var(--vp-border);padding:4px 6px;min-width:2em;vertical-align:top}
:where(.pc-rich-text p[data-placeholder]:has(> br:only-child)::before){content:attr(data-placeholder);color:var(--vp-text-muted)}
:where(.pc-edit input:focus,.pc-memo:focus,.pc-combo select:focus,.pc-combo input:focus,.pc-date input:focus,.pc-dialog-box input:focus,.pc-find input[type="text"]:focus,.pc-property-grid input:focus,.pc-property-grid select:focus,.pc-property-grid textarea:focus){box-shadow:var(--pc-input-focus);outline:0}
:where(.pc-combo select,.pc-property-grid select){padding-right:8px;cursor:pointer}
:where(.pc-check){display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none}
:where(.pc-check input[type="checkbox"]:not([role="switch"]),.pc-check input[type="radio"]){width:16px;height:16px;margin:0}
:where(.pc-check input[role="switch"]){appearance:none;width:32px;height:18px;border-radius:18px;background:var(--vp-active);position:relative;cursor:pointer;margin:0;transition:background .12s}
:where(.pc-check input[role="switch"]::after){content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:var(--vp-shadow-sm);transition:left .12s}
:where(.pc-check input[role="switch"]:checked){background:var(--vp-accent)}
:where(.pc-check input[role="switch"]:checked::after){left:16px}
:where(.pc-group){margin:0;padding:8px 12px 12px;border:1px solid var(--vp-border);border-radius:var(--vp-radius);min-width:0}
:where(.pc-group legend){padding:0 4px;color:var(--vp-text-muted);font-size:12px;font-weight:600}
:where(.pc-panel){background:var(--vp-surface-muted);min-width:0}
:where(.pc-panel[data-frame="raised"]){border-radius:var(--vp-radius);box-shadow:var(--vp-shadow-sm),0 0 0 1px var(--vp-border);background:var(--vp-surface)}
:where(.pc-panel[data-frame="lowered"]){box-shadow:inset 0 0 0 1px var(--vp-border);background:var(--vp-surface)}
:where(.pc-panel[data-frame="single"]){border:1px solid var(--vp-border);border-radius:var(--vp-radius-sm)}
:where(.pc-panel[data-frame="group"]){border:1px solid var(--vp-border);border-radius:var(--vp-radius);background:transparent}
:where(.pc-panel-caption){position:absolute;left:10px;top:-1px;transform:translateY(-50%);padding:0 4px;background:var(--vp-bg);font-size:12px;font-weight:600;color:var(--vp-text-muted)}
:where(.pc-panel[data-frame="group"]){overflow:visible}
:where(.pc-panel[data-scroll]){overflow:auto}
:where(.pc-list){margin:0;padding:4px;list-style:none;overflow:auto;background:var(--vp-surface);box-shadow:inset 0 0 0 1px var(--vp-border);border-radius:var(--vp-radius-sm)}
:where(.pc-list li){display:flex;align-items:center;gap:8px;min-height:32px;padding:0 8px;border-radius:var(--vp-radius-sm);cursor:default;white-space:nowrap}
:where(.pc-list li:hover){background:var(--vp-hover)}
:where(.pc-list li[aria-selected="true"]){background:var(--vp-select);color:var(--vp-text)}
:where(.pc-combo){display:flex}
:where(.pc-slider){display:flex;align-items:center}
:where(.pc-slider input){width:100%;margin:0}
:where(.pc-slider[data-orientation="vertical"] input){writing-mode:vertical-lr;direction:rtl;width:auto;height:100%}
:where(.pc-progress){display:flex;align-items:center}
:where(.pc-progress progress){width:100%;height:100%;min-height:8px;max-height:8px;appearance:none;border:0;border-radius:40px;overflow:hidden;background:var(--vp-active)}
:where(.pc-progress progress::-webkit-progress-bar){background:var(--vp-active)}
:where(.pc-progress progress::-webkit-progress-value){background:var(--vp-accent);border-radius:40px}
:where(.pc-progress progress::-moz-progress-bar){background:var(--vp-accent);border-radius:40px}
:where(.pc-spinner){width:100%;height:100%;border:3px solid var(--vp-active);border-top-color:var(--vp-text-muted);border-radius:50%;animation:pc-spin .5s linear infinite;aspect-ratio:1;max-width:100%;max-height:100%}
@keyframes pc-spin{to{transform:rotate(360deg)}}
:where(.pc-splitter){background:transparent;touch-action:none;transition:background .12s}
:where(.pc-splitter:hover){background:var(--vp-accent)}
:where(.pc-splitter[data-direction="vertical"]){cursor:col-resize}
:where(.pc-splitter[data-direction="horizontal"]){cursor:row-resize}
:where(.pc-image){display:block;overflow:hidden}
:where(.pc-image img){width:100%;height:100%;display:block}
:where(.pc-paint){display:block;width:100%;height:100%}
:where(.pc-tabs-header){position:absolute;left:0;right:0;top:0;height:36px;display:flex;gap:4px;padding:0 8px;box-shadow:inset 0 -1px 0 var(--vp-border);overflow-x:auto}
:where(.pc-tabs-header button){position:relative;border:0;background:none;padding:0 10px;cursor:pointer;color:var(--vp-text-muted);font:inherit;line-height:34px;border-radius:var(--vp-radius-sm) var(--vp-radius-sm) 0 0}
:where(.pc-tabs-header button:hover){color:var(--vp-text);background:var(--vp-hover)}
:where(.pc-tabs-header button[aria-selected="true"]){color:var(--vp-text);box-shadow:inset 0 -2px 0 var(--vp-accent)}
:where(.pc-tabs[data-position="bottom"] .pc-tabs-header){top:auto;bottom:0;box-shadow:inset 0 1px 0 var(--vp-border)}
:where(.pc-tabs[data-position="bottom"] .pc-tabs-header button[aria-selected="true"]){box-shadow:inset 0 2px 0 var(--vp-accent)}
:where(.pc-tree,.pc-tree ul){list-style:none;margin:0;padding:0}
:where(.pc-tree){overflow:auto;background:var(--vp-surface);box-shadow:inset 0 0 0 1px var(--vp-border);border-radius:var(--vp-radius-sm);padding:4px 0}
:where(.pc-tree ul){padding-left:16px}
:where(.pc-tree li>div:not([data-gap])){display:flex;align-items:center;gap:2px;min-height:30px;padding-right:6px;white-space:nowrap}
:where(.pc-tree li>div:not([data-gap]):hover){background:var(--vp-hover)}
:where(.pc-tree-gap){position:relative;z-index:1}
:where(.pc-tree [data-toggle]){width:20px;text-align:center;cursor:pointer;color:var(--vp-text-muted);font-size:12px}
:where(.pc-tree [data-path]:not([data-toggle]):not([data-gap])){flex:1;padding:0 6px;line-height:30px;border-radius:var(--vp-radius-sm);cursor:default}
:where(.pc-tree li>div:has([aria-selected="true"]),.pc-tree [data-path][aria-selected="true"]){background:var(--vp-select);color:var(--vp-text)}
:where(.pc-tree li>div:has([aria-selected="true"]) [data-toggle]){color:var(--vp-text)}
:where(.pc-grid){overflow:auto;background:var(--vp-surface);box-shadow:inset 0 0 0 1px var(--vp-border);border-radius:var(--vp-radius-sm)}
:where(.pc-grid table){border-collapse:collapse;width:max-content;min-width:100%}
:where(.pc-grid th){position:sticky;top:0;background:var(--vp-surface-muted);font-weight:600;text-align:left;box-shadow:inset 0 -1px 0 var(--vp-border);padding:0 12px;height:34px;user-select:none}
:where(.pc-grid td){border-bottom:1px solid var(--vp-border);padding:0 12px;height:34px;white-space:nowrap}
:where(.pc-grid tr:hover td){background:var(--vp-hover)}
:where(.pc-grid td[aria-selected="true"],.pc-grid tr[aria-selected="true"] td){background:var(--vp-select)}
:where(.pc-grid td input){width:100%;border:0;padding:0;font:inherit;background:transparent;color:inherit;outline:0}
:where(.pc-statusbar){display:flex;align-items:center;background:var(--vp-surface-muted);box-shadow:inset 0 1px 0 var(--vp-border);font-size:12px;color:var(--vp-text-muted)}
:where(.pc-statusbar span){padding:0 10px;border-right:1px solid var(--vp-border);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
:where(.pc-statusbar span[data-fill]){flex:1}
:where(.pc-buttons){display:flex;gap:2px;padding:3px;align-items:stretch;background:var(--vp-surface-muted)}
:where(.pc-buttons[data-orientation="vertical"]){flex-direction:column}
:where(.pc-buttons[data-wrap]){flex-wrap:wrap}
:where(.pc-buttons h4){margin:8px 4px 4px;font-size:12px;font-weight:600;color:var(--vp-text-muted);width:100%}
:where(.pc-buttons button){display:inline-flex;align-items:center;gap:7px;flex-shrink:0;border:0;background:none;border-radius:var(--vp-radius-sm);padding:0 10px;min-height:24px;cursor:pointer;color:var(--vp-text);font:inherit}
:where(.pc-buttons button:hover:not(:disabled)){background:var(--vp-hover)}
:where(.pc-buttons button:active:not(:disabled)){background:var(--vp-active)}
:where(.pc-buttons button[aria-pressed="true"]){background:var(--vp-select);color:var(--vp-text)}
:where(.pc-buttons hr){border:0;border-left:1px solid var(--vp-border);margin:4px 5px}
:where(.pc-menu,.pc-menu ul){list-style:none;margin:0;padding:0}
:where(.pc-menu){display:flex;align-items:stretch;background:var(--vp-surface);user-select:none}
:where(.pc-menu>li){position:relative;display:flex}
:where(.pc-menu [data-path]){padding:0 10px;line-height:32px;border-radius:var(--vp-radius-sm);cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:16px}
:where(.pc-menu [data-path]:hover){background:var(--vp-hover)}
:where(.pc-menu ul [data-path]:hover,.pc-menu[data-kind="popup"] [data-path]:hover){background:var(--vp-select);color:var(--vp-text)}
:where(.pc-menu [data-path] kbd){margin-left:auto;color:var(--vp-text-muted);font:inherit;font-size:12px}
:where(.pc-menu [data-path]:hover kbd){color:inherit}
:where(.pc-menu ul){display:none;position:absolute;left:0;top:100%;min-width:200px;background:var(--vp-surface);border-radius:var(--vp-radius);box-shadow:var(--vp-shadow-md);padding:6px;z-index:900}
:where(.pc-menu ul ul){left:100%;top:-6px}
:where(.pc-menu li:hover>ul){display:block}
:where(.pc-menu [data-separator]){border-top:1px solid var(--vp-border);margin:6px}
:where(.pc-menu[data-kind="popup"]){display:block;height:auto!important;z-index:950;min-width:200px;background:var(--vp-surface);border-radius:var(--vp-radius);box-shadow:var(--vp-shadow-md);padding:6px}
:where(.pc-menu[data-kind="popup"] li){position:relative}
:where(.pc-menu[data-kind="popup"]>li>ul){left:100%;top:-6px}
:where(.pc-menu [aria-disabled="true"]){opacity:.5}
:where(.pc-date){display:flex}
:where(.pc-calendar){background:var(--vp-surface);border-radius:var(--vp-radius);box-shadow:var(--vp-shadow-md);padding:8px;display:flex;flex-direction:column;gap:4px;user-select:none}
:where(.pc-calendar header){display:flex;align-items:center;justify-content:space-between;font-weight:600}
:where(.pc-calendar header button){border:0;background:none;cursor:pointer;width:32px;height:32px;border-radius:var(--vp-radius-sm);color:var(--vp-text-muted)}
:where(.pc-calendar header button:hover){background:var(--vp-hover)}
:where(.pc-calendar table){width:100%;border-collapse:collapse;text-align:center;font-size:14px}
:where(.pc-calendar th){color:var(--vp-text-muted);font-weight:600;padding:2px}
:where(.pc-calendar td){padding:6px;border-radius:var(--vp-radius-sm);cursor:pointer}
:where(.pc-calendar td[data-date]:hover){background:var(--vp-hover)}
:where(.pc-calendar td[data-other]){color:var(--vp-text-muted)}
:where(.pc-calendar td[aria-selected="true"]){background:var(--vp-accent);color:var(--vp-accent-text)}
:where(.pc-color){display:flex}
:where(.pc-color input,.pc-property-grid input[type="color"]){box-sizing:border-box;width:100%;height:100%;min-height:32px;padding:2px;border:0;border-radius:var(--vp-radius-sm);background:var(--vp-surface);box-shadow:var(--pc-input);cursor:pointer}
:where(.pc-dialog){display:flex;align-items:center;justify-content:center;background:rgba(15,15,15,.45);z-index:2000}
:where(.pc-dialog-box){min-width:300px;max-width:min(520px,92vw);background:var(--vp-surface);border-radius:var(--vp-radius);box-shadow:var(--vp-shadow-lg);padding:0 0 16px;display:flex;flex-direction:column;gap:16px;overflow:hidden}
:where(.pc-dialog-box h2){margin:0;padding:0 16px;min-height:44px;font-size:16px;font-weight:600;display:flex;gap:10px;align-items:center;background:var(--vp-surface);box-shadow:0 1px 0 var(--vp-border)}
:where(.pc-dialog-box p){margin:0 16px;white-space:pre-wrap}
:where(.pc-dialog-box input){margin:0 16px;width:auto;height:32px}
:where(.pc-dialog-box footer){display:flex;justify-content:flex-end;gap:8px;padding:0 16px}
:where(.pc-dialog-box footer button,.pc-find footer button){min-width:80px;height:32px;padding:0 12px;border:0;border-radius:var(--vp-radius-sm);background:var(--vp-surface-muted);cursor:pointer;font:inherit;color:var(--vp-text)}
:where(.pc-dialog-box footer button:hover,.pc-find footer button:hover){background:var(--vp-hover)}
:where(.pc-dialog-box footer button:first-child){background:var(--vp-accent);color:var(--vp-accent-text)}
:where(.pc-dialog-box footer button:first-child:hover){background:var(--vp-accent-hover)}
:where(.pc-find){z-index:1500;display:flex;flex-direction:column;gap:8px;padding:16px;background:var(--vp-surface);border-radius:var(--vp-radius);box-shadow:var(--vp-shadow-md);height:auto!important}
:where(.pc-find label){display:flex;gap:8px;align-items:center;font-size:14px}
:where(.pc-find input[type="text"]){flex:1;height:32px}
:where(.pc-find footer){display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
:where(.pc-property-grid){background:var(--vp-surface-muted)}
:where(.pc-pg-header){color:var(--vp-text);background:var(--vp-bg);box-shadow:inset 0 -1px 0 var(--vp-border),inset 0 1px 0 var(--vp-border);min-height:32px}
:where(.pc-pg-header [data-fold]){color:var(--vp-text-muted);text-align:center}
:where(.pc-pg-header button){height:24px;padding:0 8px;border:0;border-radius:var(--vp-radius-sm);background:var(--vp-surface);box-shadow:var(--pc-control);color:var(--vp-text);font:inherit;font-size:12px;cursor:pointer}
:where(.pc-pg-header button:hover){background:var(--vp-surface-muted)}
:where(.pc-pg-row){min-height:30px}
:where(.pc-pg-row>label){color:var(--vp-text-muted)}
:where(.pc-pg-row input:not([type="checkbox"]):not([type="color"]),.pc-pg-row select){height:28px;min-height:28px}
:where(.pc-pg-row textarea){padding:6px 8px;resize:vertical}
:where(.pc-pg-row[data-dragover]){box-shadow:inset 0 0 0 1px var(--vp-accent)}
:where(.pc-avatar){position:relative;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;border-radius:50%;background:var(--vp-surface-muted);color:var(--vp-text);font-weight:600;box-shadow:inset 0 0 0 1px var(--vp-border)}
:where(.pc-avatar img){width:100%;height:100%;object-fit:cover;display:block}
:where(.pc-avatar-initials){font-size:12px;letter-spacing:.02em}
:where(.pc-avatar-presence){position:absolute;right:0;bottom:0;width:10px;height:10px;border-radius:50%;box-shadow:0 0 0 2px var(--vp-surface);background:var(--vp-text-muted)}
:where(.pc-avatar-presence[data-presence="online"]){background:#3d9a5f}
:where(.pc-avatar-presence[data-presence="busy"]){background:var(--vp-danger)}
:where(.pc-avatar-presence[data-presence="away"]){background:#d4a017}
:where(.pc-toast){display:flex;flex-direction:column;gap:8px;pointer-events:none;z-index:1800}
:where(.pc-toast-item){pointer-events:auto;display:flex;align-items:flex-start;gap:8px;min-width:240px;max-width:min(420px,92vw);padding:10px 12px;border-radius:var(--vp-radius);background:var(--vp-surface);box-shadow:var(--vp-shadow-md);color:var(--vp-text)}
:where(.pc-toast-item[data-severity="success"]){box-shadow:inset 3px 0 0 #3d9a5f,var(--vp-shadow-md)}
:where(.pc-toast-item[data-severity="warning"]){box-shadow:inset 3px 0 0 #d4a017,var(--vp-shadow-md)}
:where(.pc-toast-item[data-severity="error"]){box-shadow:inset 3px 0 0 var(--vp-danger),var(--vp-shadow-md)}
:where(.pc-modal){z-index:1600;background:var(--vp-surface);box-shadow:var(--vp-shadow-lg);overflow:visible}
:where(.pc-modal[data-mode="dialog"]){border-radius:var(--vp-radius);max-width:min(640px,94vw);max-height:86vh}
:where(.pc-modal[data-mode="drawer"]){border-radius:0;max-width:none;max-height:none}
:where(.pc-modal-backdrop){position:fixed;inset:0;background:rgba(15,15,15,.45);z-index:-1}
:where(.pc-modal-fill){position:absolute;inset:0;background:var(--vp-surface);border-radius:inherit;z-index:0}
:where(.pc-modal header){position:absolute;left:0;right:0;top:0;height:56px;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 8px 0 16px;box-shadow:0 1px 0 var(--vp-border);background:var(--vp-surface);z-index:2}
:where(.pc-modal>[data-ui-id]){z-index:1}
:where(.pc-modal h2){margin:0;font-size:16px;font-weight:600}
:where(.pc-modal header button){border:0;background:none;width:32px;height:32px;border-radius:var(--vp-radius-sm);cursor:pointer;color:var(--vp-text-muted)}
:where(.pc-modal header button:hover){background:var(--vp-hover);color:var(--vp-text)}
:where(.pc-kanban){display:flex;gap:12px;overflow:auto;padding:8px;background:var(--vp-bg);min-height:0}
:where(.pc-kanban-column){flex:0 0 260px;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:var(--vp-radius);background:var(--vp-surface-muted);min-height:120px}
:where(.pc-kanban-column h3){margin:0;font-size:13px;font-weight:600}
:where(.pc-kanban-column ul){list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
:where(.pc-kanban-column li){padding:10px;border-radius:var(--vp-radius-sm);background:var(--vp-surface);box-shadow:var(--vp-shadow-sm);cursor:pointer}
:where(.pc-kanban-column li[aria-selected="true"]){box-shadow:0 0 0 2px var(--vp-accent),var(--vp-shadow-sm)}
:where(.pc-kanban-tags,.pc-kanban-assignee){font-size:12px;color:var(--vp-text-muted)}
:where(.pc-schedule){--pc-schedule-today:#1a73e8;--pc-schedule-now:#ea4335;--pc-schedule-cols:7;display:flex;flex-direction:column;min-height:0;overflow:hidden;background:var(--vp-surface);border-radius:var(--vp-radius);box-shadow:inset 0 0 0 1px var(--vp-border);color:var(--vp-text)}
:where(.pc-schedule-toolbar){display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;min-height:52px;box-shadow:inset 0 -1px 0 var(--vp-border);background:var(--vp-surface)}
:where(.pc-schedule-toolbar button){min-height:36px;min-width:36px;padding:0 12px;border:0;border-radius:18px;background:transparent;color:var(--vp-text);font:inherit;cursor:pointer}
:where(.pc-schedule-toolbar button:hover){background:var(--vp-hover)}
:where(.pc-schedule-nav){font-size:22px;line-height:1;color:var(--vp-text-muted)}
:where(.pc-schedule-today){box-shadow:inset 0 0 0 1px var(--vp-border);font-weight:600}
:where(.pc-schedule-title){margin:0;flex:1;min-width:8em;font-size:18px;font-weight:600}
:where(.pc-schedule-views){display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:20px;background:var(--vp-surface-muted)}
:where(.pc-schedule-views button){min-height:36px;padding:0 12px;border-radius:16px;color:var(--vp-text-muted);font-weight:600}
:where(.pc-schedule-views button[aria-pressed="true"]){background:var(--vp-surface);color:var(--pc-schedule-today);box-shadow:var(--vp-shadow-sm)}
:where(.pc-schedule-timegrid,.pc-schedule-month){display:flex;flex-direction:column;min-height:0;flex:1}
:where(.pc-schedule-head,.pc-schedule-allday){display:grid;grid-template-columns:56px repeat(var(--pc-schedule-cols),minmax(0,1fr));background:var(--vp-surface)}
:where(.pc-schedule-head){position:sticky;top:0;z-index:2;box-shadow:inset 0 -1px 0 var(--vp-border)}
:where(.pc-schedule-gutter){display:flex;align-items:flex-start;justify-content:flex-end;padding:6px 8px 0 0;color:var(--vp-text-muted);font-size:11px}
:where(.pc-schedule-head-day){display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px 10px}
:where(.pc-schedule-dow){font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--vp-text-muted)}
:where(.pc-schedule-head-day[data-today] .pc-schedule-dow){color:var(--pc-schedule-today)}
:where(.pc-schedule-dom){display:inline-flex;align-items:center;justify-content:center;align-self:center;width:28px;min-width:28px;height:28px;border-radius:50%;font-size:16px;font-weight:600}
:where(.pc-schedule-dom[data-today],.pc-schedule-head-day[data-today] .pc-schedule-dom){background:var(--pc-schedule-today);color:#fff}
:where(.pc-schedule-allday){min-height:36px;box-shadow:inset 0 -1px 0 var(--vp-border)}
:where(.pc-schedule-allday-col){display:flex;flex-direction:column;gap:2px;padding:4px;border-left:1px solid var(--vp-border);min-height:36px}
:where(.pc-schedule-scroll){overflow:auto;min-height:0;flex:1}
:where(.pc-schedule-body){display:grid;grid-template-columns:56px minmax(0,1fr);min-height:100%}
:where(.pc-schedule-hours){display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;padding:0}
:where(.pc-schedule-hour-label){box-sizing:border-box;height:48px;padding:0 8px 0 0;text-align:right;font-size:11px;line-height:1;color:var(--vp-text-muted);transform:translateY(-6px)}
:where(.pc-schedule-cols){display:grid;grid-template-columns:repeat(var(--pc-schedule-cols),minmax(0,1fr));min-width:0}
:where(.pc-schedule-col){position:relative;border-left:1px solid var(--vp-border);min-height:calc(48px * 10)}
:where(.pc-schedule-slots){display:flex;flex-direction:column}
:where(.pc-schedule-slot){display:block;width:100%;height:24px;padding:0;border:0;border-top:1px solid var(--vp-border);background:transparent;cursor:pointer}
:where(.pc-schedule-slot:nth-child(odd)){border-top-color:transparent}
:where(.pc-schedule-slot:hover){background:var(--vp-hover)}
:where(.pc-schedule-events){position:absolute;inset:0;pointer-events:none}
:where(.pc-schedule-event,.pc-schedule-allday-event,.pc-schedule-pill,.pc-schedule-card){pointer-events:auto;display:flex;flex-direction:column;align-items:flex-start;gap:1px;overflow:hidden;border:0;border-left:3px solid var(--pc-event,var(--pc-schedule-today));border-radius:4px;background:color-mix(in srgb,var(--pc-event,var(--pc-schedule-today)) 18%,var(--vp-surface));color:var(--vp-text);text-align:left;cursor:pointer;font:inherit}
:where(.pc-schedule-event){position:absolute;padding:2px 6px;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pc-event,var(--pc-schedule-today)) 35%,transparent)}
:where(.pc-schedule-event-title){font-size:12px;font-weight:600;line-height:1.3}
:where(.pc-schedule-event-time,.pc-schedule-event-location){font-size:11px;color:var(--vp-text-muted)}
:where(.pc-schedule-now){position:absolute;left:0;right:0;z-index:3;height:0;border-top:2px solid var(--pc-schedule-now);pointer-events:none}
:where(.pc-schedule-now::before){content:"";position:absolute;left:-5px;top:-5px;width:10px;height:10px;border-radius:50%;background:var(--pc-schedule-now)}
:where(.pc-schedule-weekdays,.pc-schedule-cells){display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
:where(.pc-schedule-weekday){padding:8px 4px;text-align:center;color:var(--vp-text-muted);font-size:12px;font-weight:600}
:where(.pc-schedule-cells){flex:1;gap:1px;background:var(--vp-border);min-height:0}
:where(.pc-schedule-cell){display:flex;flex-direction:column;align-items:stretch;gap:2px;min-height:96px;padding:4px;background:var(--vp-surface);cursor:pointer}
:where(.pc-schedule-cell .pc-schedule-dom){align-self:flex-start}
:where(.pc-schedule-cell[data-other]){background:var(--vp-surface-muted);color:var(--vp-text-muted)}
:where(.pc-schedule-cell[data-other] .pc-schedule-dom){color:var(--vp-text-muted);font-weight:500}
:where(.pc-schedule-cell[data-selected]){background:var(--vp-select)}
:where(.pc-schedule-pills){display:flex;flex-direction:column;gap:2px;min-width:0}
:where(.pc-schedule-pill,.pc-schedule-allday-event){padding:1px 6px;min-height:20px}
:where(.pc-schedule-more){align-self:flex-start;border:0;background:none;padding:0 4px;color:var(--vp-text-muted);font:inherit;font-size:12px;cursor:pointer}
:where(.pc-schedule-dots){display:none;justify-content:center;gap:3px;min-height:8px}
:where(.pc-schedule-dot){width:6px;height:6px;border-radius:50%;background:var(--pc-event,var(--pc-schedule-today))}
:where(.pc-schedule-daylist){display:none;flex-direction:column;gap:8px;padding:8px 12px 12px;border-top:1px solid var(--vp-border)}
:where(.pc-schedule-agenda){margin:0;padding:8px 12px 16px;list-style:none;overflow:auto}
:where(.pc-schedule-agenda-day){display:grid;grid-template-columns:64px minmax(0,1fr);gap:12px;padding:12px 0;border-bottom:1px solid var(--vp-border)}
:where(.pc-schedule-agenda-badge){display:flex;flex-direction:column;align-items:center;gap:2px}
:where(.pc-schedule-agenda-day[data-today] .pc-schedule-dow){color:var(--pc-schedule-today)}
:where(.pc-schedule-agenda-day[data-today] .pc-schedule-dom){background:var(--pc-schedule-today);color:#fff}
:where(.pc-schedule-agenda-events){margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
:where(.pc-schedule-card){width:100%;padding:8px 10px}
:where(.pc-schedule-event-badge){font-size:11px;font-weight:600;color:var(--pc-schedule-today)}
:where(.pc-schedule-empty){margin:24px 12px;color:var(--vp-text-muted);text-align:center}
@media (max-width:767px){
  :where(.pc-kanban-column){flex-basis:min(260px,80vw)}
  :where(.pc-dialog-box){min-width:0;width:min(520px,94vw)}
  :where(.pc-tabs-header){gap:0}
  :where(.pc-menu){overflow-x:auto}
  :where(.pc-schedule-title){font-size:16px}
  :where(.pc-schedule-cell){min-height:48px;align-items:center;padding:4px 2px}
  :where(.pc-schedule-pills){display:none}
  :where(.pc-schedule-dots){display:flex}
  :where(.pc-schedule-daylist){display:flex}
  :where(.pc-schedule-views){width:100%;justify-content:stretch}
  :where(.pc-schedule-views button){flex:1;padding:0 6px}
}
:where(:root[data-vp-breakpoint="sm"] .pc-schedule-title){font-size:16px}
:where(:root[data-vp-breakpoint="sm"] .pc-schedule-cell){min-height:48px;align-items:center;padding:4px 2px}
:where(:root[data-vp-breakpoint="sm"] .pc-schedule-pills){display:none}
:where(:root[data-vp-breakpoint="sm"] .pc-schedule-dots){display:flex}
:where(:root[data-vp-breakpoint="sm"] .pc-schedule-daylist){display:flex}
:where(:root[data-vp-breakpoint="sm"] .pc-schedule-views){width:100%;justify-content:stretch}
:where(:root[data-vp-breakpoint="sm"] .pc-schedule-views button){flex:1;padding:0 6px}
}
`;
