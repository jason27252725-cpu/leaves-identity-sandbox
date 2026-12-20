const css = `
.li-dialog.li-project-catalog {
  --pc-edge:#363636; --pc-muted:#a8a8a8; --pc-base:#151515; --pc-raised:#1b1b1b;
  width:min(1510px,calc(100vw - 24px));
}
.li-project-catalog>header {padding:9px 16px;background:#1a1a1a!important}
.li-project-catalog>header h2 {font-size:15px;white-space:nowrap}
.li-project-catalog .pc-brand {color:#eee;letter-spacing:.14em;font-size:12px;margin-right:15px}
.li-project-catalog .li-dialog-body {
  display:flex;flex-direction:column;min-height:0;padding:0!important;overflow:hidden;background:var(--pc-base)
}
.li-project-catalog .pc-nav,.li-project-catalog .pc-heading,.li-project-catalog .pc-tools,
.li-project-catalog .pc-bottom,.li-project-catalog .pc-detail-actions {
  display:flex;flex:none;align-items:center;gap:8px
}
.li-project-catalog [hidden] {display:none!important}
.li-project-catalog .pc-nav {
  padding:0 12px;overflow-x:auto;border-bottom:1px solid var(--pc-edge);background:var(--pc-raised)
}
.li-project-catalog .pc-nav button {
  background:transparent;border:0;border-radius:0;white-space:nowrap;font-size:13px;color:#bdbdbd
}
.li-project-catalog .pc-nav [aria-current=page] {
  margin-left:auto;padding:5px 10px;font-size:13px;white-space:nowrap;
  color:#151515;background:#ededed;border-radius:6px;border:1px solid var(--pc-edge)
}
.li-project-catalog .pc-heading {justify-content:space-between;padding:12px 17px;border-bottom:1px solid var(--pc-edge)}
.li-project-catalog .pc-heading h1 {font-size:24px;margin:0;color:#f2f2f2}
.li-project-catalog .pc-heading p {margin:0;font-size:13px;color:var(--pc-muted)}
.li-project-catalog .pc-actions {display:flex;gap:6px;flex-wrap:wrap}
.li-project-catalog .pc-tools {padding:7px 12px;border-bottom:1px solid var(--pc-edge);background:var(--pc-raised);flex-wrap:wrap}
.li-project-catalog .pc-tools .li-field {display:grid;gap:0;margin:0;min-width:0}
.li-project-catalog .pc-tools .li-field>span {font-size:11px;line-height:1.3}
.li-project-catalog .pc-tools :is(input,select,button),.li-project-catalog .pc-heading button,
.li-project-catalog .pc-detail button,.li-project-catalog .pc-bottom button {min-height:31px;padding:4px 9px;font-size:13px}
.li-project-catalog .pc-tools input {width:min(210px,35vw);min-width:90px}
.li-project-catalog .pc-tools .pc-end {margin-left:auto;align-self:end}
.li-project-catalog .pc-tools>button {align-self:end}
.li-project-catalog .pc-main {flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) clamp(230px,23%,345px)}
.li-project-catalog .pc-main.pc-wide {grid-template-columns:minmax(0,1fr)}
.li-project-catalog .pc-scroll {min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;background:#141414}
.li-project-catalog table {border-collapse:separate;border-spacing:0;width:100%;min-width:560px}
.li-project-catalog th {position:sticky;top:0;z-index:1;background:#202020;color:#bdbdbd}
.li-project-catalog :is(th,td) {padding:7px 10px;font-size:13px;border-bottom:1px solid #2c2c2c;text-align:left}
.li-project-catalog td:nth-child(1),.li-project-catalog td:nth-child(5),.li-project-catalog td:nth-child(6) {white-space:nowrap;font-variant-numeric:tabular-nums}
.li-project-catalog tbody tr:hover {background:#202020}
.li-project-catalog tbody tr[data-current=true] {background:#282828}
.li-project-catalog tbody tr[data-current=true] td:first-child {box-shadow:inset 2px 0 #9a9a9a}
.li-project-catalog td button {padding:4px 6px;min-height:26px;font-size:13px;text-align:left;background:transparent;border-color:transparent}
.li-project-catalog td .pc-member-count {border-color:#414141;min-width:39px;text-align:center}
.li-project-catalog .pc-status-chip {display:inline-block;white-space:nowrap;padding:2px 7px;border-radius:5px;border:1px solid #3d3d3d;background:#252525;color:#c5c5c5;font-size:12px}
.li-project-catalog .pc-status-chip[data-status=open] {color:#b8d7bd;background:#233128;border-color:#3e5946}
.li-project-catalog .pc-status-chip:is([data-status=pending],[data-status=unassigned]) {color:#edd1a2;background:#342a1e;border-color:#654c2b}
.li-project-catalog .pc-status-chip:is([data-status=review],[data-status=removed]) {color:#edb8b8;background:#372525;border-color:#684444}
.li-project-catalog .pc-detail {min-width:0;min-height:0;display:flex;flex-direction:column;gap:11px;padding:11px 14px;background:#1e1e1e;border-left:1px solid var(--pc-edge)}
.li-project-catalog .pc-detail h3 {margin:0;font-size:16px}
.li-project-catalog .pc-detail p {margin:0;color:#c2c2c2;font-size:13px;overflow-wrap:anywhere}
.li-project-catalog .pc-detail-body {min-height:0;overflow:auto;overscroll-behavior:contain}
.li-project-catalog .pc-detail-actions {justify-content:flex-start;flex-wrap:wrap;margin-top:auto}
.li-project-catalog .pc-readout {display:grid;gap:5px;margin:0}
.li-project-catalog .pc-readout dt {font-size:11px;color:#b6b6b6;padding-top:3px}
.li-project-catalog .pc-readout dd {margin:0;padding:5px 7px;border-radius:5px;border:1px solid #404040;background:#171717;overflow-wrap:anywhere;font-size:13px}
.li-project-catalog .pc-bottom {
  padding:7px 12px;border-top:1px solid var(--pc-edge);color:var(--pc-muted);font-size:12px;flex-wrap:wrap
}
.li-project-catalog .pc-bottom strong {color:#eee}
.li-project-catalog .pc-bottom button {margin-left:auto}
.li-project-catalog>.li-status {padding:5px 12px;border-top:1px solid var(--pc-edge)}
.li-project-catalog>.li-status:empty {display:none}
.li-project-catalog .pc-empty {padding:13px;color:var(--pc-muted)}
.li-project-window .pc-people-list {display:grid;gap:5px;max-height:48dvh;overflow:auto}
.li-project-window .pc-people-row {display:flex;justify-content:space-between;align-items:center;text-align:left;gap:7px;white-space:normal}
.li-project-window .pc-people-row small {font-size:12px;color:inherit;opacity:.7}
.li-project-window .pc-people-row[aria-pressed=true] {background:#eeeeec!important;color:#151515!important;border-color:#eee!important}
.li-project-window :is(.pc-warning,.pc-impact-note) {display:block;margin:7px 0;padding:8px;border-radius:6px;border:1px solid #594c37;background:#2a2419;color:#dbc8aa;font-size:13px}
.li-project-window .pc-impact-actions {display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.li-project-window .pc-mutation-field {display:grid;gap:4px;margin:9px 0}
.li-project-preview .li-dialog-body {display:flex;flex-direction:column;gap:8px}
.li-project-preview .li-dialog-body>.li-table-wrap {min-height:0;max-height:45dvh;overflow:auto}
.li-project-preview input[type=checkbox] {width:auto;min-height:0}
@container(max-width:760px) {
  .li-project-catalog .pc-main {grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(110px,1fr) minmax(80px,0.55fr)}
  .li-project-catalog .pc-main.pc-wide {grid-template-rows:minmax(0,1fr)}
  .li-project-catalog .pc-detail {border-left:0;border-top:1px solid var(--pc-edge);padding:7px 12px;gap:5px}
  .li-project-catalog .pc-readout {grid-template-columns:auto minmax(80px,1fr) auto minmax(80px,1fr);align-items:center}
  .li-project-catalog .pc-heading {padding:8px 12px}
  .li-project-catalog .pc-heading h1 {font-size:19px}
}
@container(max-width:520px) {
  .li-project-catalog .pc-main {grid-template-rows:minmax(75px,1fr) minmax(62px,0.6fr)}
  .li-project-catalog .pc-heading p,.li-project-catalog .pc-tools .pc-end,.li-project-catalog .pc-bottom small {display:none}
  .li-project-catalog .pc-readout {grid-template-columns:auto minmax(80px,1fr)}
  .li-project-catalog .pc-nav {scrollbar-width:thin}
}
`;

export function installProjectCatalogStyle() {
  if (document.getElementById('leaves-project-catalog-style')) return;
  const style = document.createElement('style');
  style.id = 'leaves-project-catalog-style';
  style.textContent = css;
  document.head.append(style);
}
