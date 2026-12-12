import { createRenderer } from './renderer.mjs';
import { presentPixels } from './view.mjs';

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
  const display = document.createElement('button');
  display.type = 'button';
  display.className = 'drs-display';
  display.setAttribute('aria-pressed','false');
  display.setAttribute('aria-label','Enlarge OLED');
  display.title = 'Enlarge OLED';
  display.onclick = () => {
    const enlarged = display.classList.toggle('enlarged');
    display.title = enlarged ? 'Show scale' : 'Enlarge OLED';
    display.setAttribute('aria-label',display.title);
    display.setAttribute('aria-pressed',String(enlarged));
  };
  scale.querySelectorAll('button').forEach(button => button.remove());
  display.append(scale);
  const state = document.createElement('div');
  state.className = 'drs-state';
  state.innerHTML = '<strong>HDS Simulator</strong><span><i class="live-dot"></i><output>Ready</output></span>';
  top.append(links,display,state);
  document.querySelector('.app-header').replaceWith(top);
  const dashboard = document.createElement('iframe');
  dashboard.title = 'SofronioDRS '+label;
  dashboard.setAttribute('allow','bluetooth \'none\'');
  document.querySelector('.workspace').replaceWith(dashboard);
  const [renderer, page] = await Promise.all([createRenderer(),wifi ? import('./drs-wifi.mjs') : import('./drs-ble.mjs')]);
  const icons = {wifiEnabled:wifi, wifiConnected:wifi, bleEnabled:!wifi, bleConnected:!wifi, batteryPercent:82};
  const oled = document.getElementById('oled');
  const output = state.querySelector('output');
  dashboard.addEventListener('drs-frame',event => {
    const drs = event.detail;
    const label = drs.extraction ? ['Ready','First drop','Brewing','Result'][drs.phase] : drs.guide ? 'Dose' : 'Ready';
    output.value = label;
    oled.setAttribute('aria-label', label+', '+drs.weight.toFixed(1)+' g, '+drs.seconds+' s');
    presentPixels(renderer.render({screen:'sofronio',weight:drs.weight, timerMs:drs.seconds*1000,
      timerRunning:!!drs.trun, now:drs.now, icons, drs}));
  });
  dashboard.srcdoc = page.default;
  return renderer.metadata;
}
