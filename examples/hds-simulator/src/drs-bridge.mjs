let demoConfig, cueKey, cueAt, extraction = false;
let tareUntil = 0;
function drsScaleGuideMode() { return demoConfig?.mode ?? 'free'; }
function wifiRecipe() { return demoConfig?.recipe; }
function connections() {
  modal('Simulator', '<p>SofronioDRS · ' + (onScale ? 'WiFi' : 'BLE') + '</p>' +
    (live ? '' : action('restart','rotate-ccw','Reset simulator',true)));
  if (!live) click('restart', () => {
    transport.close();
    demoConfig = null;
    extraction = false;
    startSimulator();
    $('dialog').close();
  });
}

function updateOled(f) {
  if (!live && f.phase === 3) extraction = false;
  const recipe = demoConfig?.recipe;
  const setup = recipe && !live && !selected && !extraction;
  const guide = setup ? 1 : extraction ? f.guide : 0;
  const step = guide === 4 || guide === 5 ? f.step : 0;
  const reached = guide === 4 && f.target && f.weight >= f.target;
  const cue = reached ? '' : recipe?.steps[step-1]?.cue || '';
  const key = [f.id,step,cue].join(':');
  if (key !== cueKey) {
    cueAt = f.now;
    cueKey = key;
  }
  const drs = {
    ...f, extraction, guide, step, cue, cueAt, reached:!!reached,
    tareUntil:f.now + Math.max(0, Math.round(tareUntil - performance.now())),
    mode: !extraction && !recipe ? Number(mode === 'Espresso') : f.mode,
    dose:f.dose_g, count:recipe?.steps.length, doseDg:recipe?.dose_dg,
    targetDg:guide >= 4 && guide <= 6 ? Math.round(f.target*10) : 0,
    previousTargetDg:recipe?.steps.slice(0,step).filter(s => s.target_dg).at(-2)?.target_dg ?? 0,
    start:f.phase === 1 ? 3 : 0, ghost:demoConfig?.ghost
  };
  if (!extraction) Object.assign(drs, {result:null,weight:0,seconds:0,flow:0,mode:recipe ? 0 : drs.mode,
    dose:drs.mode ? f.espresso : f.pour});
  window.frameElement?.dispatchEvent(new CustomEvent('drs-frame',{detail:drs}));
}

function demoReceive(f) {
  if (onScale) {
    const target = f.mode && f.target || null;
    f.interval = 100;
    f.metadata = {...f,target_g:target,target_min_g:target ? Math.max(0,target-2) : null};
  }
  receive(f);
  updateOled(f);
}

function startSimulator() {
  simulation = true;
  const client = simulator(demoReceive,linkState,() => mode === 'Practice' ? targets.flow.target : 4,
    sample => recorder.weight(sample,sample.now), () => selected);
  transport = {
    close:client.close,
    requestStatus() {},
    async send(op,data) {
      if (op === 10) {
        demoConfig = data;
        extraction = false;
      }
      if (op === 3) {
        extraction = true;
        if (data[0]) demoConfig = null;
      }
      if (onScale && op === 6) data = [data[0],data[1] & 255,data[1] >> 8];
      if (op === 5) tareUntil = performance.now() + 500;
      if (op === 3) tareUntil = 0;
      await client.send(op,data);
      if (op === 5) notify('Tared');
    }
  };
  client.connect();
  const settings = window.frameElement?.drsSettings;
  if (settings) {
    for (const [mode, dose] of [settings.pourDose,settings.espressoDose].entries()) {
      client.send(6,[mode,dose & 255,dose >> 8]);
    }
    client.send(7,[Number(settings.targetEnabled),settings.ratio]);
    if (settings.brew) transport.send(10,{version:2,mode:'recipe',recipe:drsRecipeForScale(presets[settings.brew-1])});
  }
}

async function physicalButton(event) {
  if (!connected || busy || document.querySelector('dialog[open]')) return;
  if (event.detail === 'circle') {
    if (live && $('done').hidden) return;
    if (live) $('done').click();
    await transport.send(5);
    return;
  }
  if (event.detail !== 'square') return;
  if (live) return ($('done').hidden ? $('stop') : $('done')).click();
  if (!$('start')) {
    if (demoConfig?.recipe) {
      mode = 'Recipes';
      nav();
      prepare(pourRecipes.find(r => r.name === demoConfig.recipe.name) ?? demoConfig.recipe);
    } else navigate('Pour-over');
  }
  if ($('start')?.disabled) return notify('Review the profile before starting.');
  $('start')?.click();
}

document.addEventListener('DOMContentLoaded', () => {
  window.frameElement?.addEventListener('drs-button',safe(physicalButton));
  startSimulator();
},{once:true});
