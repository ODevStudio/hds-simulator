import { createRenderer } from './renderer.mjs';
import { presentPixels } from './view.mjs';
import { readSettings } from './storage.mjs';

export async function startDashboard(type) {
  const wifi = type === 'wifi';
  const label = wifi ? 'WiFi' : 'BLE';
  const scale = document.getElementById('scale-window');
  const links = document.querySelector('.drs-links');
  const active = links.querySelector('[href="?drs='+type+'"]');
  active.setAttribute('aria-current','page');
  const menu = document.querySelector('.deployment-nav [aria-current]');
  if (menu) menu.removeAttribute('aria-current');
  else links.prepend(Object.assign(document.createElement('a'), {href:'./',textContent:'Menu'}));
  document.title = 'SofronioDRS · '+label+' simulator';
  document.body.classList.add('drs');
  const top = document.createElement('section');
  top.className = 'drs-top';
  const display = document.createElement('div');
  display.className = 'drs-display';
  const zoom = document.createElement('button');
  zoom.type = 'button';
  zoom.className = 'oled-zoom';
  zoom.setAttribute('aria-pressed','false');
  zoom.setAttribute('aria-label','Enlarge OLED');
  zoom.title = 'Enlarge OLED';
  zoom.onclick = () => {
    const enlarged = display.classList.toggle('enlarged');
    zoom.title = enlarged ? 'Show scale' : 'Enlarge OLED';
    zoom.setAttribute('aria-label',zoom.title);
    zoom.setAttribute('aria-pressed',String(enlarged));
  };
  scale.querySelector('.scale-layer').append(zoom);
  display.append(scale);
  const state = document.createElement('div');
  state.className = 'drs-state';
  state.innerHTML = '<strong>HDS Simulator</strong><span><i class="live-dot"></i><output>Ready</output></span>';
  top.append(links,display,state);
  document.querySelector('.app-header').replaceWith(top);
  const dashboard = document.createElement('iframe');
  const settings = readSettings();
  if (settings.integration === 'drs') dashboard.drsSettings = settings;
  dashboard.title = 'SofronioDRS '+label;
  dashboard.setAttribute('allow','bluetooth \'none\'');
  document.querySelector('.workspace').replaceWith(dashboard);
  const [renderer, page] = await Promise.all([createRenderer(),wifi ? import('./drs-wifi.mjs') : import('./drs-ble.mjs')]);
  const icons = {wifiEnabled:wifi, wifiConnected:wifi, bleEnabled:!wifi, bleConnected:!wifi, batteryPercent:82};
  const oled = document.getElementById('oled');
  const output = state.querySelector('output');
  const circle = scale.querySelector('#circle');
  const square = scale.querySelector('#square');
  circle.title = 'Tare';
  circle.setAttribute('aria-label','Circle: Tare');
  for (const button of [circle,square]) {
    button.onclick = () => dashboard.dispatchEvent(new CustomEvent('drs-button',{detail:button.id}));
  }
  dashboard.addEventListener('drs-frame',event => {
    const drs = event.detail;
    const running = drs.extraction && (drs.phase === 1 || drs.phase === 2);
    circle.disabled = running;
    square.disabled = false;
    const action = running ? 'Stop brew' : drs.extraction && drs.phase === 3 ? 'Done' : 'Start brew';
    if (square.title !== action) {
      square.title = action;
      square.setAttribute('aria-label','Square: '+action);
    }
    const label = drs.extraction ? ['Ready','First drop','Brewing','Result'][drs.phase] : drs.guide ? 'Dose' : 'Ready';
    output.value = label;
    oled.setAttribute('aria-label', label+', '+drs.weight.toFixed(1)+' g, '+drs.seconds+' s');
    presentPixels(renderer.render({screen:'sofronio',weight:drs.weight, timerMs:drs.seconds*1000,
      timerRunning:!!drs.trun, now:drs.now, tareUntil:drs.tareUntil, icons, drs}));
  });
  dashboard.srcdoc = page.default;
  return renderer.metadata;
}
