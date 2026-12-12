import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const plugin = process.argv[2];
if (!plugin) throw Error('Pass the OpenScale plugins/hds-drs directory');
const patch = (await readFile(join(plugin,'patches/main.patch'),'utf8')).replaceAll('\r\n','\n');
const code = patch.split('\ndiff --git ').filter(part => !part.startsWith('a/tools/'))
  .flatMap(part => part.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++')))
  .map(line => line.slice(1)).join('\n');

function extract(from, to, endMarker = '') {
  const start = code.indexOf('\n'+from);
  const end = code.indexOf('\n'+to, start+1);
  if (start < 0 || end < 0) throw Error('Missing DRS source: '+from);
  const last = endMarker ? code.indexOf('\n'+endMarker,end+1) : end;
  if (last < 0) throw Error('Missing DRS end: '+endMarker);
  return code.slice(start+1,last+(endMarker || to).length+1);
}

function declaration(prefix) {
  const matches = code.split('\n').filter(line => line.startsWith(prefix));
  if (matches.length !== 1) throw Error('Missing or ambiguous DRS source: '+prefix);
  return matches[0];
}

async function emit(file, parts) {
  await writeFile(new URL('../examples/hds-simulator/renderer/'+file,import.meta.url),parts.join('\n\n')+'\n');
}

await emit('drs_types.inc',[
  extract('constexpr uint8_t drsGuideNameSize','struct DrsGuideGhost {','};'),
  extract('inline bool drsGuideGhostRangeValid','}'),
  extract('inline bool drsGuideGhostWeight','}'),
  declaration('constexpr unsigned long HDS_DRS_FLOW_GAP_MS'),
  declaration('constexpr float HDS_DRS_TARGET_WARNING_G'),
  declaration('enum class DrsTargetState '),
  declaration('enum class DrsContainerNotice '),
  extract('enum class DrsBrewStartPhase','};'),
  extract('struct DrsBrewResult {','};'),
  extract('struct DrsShotTiming {','};')
]);

await emit('drs_oled.inc',[
  extract('inline bool hdsDrsContainerApplies','}'),
  extract('inline float hdsDrsPureWeight','}'),
  extract('inline float hdsDrsBrewRatio','}'),
  extract('inline DrsTargetState hdsDrsTargetState','}'),
  extract('struct DrsRecipeOledFrame {','static inline void drawDrsRecipeOled(','}'),
  extract('static bool formatDrsGuideLines','}'),
  extract('static bool drsOledShowsBrewResult','}'),
  extract('void drawDrsTimerText(char *text, size_t size) {','static void drawDrsOledPage(','}')
]);
