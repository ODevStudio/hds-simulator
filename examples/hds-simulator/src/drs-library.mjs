const historyDb = makeDrsHistory();
const presets = drsRecipePresets.map(validateDrsRecipe);
const photos = ['hoffmann.webp', 'kasuya.webp', 'howell.webp'].map(file => typeof demoPhotos === 'undefined' ? null : demoPhotos[file]);
const collection = new Map(brewCollection.pour_over.map(entry =>
  [readDrsRecipeFile(JSON.stringify(entry.document)), entry]));
const leverProfiles = brewCollection.espresso;
const isEspresso = r => leverProfiles.includes(r);
const defaults = [...presets, ...collection.keys(), ...leverProfiles];
const recipeKey = r => defaults.includes(r) ? r : 'saved:' + r.name;

function sources(entry) {
  const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
  const guides = entry.sources || [entry.source];
  const guideLinks = guides.map((url,i) => link(url, 'Guide ' + (i + 1))).join(' · ');
  if (onScale) return `<details class="sources"><summary>Brewing guides</summary>
    <p>${esc(entry.adaptation)}</p>${guideLinks}</details>`;
  const { photo } = entry;
  const credit = photo.source
    ? link(photo.source, 'Photo: ' + photo.credit) + ' · ' + link(photo.license_url, photo.license)
    : esc(photo.credit);
  return `<details class="sources"><summary>Guide &amp; image credits</summary>
    <p>${esc(entry.adaptation)}</p>
    ${guideLinks} ·
    ${credit}</details>`;
}

async function photo(name, blob) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('sofronio-photos', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('photos');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', blob === undefined ? 'readonly' : 'readwrite');
    const store = tx.objectStore('photos');
    const request = blob ? store.put(blob, name) : blob === null ? store.delete(name) : store.get(name);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
    db.close();
  });
}

async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|heic|heif|avif)$/.test(file.type) || file.size > 20000000) {
    throw new Error('Choose a photo under 20 MB.');
  }
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const factor = Math.min(1, 1200 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, image.width * factor);
  canvas.height = Math.max(1, image.height * factor);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) :
    reject(new Error('Photo could not be resized.')), 'image/jpeg', 0.84));
}

function bindPhotos(recipes) {
  document.querySelectorAll('[data-photo]').forEach(async image => {
    const recipe = recipes[+image.dataset.photo];
    const entry = isEspresso(recipe) ? recipe : collection.get(recipe);
    const asset = entry?.photo.file || photos[presets.indexOf(recipe)];
    if (asset) image.src = asset;
    else {
      const file = await photo(recipe.name).catch(() => null);
      if (file && image.isConnected) {
        image.onload = image.onerror = () => URL.revokeObjectURL(image.src);
        image.src = URL.createObjectURL(file);
      }
    }
  });
}

function download(name, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.csv') ? 'text/csv' : 'application/json' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

function importFile(accept, limit, consume) {
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = accept;
  file.onchange = safe(async () => {
    if (!file.files.length) return;
    if (file.files[0].size > limit) throw new Error('File too large.');
    await consume(await file.files[0].text());
  });
  file.click();
}

const water = r => Math.max(...r.steps.map(s => s.target_dg)) / 10;
function pours(r) {
  const count = r.steps.filter(s => s.target_dg).length;
  return count + (count === 1 ? ' pour' : ' pours');
}
const duration = r => r.steps.reduce((sum, s) => sum + s.seconds, 0);
const recipeTime = r => r.timing === 'time' ? clock(duration(r)) : 'By weight';
const facts = r => `<div class="facts"><span>${icon('coffee')}${r.dose_dg / 10} g</span>
  <span>${icon('droplet')}${water(r)} g</span><span>${icon('timer')}${recipeTime(r)}</span></div>`;

function recipePlan(r) {
  return drsBuildRecipePlan({ ...r, steps: r.steps.map(s => ({ ...s, pace_s: drsRecipeStepPace(s) })) });
}

function timeline(r) {
  const plan = recipePlan(r);
  const points = plan?.weight || r.steps.map((s, i) => [i + 1, Math.max(...r.steps.slice(0, i + 1).map(step => step.target_dg)) / 10]);
  const path = points.map(([t, w]) => [t * 320 / (plan?.durationMs || points.length), 50 - w * 46 / water(r)]);
  return `<svg class="profile" viewBox="0 0 320 54" preserveAspectRatio="none" aria-label="Recipe weight plan">
    <polygon points="0,54 ${path.join(' ')} 320,54"/>
    <polyline pathLength="1" points="${path.join(' ')}"/>${path.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.8"/>`).join('')}</svg>`;
}

function stepsList(r) {
  return r.steps.map((s, i) => `<li><span>${i + 1}</span><b>${esc(s.cue || (s.target_dg ? 'Pour' : 'Wait'))}</b>
    <span>${s.target_dg ? s.target_dg / 10 + ' g' : ''}</span><span>${s.seconds ? clock(s.seconds) : 'Auto'}</span></li>`).join('');
}

let recipeFilters = {};
const recipeDose = r => isEspresso(r) ? r.settings.espresso : r.dose_dg / 10;

function brewerName(r) {
  const brewer = r.prep?.brewer || 'Unspecified';
  if (isEspresso(r)) return brewer.split(',')[0];
  return ['Hario V60','Hario Switch','Chemex','Kalita Wave','Origami','Orea V3','Orea V4','Pour-over dripper']
    .find(name => brewer.startsWith(name)) || brewer;
}

function recipeCaption(r) {
  if (isEspresso(r)) return 'Manual espresso · 1:' + r.settings.ratio;
  return (defaults.includes(r) ? '' : 'Mine · ') + pours(r) + ' · 1:' + (water(r) / recipeDose(r)).toFixed(1);
}

function showRecipes(recipes) {
  $('filter').setAttribute('aria-pressed', Object.values(recipeFilters).some(Boolean));
  function group(name, matches) {
    const options = recipes.map((r,i) => matches(r) ?
      `<option value="${i}">${esc(r.name)}${defaults.includes(r) ? '' : ' · Mine'}</option>` : '').join('');
    return options ? `<optgroup label="${name}">${options}</optgroup>` : '';
  }
  $('shelf').innerHTML = `<div class="deck" role="region" aria-roledescription="carousel" aria-label="Recipes">
      <div id="covers">${recipes.map((r, i) =>
        `<button class="recipe" aria-label="${esc(r.name)}${defaults.includes(r) ? '' : ' · Mine'}" data-i="${i}">
          ${onScale ? recipeArt(r) : `<span class="picture">${icon('funnel')}<img draggable="false" alt="" data-photo="${i}"></span>`}
          <span class="caption"><small>${recipeCaption(r)}</small>
          <strong>${esc(r.name)}</strong></span></button>`).join('')}</div>
      <div class="paging">${action('prev','arrow-left','Previous recipe')}
        <select id="picker" aria-label="Choose recipe">
          ${group('Scale presets',r => presets.includes(r))}${group('Web recipes',r => collection.has(r))}
          ${group('Manual espresso',isEspresso)}${group('My recipes',r => !defaults.includes(r))}
        </select>
        <span id="position" aria-live="polite"></span>${action('nextRecipe','arrow-right','Next recipe')}</div>
    </div><div class="selection"><div id="plan"></div><div id="totals"></div>
      ${action('prepare','arrow-right','Prepare',true)}</div>`;
  if (!onScale) bindPhotos(recipes);
  bindCovers(recipes);
  $('prev').disabled = $('nextRecipe').disabled = recipes.length === 1;
}

function matchingRecipes(recipes, {method, brewer, dose, amount}) {
  return recipes.filter(r => {
    if (method && method !== (isEspresso(r) ? 'espresso' : 'pour')) return false;
    if (brewer && brewer !== brewerName(r)) return false;
    if (dose && Number(dose) !== recipeDose(r)) return false;
    if (!amount) return true;
    if (isEspresso(r)) return amount === String(r.target_g);
    const grams = water(r);
    return amount === (grams <= 250 ? 'small' : grams <= 400 ? 'medium' : 'large');
  });
}

function filterRecipes(recipes) {
  modal('Filter recipes', `<div id="filters" class="stack">
    <div id="methods" role="group" aria-label="Brew method">
      <label><input type="radio" name="method" value="">All</label>
      <label><input type="radio" name="method" value="pour">Pour-over</label>
      <label><input type="radio" name="method" value="espresso">Espresso</label>
    </div>
    <label>Brewer<select id="byBrewer"></select></label>
    <label>Coffee dose<select id="byDose"></select></label>
    <label><span id="amountLabel"></span><select id="byWater"></select></label>
    <div class="spread">${action('resetFilters','rotate-ccw','Clear filters')}
      <button class="primary" id="applyFilters" aria-live="polite"></button></div></div>`);
  const methods = $('methods').querySelectorAll('input');
  for (const input of methods) input.checked = input.value === (recipeFilters.method || '');
  const selection = () => ({
    method: $('methods').querySelector(':checked').value,
    brewer: $('byBrewer').value, dose: $('byDose').value, amount: $('byWater').value
  });
  function options(id, label, html, value) {
    const select = $(id);
    select.innerHTML = `<option value="">${label}</option>` + html;
    select.value = value || '';
    if (select.selectedIndex < 0) select.selectedIndex = 0;
  }
  const weights = values => [...new Set(values)].sort((a,b) => a-b)
    .map(g => `<option value="${g}">${g} g</option>`).join('');
  function refresh(previous) {
    const { method } = selection();
    const candidates = matchingRecipes(recipes, {method});
    const brewers = [...new Set(candidates.map(brewerName))].sort();
    options('byBrewer', 'All brewers', brewers.map(name => '<option>' + esc(name) + '</option>').join(''), previous.brewer);
    const available = matchingRecipes(candidates, {brewer:$('byBrewer').value});
    options('byDose', 'Any dose', weights(available.map(recipeDose)), previous.dose);
    const shots = available.filter(isEspresso);
    const hasWater = shots.length < available.length;
    $('amountLabel').textContent = !hasWater ? 'Espresso yield' : shots.length ? 'Hot water or yield' : 'Hot water';
    const waterOptions = `<optgroup label="Hot water"><option value="small">Up to 250 g</option>
      <option value="medium">Over 250 to 400 g</option><option value="large">Over 400 g</option></optgroup>`;
    const yields = '<optgroup label="Espresso yield">' + weights(shots.map(r => r.target_g)) + '</optgroup>';
    options('byWater', 'Any amount', (hasWater ? waterOptions : '') + (shots.length ? yields : ''), previous.amount);
  }
  function preview() {
    const count = matchingRecipes(recipes, selection()).length;
    $('applyFilters').disabled = !count;
    $('applyFilters').textContent = count ? 'Show ' + count + (count === 1 ? ' recipe' : ' recipes') : 'No matches';
  }
  function apply(filters) {
    recipeFilters = filters;
    $('dialog').close();
    showRecipes(matchingRecipes(recipes, filters));
  }
  $('filters').onchange = event => {
    if (event.target.name === 'method' || event.target.id === 'byBrewer') refresh(selection());
    preview();
  };
  click('applyFilters', () => apply(selection()));
  click('resetFilters', () => apply({}));
  refresh(recipeFilters);
  preview();
}

async function library() {
  const recipes = [...defaults, ...await drsBrowserRecipes.read()];
  if (mode !== 'Recipes' || live) return;
  workspace.innerHTML = titleBar('Recipes', action('filter','funnel','Filter recipes') +
    action('load', 'upload', 'Import recipe') +
    `<button id="new" class="primary" aria-label="New recipe" title="New recipe">${icon('plus')}<span>New recipe</span></button>`) +
    `<div id="shelf"></div>
    <div class="weigh"><span>${icon('scale')}Scale</span><strong id="scaleNow"></strong>${action('quickTare','rotate-ccw','Tare')}</div>`;
  click('filter', () => filterRecipes(recipes));
  const matches = matchingRecipes(recipes, recipeFilters);
  if (!matches.length) recipeFilters = {};
  showRecipes(matches.length ? matches : recipes);
  updateSetup();
  click('quickTare', () => connected ? transport.send(5) : connections());
  click('load', () => importFile('.json', drsRecipeFileLimit, text => editor(readDrsRecipeFile(text))));
  click('new', () => editor({ name: '', dose_dg: 160, steps: [{ target_dg: 2400, seconds: 90 }] }));
}

function prepare(r) {
  selectedKey = recipeKey(r);
  if (isEspresso(r)) return navigate('Espresso', {profile:r});
  const preset = defaults.includes(r);
  const entry = collection.get(r);
  workspace.innerHTML = titleBar(esc(r.name), action('back', 'arrow-left', 'Recipes') +
    action('edit', preset ? 'copy' : 'pencil', preset ? 'Edit a copy' : 'Edit recipe') +
    action('export', 'download', 'Export recipe') + (preset ? '' : action('remove', 'trash-2', 'Delete recipe'))) +
    `<div class="preparation"><div>${onScale ? recipeArt(r, true) : `<div class="picture"><img alt="${esc(entry?.photo.subject || '')}" data-photo="0"></div>`}${facts(r)}
      <p>${esc(Object.values(r.prep || {}).join(' / '))}${r.prep?.temperature_c ? ' °C' : ''}</p>
      <p>${esc(r.notes || '')}</p>${entry ? sources(entry) : ''}</div><div>
      ${entry?.ice_g ? `<strong class="ice">${entry.ice_g} g ice before tare · ${water(r)} g hot water</strong>` : ''}
      ${presets.includes(r) ? '' : '<div class="customNotice">Load or Start replaces the scale’s only Custom recipe.</div>'}
      ${startButtons()}${onScale ? '' : timeline(r)}<ol>${stepsList(r)}</ol></div></div>`;
  if (!onScale) bindPhotos([r]);
  click('back', library);
  click('edit', () => editor(preset ? { ...r, name: '' } : r, preset ? null : r));
  click('export', () => download(r.name + '.json', encodeDrsRecipeFile(r)));
  if (!preset) click('remove', async () => {
    if (!await askDelete('Delete recipe?', r.name + ' will be permanently removed from this browser.', 'Delete recipe')) return;
    await drsBrowserRecipes.update(items => items.filter(item => item.name !== r.name));
    if (!onScale) await photo(r.name, null);
    await library();
  });
  bindStart(r);
}

function editor(r, original) {
  workspace.innerHTML = titleBar(original ? 'Edit recipe' : 'New recipe', action('back', 'arrow-left', 'Cancel')) +
    `<form id="editForm"><div class="fields">
    <label>Name<input id="name" required maxlength="16" value="${esc(r.name)}"></label>
    ${number('dose', 'Coffee (g)', r.dose_dg / 10, 0.1, 300)}
    <label>Brewer<input id="brewer" maxlength="80" value="${esc(r.prep?.brewer || '')}"></label>
    <label>Grind<input id="grind" maxlength="80" value="${esc(r.prep?.grind || '')}"></label>
    <label>Water (°C)<input id="temp" type="number" step=".1" min=".1" max="100" value="${r.prep?.temperature_c ?? ''}"></label>
    ${onScale ? '' : '<label>Local photo<input id="photo" type="file" accept="image/*"></label>'}</div>
    <label>Notes<textarea id="notes" maxlength="1000">${esc(r.notes || '')}</textarea></label>
    <h2>Steps</h2><div id="rows"></div><div class="spread">${action('add','plus','Add step',true)}
    <button class="primary">Save recipe</button></div></form>`;
  function add(s = { target_dg: 0, seconds: 10 }) {
    if ($('rows').children.length >= 16) throw new Error('Maximum 16 steps.');
    const row = document.createElement('div');
    row.className = 'stepRow';
    row.innerHTML = `<label>Action<select><option>Pour</option><option>Wait</option></select></label>
      ${number('', 'Total (g)', s.target_dg / 10, 0, 1500)}
      ${number('', 'Time (s)', s.seconds, 0, 600, 1)}
      ${number('', 'Pace (s)', drsRecipeStepPace(s), 0, 600, 1)}
      <label>Cue<input maxlength="48" value="${esc(s.cue || '')}"></label>
      <button type="button" aria-label="Remove step" title="Remove step">${icon('trash-2')}</button>`;
    const select = row.querySelector('select');
    const [target, , pace] = row.querySelectorAll('input');
    select.onchange = () => {
      target.disabled = pace.disabled = !!select.selectedIndex;
      target.min = select.selectedIndex ? 0 : 0.1;
      if (select.selectedIndex) target.value = pace.value = 0;
    };
    select.selectedIndex = s.target_dg ? 0 : 1;
    select.onchange();
    row.querySelector('button').onclick = () => row.remove();
    $('rows').append(row);
  }
  r.steps.forEach(add);
  click('back', library);
  click('add', () => add());
  $('editForm').onsubmit = safe(async event => {
    event.preventDefault();
    const steps = [...$('rows').children].map(row => {
      const [target, duration, pace, cue] = row.querySelectorAll('input');
      return { target_dg: Math.round(+target.value * 10), seconds: +duration.value, pace_s: +pace.value, cue: cue.value };
    });
    const recipe = validateDrsRecipe({ name: $('name').value, dose_dg: Math.round(+$('dose').value * 10),
      notes: $('notes').value, prep: { brewer: $('brewer').value, grind: $('grind').value,
        temperature_c: $('temp').value ? +$('temp').value : undefined }, timing: drsRecipeTiming(steps), steps });
    const file = $('photo')?.files[0];
    const blob = file ? await shrink(file) : !onScale && original && await photo(original.name);
    await drsBrowserRecipes.update(items => {
      const list = items.filter(item => item.name !== original?.name);
      if (list.some(item => item.name === recipe.name)) throw new Error('Choose a different name.');
      if (original && list.length < items.length) return items.map(item => item.name === original.name ? recipe : item);
      if (list.length >= drsRecipeLibraryLimit) throw new Error('Library full.');
      return [...list, recipe];
    });
    if (blob) await photo(recipe.name, blob);
    if (!onScale && original && original.name !== recipe.name) await photo(original.name, null);
    recipeFilters = {};
    prepare(recipe);
  });
}
