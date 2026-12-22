// SPDX-License-Identifier: Apache-2.0
/**
 * The default look for controls drawn by ui-dom, after Palantir's Blueprint design system (the one Foundry and
 * AIP are built with): its light and dark gray scales, blue primary intent, 2px corners, inset-shadow inputs,
 * underlined tabs, and popovers with a soft elevation shadow. Class names are set by the control components
 * (pc-button, pc-edit, …). ui-dom adds this stylesheet once at start unless its theme property is "none".
 * Colors are CSS variables (--pc-*) on :root, light by default and dark under prefers-color-scheme: dark;
 * data-pc-scheme="light" or "dark" on the root element (ui-dom's colorScheme) fixes one.
 */
export const DEFAULT_THEME = `
:root{--pc-bg:#f6f7f9;--pc-face:#f6f7f9;--pc-window:#ffffff;--pc-raised:#f6f7f9;--pc-popover:#ffffff;--pc-text:#1c2127;--pc-muted:#5f6b7c;--pc-line:rgba(17,20,24,.15);--pc-edge:rgba(17,20,24,.2);--pc-accent:#2d72d2;--pc-accent-hover:#215db0;--pc-accent-text:#ffffff;--pc-link:#215db0;--pc-hover:rgba(143,153,168,.15);--pc-active:rgba(143,153,168,.3);--pc-select:rgba(45,114,210,.15);--pc-danger:#cd4246;--pc-focus:rgba(33,93,176,.75);--pc-shadow:0 0 0 1px rgba(17,20,24,.1),0 2px 4px rgba(17,20,24,.2),0 8px 24px rgba(17,20,24,.2);--pc-control:inset 0 0 0 1px rgba(17,20,24,.2),0 1px 2px rgba(17,20,24,.1);--pc-input:inset 0 0 0 1px rgba(17,20,24,.2),inset 0 1px 1px rgba(17,20,24,.3);--pc-input-focus:inset 0 0 0 1px #2d72d2,0 0 0 2px rgba(45,114,210,.3);color-scheme:light;font:14px/1.28581 -apple-system,BlinkMacSystemFont,"Segoe UI","Roboto","Helvetica Neue","Apple SD Gothic Neo","Malgun Gothic",Arial,sans-serif}
@media (prefers-color-scheme:dark){:root:not([data-pc-scheme="light"]){--pc-bg:#1c2127;--pc-face:#252a31;--pc-window:#2f343c;--pc-raised:#2f343c;--pc-hover-raised:#383e47;--pc-popover:#2f343c;--pc-text:#f6f7f9;--pc-muted:#abb3bf;--pc-line:rgba(255,255,255,.1);--pc-edge:rgba(255,255,255,.2);--pc-accent:#2d72d2;--pc-accent-hover:#215db0;--pc-accent-text:#ffffff;--pc-link:#8abbff;--pc-hover:rgba(143,153,168,.15);--pc-active:rgba(143,153,168,.3);--pc-select:rgba(45,114,210,.25);--pc-danger:#e76a6e;--pc-focus:rgba(138,187,255,.75);--pc-shadow:0 0 0 1px rgba(255,255,255,.1),0 2px 4px rgba(17,20,24,.4),0 8px 24px rgba(17,20,24,.4);--pc-control:inset 0 0 0 1px rgba(255,255,255,.1),0 1px 1px rgba(17,20,24,.2);--pc-input:inset 0 0 0 1px rgba(255,255,255,.2),inset 0 -1px 1px 0 rgba(255,255,255,.3);--pc-input-focus:inset 0 0 0 1px #4c90f0,0 0 0 2px rgba(76,144,240,.3);color-scheme:dark}}
:root[data-pc-scheme="dark"]{--pc-bg:#1c2127;--pc-face:#252a31;--pc-window:#2f343c;--pc-raised:#2f343c;--pc-hover-raised:#383e47;--pc-popover:#2f343c;--pc-text:#f6f7f9;--pc-muted:#abb3bf;--pc-line:rgba(255,255,255,.1);--pc-edge:rgba(255,255,255,.2);--pc-accent:#2d72d2;--pc-accent-hover:#215db0;--pc-accent-text:#ffffff;--pc-link:#8abbff;--pc-hover:rgba(143,153,168,.15);--pc-active:rgba(143,153,168,.3);--pc-select:rgba(45,114,210,.25);--pc-danger:#e76a6e;--pc-focus:rgba(138,187,255,.75);--pc-shadow:0 0 0 1px rgba(255,255,255,.1),0 2px 4px rgba(17,20,24,.4),0 8px 24px rgba(17,20,24,.4);--pc-control:inset 0 0 0 1px rgba(255,255,255,.1),0 1px 1px rgba(17,20,24,.2);--pc-input:inset 0 0 0 1px rgba(255,255,255,.2),inset 0 -1px 1px 0 rgba(255,255,255,.3);--pc-input-focus:inset 0 0 0 1px #4c90f0,0 0 0 2px rgba(76,144,240,.3);color-scheme:dark}
body{background:var(--pc-bg);color:var(--pc-text)}
[data-ui-id]{box-sizing:border-box;color:var(--pc-text);font:inherit}
[data-ui-id] :focus-visible{outline:2px solid var(--pc-focus);outline-offset:2px}
[data-ui-id] input[type="checkbox"],[data-ui-id] input[type="radio"],[data-ui-id] input[type="range"]{accent-color:var(--pc-accent)}
.pc-form{background:var(--pc-face);border-radius:4px;box-shadow:var(--pc-shadow);overflow:hidden}
.pc-form[data-border="none"],.pc-form[data-border="page"]{border:0;border-radius:0;box-shadow:none}
.pc-form[data-modal]{z-index:1000;box-shadow:0 0 0 100vmax rgba(17,20,24,.7),var(--pc-shadow)}
.pc-form-title{position:absolute;left:0;right:0;top:0;height:40px;display:flex;align-items:center;gap:8px;padding:0 5px 0 15px;background:var(--pc-window);box-shadow:0 1px 0 var(--pc-line);font-size:16px;font-weight:600;user-select:none;cursor:default}
.pc-form-title span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-form-title button{border:0;background:none;width:30px;height:30px;border-radius:2px;cursor:pointer;color:var(--pc-muted)}
.pc-form-title button:hover{background:var(--pc-hover);color:var(--pc-text)}
.pc-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:5px 10px;border:0;border-radius:2px;background:var(--pc-raised);box-shadow:var(--pc-control);cursor:pointer;white-space:nowrap;font:inherit;color:var(--pc-text)}
.pc-button:hover:not(:disabled){background:var(--pc-hover-raised,var(--pc-hover))}
.pc-button:active:not(:disabled),.pc-button[aria-pressed="true"]{background:var(--pc-accent);color:var(--pc-accent-text);box-shadow:none}
.pc-button[data-flat]{box-shadow:none;background:transparent}
.pc-button[data-flat]:hover:not(:disabled){background:var(--pc-hover)}
.pc-button[data-icon-position="top"]{flex-direction:column;padding:4px}
.pc-button img{width:16px;height:16px}
.pc-button:disabled,[aria-disabled="true"]{opacity:.5;cursor:not-allowed}
.pc-label{display:flex;align-items:center;overflow:hidden}
.pc-label[data-wrap]{align-items:flex-start;white-space:normal}
.pc-label a{color:var(--pc-link)}
.pc-edit{display:flex;flex-direction:column;gap:5px}
.pc-edit[data-label-position="left"]{flex-direction:row;align-items:center;gap:10px}
.pc-edit span{font-size:12px;color:var(--pc-muted);white-space:nowrap}
.pc-edit input,.pc-memo,.pc-combo select,.pc-combo input,.pc-date input,.pc-dialog-box input,.pc-find input[type="text"],.pc-property-grid input:not([type="checkbox"]):not([type="color"]),.pc-property-grid select,.pc-property-grid textarea{box-sizing:border-box;width:100%;min-width:0;height:100%;min-height:24px;padding:0 8px;border:0;border-radius:2px;background:var(--pc-window);box-shadow:var(--pc-input);color:var(--pc-text);font:inherit;outline:0;transition:box-shadow .1s cubic-bezier(.4,1,.75,.9)}
.pc-edit input::placeholder,.pc-memo::placeholder{color:var(--pc-muted)}
.pc-memo{resize:none;padding:6px 8px;line-height:1.4}
.pc-rich-text{box-sizing:border-box;width:100%;height:100%;min-height:80px;padding:8px 10px;overflow:auto;background:var(--pc-window);box-shadow:var(--pc-input);border-radius:2px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.pc-rich-text:focus{box-shadow:var(--pc-input-focus);outline:0}
.pc-rich-text p,.pc-rich-text h1,.pc-rich-text h2,.pc-rich-text h3,.pc-rich-text h4,.pc-rich-text h5,.pc-rich-text h6,.pc-rich-text li{margin:0 0 .4em}
.pc-rich-text table{border-collapse:collapse;margin:0 0 .4em}
.pc-rich-text td{border:1px solid var(--pc-line);padding:4px 6px;min-width:2em;vertical-align:top}
.pc-rich-text p[data-placeholder]:has(> br:only-child)::before{content:attr(data-placeholder);color:var(--pc-muted)}
.pc-edit input:focus,.pc-memo:focus,.pc-combo select:focus,.pc-combo input:focus,.pc-date input:focus,.pc-dialog-box input:focus,.pc-find input[type="text"]:focus,.pc-property-grid input:focus,.pc-property-grid select:focus,.pc-property-grid textarea:focus{box-shadow:var(--pc-input-focus);outline:0}
.pc-combo select,.pc-property-grid select{padding-right:4px;cursor:pointer}
.pc-check{display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none}
.pc-check input[type="checkbox"]:not([role="switch"]),.pc-check input[type="radio"]{width:16px;height:16px;margin:0}
.pc-check input[role="switch"]{appearance:none;width:28px;height:16px;border-radius:16px;background:var(--pc-active);position:relative;cursor:pointer;margin:0;transition:background .1s}
.pc-check input[role="switch"]::after{content:"";position:absolute;left:2px;top:2px;width:12px;height:12px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(17,20,24,.5);transition:left .1s}
.pc-check input[role="switch"]:checked{background:var(--pc-accent)}
.pc-check input[role="switch"]:checked::after{left:14px}
.pc-group{margin:0;padding:4px 10px 10px;border:1px solid var(--pc-line);border-radius:4px;min-width:0}
.pc-group legend{padding:0 4px;color:var(--pc-muted);font-size:12px;font-weight:600}
.pc-panel{background:var(--pc-face)}
.pc-panel[data-frame="raised"]{border-radius:4px;box-shadow:0 0 0 1px var(--pc-line),0 1px 1px rgba(17,20,24,.2)}
.pc-panel[data-frame="lowered"]{box-shadow:inset 0 0 0 1px var(--pc-line);background:var(--pc-window)}
.pc-panel[data-frame="single"]{border:1px solid var(--pc-line)}
.pc-panel[data-frame="group"]{border:1px solid var(--pc-line);border-radius:4px;background:transparent}
.pc-panel-caption{position:absolute;left:10px;top:-1px;transform:translateY(-50%);padding:0 4px;background:var(--pc-face);font-size:12px;font-weight:600;color:var(--pc-muted)}
.pc-panel[data-frame="group"]{overflow:visible}
.pc-panel[data-scroll]{overflow:auto}
.pc-list{margin:0;padding:4px;list-style:none;overflow:auto;background:var(--pc-window);box-shadow:inset 0 0 0 1px var(--pc-line);border-radius:2px}
.pc-list li{display:flex;align-items:center;gap:7px;min-height:30px;padding:0 7px;border-radius:2px;cursor:default;white-space:nowrap}
.pc-list li:hover{background:var(--pc-hover)}
.pc-list li[aria-selected="true"]{background:var(--pc-accent);color:var(--pc-accent-text)}
.pc-combo{display:flex}
.pc-slider{display:flex;align-items:center}
.pc-slider input{width:100%;margin:0}
.pc-slider[data-orientation="vertical"] input{writing-mode:vertical-lr;direction:rtl;width:auto;height:100%}
.pc-progress{display:flex;align-items:center}
.pc-progress progress{width:100%;height:100%;min-height:8px;max-height:8px;appearance:none;border:0;border-radius:40px;overflow:hidden;background:var(--pc-active)}
.pc-progress progress::-webkit-progress-bar{background:var(--pc-active)}
.pc-progress progress::-webkit-progress-value{background:var(--pc-accent);border-radius:40px}
.pc-progress progress::-moz-progress-bar{background:var(--pc-accent);border-radius:40px}
.pc-spinner{width:100%;height:100%;border:3px solid var(--pc-active);border-top-color:var(--pc-muted);border-radius:50%;animation:pc-spin .5s linear infinite;aspect-ratio:1;max-width:100%;max-height:100%}
@keyframes pc-spin{to{transform:rotate(360deg)}}
.pc-splitter{background:transparent;touch-action:none;transition:background .1s}
.pc-splitter:hover{background:var(--pc-accent)}
.pc-splitter[data-direction="vertical"]{cursor:col-resize}
.pc-splitter[data-direction="horizontal"]{cursor:row-resize}
.pc-image{display:block;overflow:hidden}
.pc-image img{width:100%;height:100%;display:block}
.pc-paint{display:block;width:100%;height:100%}
.pc-tabs-header{position:absolute;left:0;right:0;top:0;height:32px;display:flex;gap:20px;padding:0 10px;box-shadow:inset 0 -1px 0 var(--pc-line)}
.pc-tabs-header button{position:relative;border:0;background:none;padding:0;cursor:pointer;color:var(--pc-text);font:inherit;line-height:30px}
.pc-tabs-header button:hover{color:var(--pc-link)}
.pc-tabs-header button[aria-selected="true"]{color:var(--pc-link);box-shadow:inset 0 -3px 0 var(--pc-link)}
.pc-tabs[data-position="bottom"] .pc-tabs-header{top:auto;bottom:0;box-shadow:inset 0 1px 0 var(--pc-line)}
.pc-tabs[data-position="bottom"] .pc-tabs-header button[aria-selected="true"]{box-shadow:inset 0 3px 0 var(--pc-link)}
.pc-tree,.pc-tree ul{list-style:none;margin:0;padding:0}
.pc-tree{overflow:auto;background:var(--pc-window);box-shadow:inset 0 0 0 1px var(--pc-line);border-radius:2px;padding:4px 0}
.pc-tree ul{padding-left:20px}
.pc-tree li>div:not([data-gap]){display:flex;align-items:center;gap:2px;min-height:30px;padding-right:5px;white-space:nowrap}
.pc-tree li>div:not([data-gap]):hover{background:var(--pc-hover)}
.pc-tree-gap{position:relative;z-index:1}
.pc-tree [data-toggle]{width:20px;text-align:center;cursor:pointer;color:var(--pc-muted);font-size:12px}
.pc-tree [data-path]:not([data-toggle]):not([data-gap]){flex:1;padding:0 5px;line-height:30px;border-radius:2px;cursor:default}
.pc-tree li>div:has([aria-selected="true"]),.pc-tree [data-path][aria-selected="true"]{background:var(--pc-accent);color:var(--pc-accent-text)}
.pc-tree li>div:has([aria-selected="true"]) [data-toggle]{color:var(--pc-accent-text)}
.pc-grid{overflow:auto;background:var(--pc-window);box-shadow:inset 0 0 0 1px var(--pc-line);border-radius:2px}
.pc-grid table{border-collapse:collapse;width:max-content;min-width:100%}
.pc-grid th{position:sticky;top:0;background:var(--pc-face);font-weight:600;text-align:left;box-shadow:inset 0 -1px 0 var(--pc-line),inset -1px 0 0 var(--pc-line);padding:0 11px;height:30px;user-select:none}
.pc-grid td{border-right:1px solid var(--pc-line);border-bottom:1px solid var(--pc-line);padding:0 11px;height:30px;white-space:nowrap}
.pc-grid tr:hover td{background:var(--pc-hover)}
.pc-grid td[aria-selected="true"],.pc-grid tr[aria-selected="true"] td{background:var(--pc-select);box-shadow:inset 0 0 0 1px var(--pc-accent)}
.pc-grid td input{width:100%;border:0;padding:0;font:inherit;background:transparent;color:inherit;outline:0}
.pc-statusbar{display:flex;align-items:center;background:var(--pc-face);box-shadow:inset 0 1px 0 var(--pc-line);font-size:12px;color:var(--pc-muted)}
.pc-statusbar span{padding:0 10px;border-right:1px solid var(--pc-line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc-statusbar span[data-fill]{flex:1}
.pc-buttons{display:flex;gap:2px;padding:3px;align-items:stretch;background:var(--pc-face)}
.pc-buttons[data-orientation="vertical"]{flex-direction:column}
.pc-buttons[data-wrap]{flex-wrap:wrap}
.pc-buttons h4{margin:8px 4px 4px;font-size:12px;font-weight:600;color:var(--pc-muted);width:100%}
.pc-buttons button{display:inline-flex;align-items:center;gap:7px;border:0;background:none;border-radius:2px;padding:0 10px;min-height:24px;cursor:pointer;color:var(--pc-text);font:inherit}
.pc-buttons button:hover:not(:disabled){background:var(--pc-hover)}
.pc-buttons button:active:not(:disabled){background:var(--pc-active)}
.pc-buttons button[aria-pressed="true"]{background:var(--pc-select);color:var(--pc-link)}
.pc-buttons hr{border:0;border-left:1px solid var(--pc-line);margin:4px 5px}
.pc-menu,.pc-menu ul{list-style:none;margin:0;padding:0}
.pc-menu{display:flex;align-items:stretch;background:var(--pc-face);user-select:none}
.pc-menu>li{position:relative;display:flex}
.pc-menu [data-path]{padding:0 10px;line-height:30px;border-radius:2px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:16px}
.pc-menu [data-path]:hover{background:var(--pc-hover)}
.pc-menu ul [data-path]:hover,.pc-menu[data-kind="popup"] [data-path]:hover{background:var(--pc-accent);color:var(--pc-accent-text)}
.pc-menu [data-path] kbd{margin-left:auto;color:var(--pc-muted);font:inherit;font-size:12px}
.pc-menu [data-path]:hover kbd{color:inherit}
.pc-menu ul{display:none;position:absolute;left:0;top:100%;min-width:200px;background:var(--pc-popover);border-radius:4px;box-shadow:var(--pc-shadow);padding:5px;z-index:900}
.pc-menu ul ul{left:100%;top:-5px}
.pc-menu li:hover>ul{display:block}
.pc-menu [data-separator]{border-top:1px solid var(--pc-line);margin:5px}
.pc-menu[data-kind="popup"]{display:block;height:auto!important;z-index:950;min-width:200px;background:var(--pc-popover);border-radius:4px;box-shadow:var(--pc-shadow);padding:5px}
.pc-menu[data-kind="popup"] li{position:relative}
.pc-menu[data-kind="popup"]>li>ul{left:100%;top:-5px}
.pc-menu [aria-disabled="true"]{opacity:.5}
.pc-date{display:flex}
.pc-calendar{background:var(--pc-popover);border-radius:4px;box-shadow:var(--pc-shadow);padding:5px;display:flex;flex-direction:column;gap:4px;user-select:none}
.pc-calendar header{display:flex;align-items:center;justify-content:space-between;font-weight:600}
.pc-calendar header button{border:0;background:none;cursor:pointer;width:30px;height:30px;border-radius:2px;color:var(--pc-muted)}
.pc-calendar header button:hover{background:var(--pc-hover)}
.pc-calendar table{width:100%;border-collapse:collapse;text-align:center;font-size:14px}
.pc-calendar th{color:var(--pc-muted);font-weight:600;padding:2px}
.pc-calendar td{padding:4px;border-radius:2px;cursor:pointer}
.pc-calendar td[data-date]:hover{background:var(--pc-hover)}
.pc-calendar td[data-other]{color:var(--pc-muted)}
.pc-calendar td[aria-selected="true"]{background:var(--pc-accent);color:var(--pc-accent-text)}
.pc-color{display:flex}
.pc-color input,.pc-property-grid input[type="color"]{box-sizing:border-box;width:100%;height:100%;min-height:24px;padding:2px;border:0;border-radius:2px;background:var(--pc-window);box-shadow:var(--pc-input);cursor:pointer}
.pc-dialog{display:flex;align-items:center;justify-content:center;background:rgba(17,20,24,.7);z-index:2000}
.pc-dialog-box{min-width:300px;max-width:min(520px,92vw);background:var(--pc-face);border-radius:4px;box-shadow:var(--pc-shadow);padding:0 0 15px;display:flex;flex-direction:column;gap:15px;overflow:hidden}
.pc-dialog-box h2{margin:0;padding:0 15px;min-height:40px;font-size:16px;font-weight:600;display:flex;gap:10px;align-items:center;background:var(--pc-window);box-shadow:0 1px 0 var(--pc-line)}
.pc-dialog-box p{margin:0 15px;white-space:pre-wrap}
.pc-dialog-box input{margin:0 15px;width:auto;height:30px}
.pc-dialog-box footer{display:flex;justify-content:flex-end;gap:10px;padding:0 15px}
.pc-dialog-box footer button,.pc-find footer button{min-width:80px;height:30px;padding:0 10px;border:0;border-radius:2px;background:var(--pc-raised);box-shadow:var(--pc-control);cursor:pointer;font:inherit;color:var(--pc-text)}
.pc-dialog-box footer button:hover,.pc-find footer button:hover{background:var(--pc-hover-raised,var(--pc-hover))}
.pc-dialog-box footer button:first-child{background:var(--pc-accent);color:var(--pc-accent-text);box-shadow:inset 0 0 0 1px rgba(17,20,24,.2),0 1px 2px rgba(17,20,24,.1)}
.pc-dialog-box footer button:first-child:hover{background:var(--pc-accent-hover)}
.pc-find{z-index:1500;display:flex;flex-direction:column;gap:8px;padding:15px;background:var(--pc-popover);border-radius:4px;box-shadow:var(--pc-shadow);height:auto!important}
.pc-find label{display:flex;gap:8px;align-items:center;font-size:14px}
.pc-find input[type="text"]{flex:1;height:30px}
.pc-find footer{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.pc-property-grid{background:var(--pc-face)}
.pc-pg-header{color:var(--pc-text);background:var(--pc-bg);box-shadow:inset 0 -1px 0 var(--pc-line),inset 0 1px 0 var(--pc-line);min-height:30px}
.pc-pg-header [data-fold]{color:var(--pc-muted);text-align:center}
.pc-pg-header button{height:22px;padding:0 8px;border:0;border-radius:2px;background:var(--pc-raised);box-shadow:var(--pc-control);color:var(--pc-text);font:inherit;font-size:12px;cursor:pointer}
.pc-pg-header button:hover{background:var(--pc-hover-raised,var(--pc-hover))}
.pc-pg-row{min-height:28px}
.pc-pg-row>label{color:var(--pc-muted)}
.pc-pg-row input:not([type="checkbox"]):not([type="color"]),.pc-pg-row select{height:24px;min-height:24px}
.pc-pg-row textarea{padding:4px 8px;resize:vertical}
.pc-pg-row[data-dragover]{box-shadow:inset 0 0 0 1px var(--pc-accent)}
`;
