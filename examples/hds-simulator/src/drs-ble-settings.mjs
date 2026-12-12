function saveScaleSetting(key, amount, enabled) {
  const value = Math.round(amount * 10);
  return key === 'target' ? transport.send(7, [Number(enabled), value]) :
    transport.send(6, [Number(key === 'espresso'), value & 255, value >> 8]);
}

function settings() {
  const online = connected && frame;
  const options = [...smoothingLevels].map(([ms, name]) =>
    `<option value="${ms}" ${ms === smoothingMs ? 'selected' : ''}>${name} · ${ms ? ms + ' ms' : 'Scale value'}</option>`).join('');
  const dose = (key, name) => `<form id="${key}Form">${number(key, name + ' dose (g)', frame[key], 1, 100, 0.5)}
    <button>Save</button></form>`;
  const scale = online ? `${dose('pour','Pour-over')}${dose('espresso','Espresso')}
    <form id="targetForm">${number('ratio','Espresso ratio', frame.ratio, 1, 4)}
    <label>Target<input type="checkbox" id="enabled" ${frame.enabled ? 'checked' : ''}></label><button>Save</button></form>
    <div class="spread"><b id="mass"></b><button id="capture"></button></div>
    <label class="spread">Subtract container<input type="checkbox" id="subtract" ${frame.subtract ? 'checked' : ''}></label>` :
    action('connectScale','bluetooth','Connect scale',true);
  modal('Settings', `<div class="stack"><label>Dashboard flow smoothing<select id="smoothing">${options}</select></label>
    <small>Scale</small>${scale}</div>`);
  $('smoothing').onchange = safe(event => {
    setSmoothing(Number(event.target.value));
    localStorage.setItem(smoothingKey, String(smoothingMs));
  });
  if (!online) {
    click('connectScale', connections);
    return;
  }
  updateContainer();
  for (const key of ['pour','espresso','target']) {
    $(key + 'Form').onsubmit = safe(async event => {
      event.preventDefault();
      await saveScaleSetting(key, +$(key === 'target' ? 'ratio' : key).value, $('enabled').checked);
      $('error').textContent = 'Saved on ' + (simulation ? 'simulator.' : 'scale.');
    });
  }
  click('capture', () => transport.send(8, [Number(frame.capture !== 1)]));
  $('subtract').onchange = safe(async () => {
    try { await transport.send(9, [+$('subtract').checked]); }
    catch (error) { $('subtract').checked = frame.subtract; throw error; }
  });
}
function updateContainer() {
  if (!$('mass') || !$('dialog').open) return;
  $('mass').textContent = frame.capture === 1 ? 'Waiting for stable weight' :
    frame.capture === 2 ? 'Save failed' : 'Container · ' + frame.container + ' g';
  $('capture').textContent = frame.capture === 1 ? 'Cancel' : 'Capture';
  $('subtract').disabled = !frame.container || frame.capture === 1;
}
