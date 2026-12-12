let selectedKey;

function bindCovers(recipes) {
  const covers = $('covers');
  const buttons = [...covers.children];
  const count = buttons.length;
  let index = Math.max(0, recipes.findIndex(r => recipeKey(r) === selectedKey));
  let drag, skipClick;

  function select(next, refocus = false) {
    index = (next + count) % count;
    const r = recipes[index];
    selectedKey = recipeKey(r);
    $('picker').value = String(index);
    buttons.forEach((card, i) => {
      const offset = (i - index + count) % count;
      card.dataset.slot = !offset ? 'center' : offset === 1 ? 'right' : offset === count - 1 ? 'left' : 'off';
      card.inert = card.dataset.slot === 'off';
      card.setAttribute('aria-current', i === index);
      card.tabIndex = i === index ? 0 : -1;
    });
    if (refocus) buttons[index].focus({preventScroll:true});
    $('position').textContent = String(index + 1).padStart(2, '0') + ' / ' + String(count).padStart(2, '0');
    const espresso = isEspresso(r);
    if (onScale) $('plan').textContent = brewerName(r);
    else $('plan').innerHTML = espresso ? `<div class="machine">${icon('coffee')}${esc(brewerName(r))}</div>` : timeline(r);
    const details = espresso ? [['Yield',r.target_g + ' g'],['Ratio','1:' + r.settings.ratio]] :
      [['Water',water(r) + ' g'],['Time',recipeTime(r)]];
    $('totals').innerHTML = [['Dose',recipeDose(r) + ' g'], ...details]
      .map(([label,value]) => `<span><small>${label}</small><b>${value}</b></span>`).join('');
  }

  buttons.forEach((card, i) => card.onclick = event => {
    if (event.detail && skipClick) return;
    if (index === i) prepare(recipes[i]);
    else select(i, true);
  });
  click('prepare', () => prepare(recipes[index]));
  $('picker').onchange = event => select(Number(event.target.value));
  click('prev', () => select(index - 1));
  click('nextRecipe', () => select(index + 1));
  covers.onkeydown = event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    select(index + (event.key === 'ArrowLeft' ? -1 : 1), true);
  };
  covers.onpointerdown = event => {
    if (!event.isPrimary || event.button) return;
    skipClick = false;
    drag = { start:event.clientX, id:event.pointerId };
  };
  covers.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.start;
    if (Math.abs(dx) < 7 && !skipClick) return;
    skipClick = true;
    covers.setPointerCapture(drag.id);
    covers.classList.add('dragging');
    covers.style.setProperty('--shift', Math.max(-120, Math.min(120, dx * 0.6)) + 'px');
  };
  covers.onpointerup = covers.onpointercancel = covers.onlostpointercapture = event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.start;
    drag = null;
    covers.classList.remove('dragging');
    covers.style.removeProperty('--shift');
    if (event.type === 'pointerup' && Math.abs(dx) > 30) select(index - Math.sign(dx));
  };
  select(index);
}

function glass(espresso, key) {
  const vessel = espresso ? 'M33 67H107L100 112Q99 119 92 119H48Q41 119 40 112Z' :
    'M49 73H91L108 105Q114 119 99 119H41Q26 119 32 105Z';
  return `<svg class="glass" viewBox="0 0 140 140" aria-hidden="true">
    <defs>
      <clipPath id="cup-${key}"><path d="${vessel}"/></clipPath>
      <linearGradient id="coffee-${key}" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#f8be68"/><stop offset=".18" stop-color="#cc6a27"/><stop offset="1" stop-color="#5a2918"/>
      </linearGradient>
    </defs>
    <g class="hardware">
    ${espresso ? `<path d="M37 9H103V26Q103 32 98 32H42Q37 32 37 26Z"/>
      <path d="M104 17H136V25H104M45 32V38H95V32M60 38V43M80 38V43"/>
      <path class="stream" d="M60 43V117M80 43V117"/>
      <path d="M107 74H115C136 74 119 104 102 104"/>` :
      `<path class="stream" d="M70 1V27M70 59V116"/>
      <path d="M26 27H114L83 59H57ZM43 29L61 57M97 29L79 57M62 29L67 57M78 29L73 57"/>
      <path d="M34 59H106M49 59V72L38 66M91 59V73M94 73H106C126 73 127 95 108 99"/>`}
    </g>
    <g clip-path="url(#cup-${key})" stroke="none">
      <path d="${vessel}" fill="currentColor" opacity=".08"/>
      <g class="liquid">
        <path d="M0 0H140V65H0Z" fill="url(#coffee-${key})"/>
        <path class="wave" d="M0 0q12-5 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0V4H0Z" fill="#ffce87"/>
      </g>
    </g>
    <path d="${vessel}"/><path d="M53 109H61M50 101H58M47 93H55" opacity=".7"/>
    <path d="M20 126H120M27 132H113" class="base"/>
  </svg>`;
}

function mountGauge(f) {
  $('instrument').dataset.phase = 'preparing';
  $('vessel').innerHTML = glass(f.mode, 'live');
  const count = current.recipe?.steps.length || (!f.mode && f.guide && f.count) || 1;
  $('progress').innerHTML = '<i></i>'.repeat(count);
}

function advanceGauge(f, target, done, step) {
  const stage = $('instrument');
  const phase = done ? 'result' : f.phase === 2 ? 'running' : 'preparing';
  const pouring = !done && connected && f.trun && f.flow > 0.15;
  stage.classList.toggle('pouring', Boolean(pouring));
  if (phase !== stage.dataset.phase) stage.dataset.phase = phase;
  const goal = current.recipe ? water(current.recipe) : current.reference?.shot.result.weight_g || target;
  const level = Math.max(0, Math.min(1, f.weight / (goal || (f.mode ? 40 : 300))));
  $('vessel').style.setProperty('--fill', (119 - level * (f.mode ? 50 : 44)) + 'px');
  $('vessel').style.setProperty('--stream', Math.max(1.6, Math.min(6, f.flow / 2)) + 'px');
  const progress = $('progress');
  const finishedPlan = f.guide === 6 || (done && current.recipe && f.weight >= goal - 2);
  const fraction = practice ? 1 - Math.abs(f.flow - targets.flow.target) / targets.flow.target :
    step?.seconds ? 1 - f.remaining / (1000 * step.seconds) :
    f.target && f.step ? f.weight / f.target : goal ? level : 0;
  const active = f.step || 1;
  [...progress.children].forEach((part, i) => {
    const value = finishedPlan || i + 1 < active ? 1 : i + 1 === active ? fraction : 0;
    part.style.setProperty('--portion', Math.min(1, Math.max(0, value)));
  });
  const key = phase + ':' + f.step + ':' + f.guide;
  if (stage.dataset.step === key) return;
  stage.dataset.step = key;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) $('cue').animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:280});
  $('sequence').querySelectorAll('li').forEach((li, i) => {
    const active = !done && f.step === i + 1;
    li.classList.toggle('active', active);
    li.classList.toggle('past', finishedPlan || i + 1 < f.step);
    if (active) li.scrollIntoView({block:'nearest',behavior:reduce ? 'instant' : 'smooth'});
  });
}
