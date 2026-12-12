function brewerDrawing(r) {
  const robot = isEspresso(r) && brewerName(r).startsWith('Cafelat');
  const cup = '<path d="M47 98h44l-5 24H52ZM91 103h4q11 0 2 10h-8"/><path class="ink" d="M51 111h36l-2 9H53Z"/>';
  const lever = robot ?
    '<path d="M43 69H32Q23 70 21 82L16 126M94 69H105Q114 70 116 82L121 126M8 128H130M50 28L36 24 6 62M87 28L101 24 131 62"/><path class="body" d="M46 69V43Q46 35 58 26C48 5 88 5 79 26Q91 35 91 43V69Z"/><circle cx="35" cy="45" r="9"/><path d="M35 45l3-4M54 69V80H83V69M83 75H122"/>' :
    '<path d="M10 128H109M17 126Q17 15 50 15Q79 15 129 51L125 58Q80 28 54 28Q29 28 27 126M54 23L68 38"/><path class="body" d="M53 39H85V71H53Z"/><path d="M31 70H91V81H47L31 76M48 51h42M58 81V85H80V81"/><circle cx="51" cy="33" r="9"/><path d="M51 33l3-3"/>';
  const flat = /Orea|Wave/.test(brewerName(r));
  const cone = flat ? 'M25 25H113L96 71H42Z' : 'M20 25H118L82 71H56Z';
  const carafe = '<path d="M23 72H115M47 73V83L29 113Q23 127 39 127H99Q115 127 109 113L91 83V73M94 85H106Q129 85 119 103L109 111"/><path class="ink" d="M39 104Q56 99 70 104T99 104L106 116Q109 123 99 123H39Q29 123 32 116Z"/>';
  const filter = `<path class="body" d="${cone}"/><path d="M36 29L58 65M58 29L66 66M80 29L73 66M101 29L81 65M46 18H93"/><path class="drop" d="M69 77v18"/>`;
  return `<svg class="brewer" viewBox="0 0 138 140" aria-hidden="true">${isEspresso(r) ?
    lever + cup + '<path class="drop" d="M69 87v7"/>' : filter + carafe}</svg>`;
}

function recipeArt(r,detail=false) {
  const espresso = isEspresso(r);
  const hue = espresso ? 'amber' : r.prep?.brewer?.includes('Switch') ? 'rose' :
    collection.get(r)?.ice_g ? 'blue' : /Orea|Wave/.test(brewerName(r)) ? 'iris' : 'mint';
  const plan = espresso ? espressoPace({},r.target_g,r.pace_s) : recipePlan(r);
  const end = espresso ? r.target_g : water(r);
  const timed = plan && plan.weight.at(-1)[1] === end;
  const points = timed ? plan.weight.map(([time,weight]) =>
    [6+268*time/plan.durationMs,96-86*weight/end]) : null;
  const path = points?.map(pair=>pair.map(value=>Number(value.toFixed(2))).join(',')).join(' ');
  const dots = path ? path.split(' ').map(pair=>{
    const [x,y] = pair.split(',');
    return `<circle cx="${x}" cy="${y}" r="3"/>`;
  }).join('') : '';
  const graph = path ? `<svg class="curve" viewBox="0 0 280 105" preserveAspectRatio="none" aria-hidden="true">
    <path class="grid" d="M6 10H274M6 39H274M6 67H274M6 96H274M6 10V96M73 10V96M140 10V96M207 10V96M274 10V96"/>
    <polygon points="6,96 ${path} 274,96"/>
    <polyline class="${espresso ? 'estimated' : 'timed'}" points="${path}"/>${dots}</svg>` : '';
  const time = espresso ? r.pace_s ? 'Est. ' + r.pace_s + ' s' : 'Manual' : recipeTime(r);
  return `<span class="art ${hue}${detail ? ' detail' : ''}">
    <span class="plot${path ? '' : ' untimed'}">${brewerDrawing(r)}
      <span class="trace">${graph}<span class="axis"><b>${time}</b><b>${end} g</b></span></span>
    </span></span>`;
}
