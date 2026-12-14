export const demoFirmware = Object.freeze({
  firmwareVersion: "FW: 3.1.18", buildDate: "Dec 14 2026", revision: "2b72104",
});

export const integrationDefaults = Object.freeze({
  integration: "none", drsBle: false, brew: 0, pourDose: 160, espressoDose: 180, targetEnabled: false, ratio: 20,
  plug: false, grinderTarget: 150, safety: 20, zeroRange: 10,
});

const recipes = ["Free", "Hoffmann", "Kasuya 4:6", "Howell V60"];
const bounds = {
  brew: [0, recipes.length - 1], pourDose: [10, 1000], espressoDose: [10, 1000], ratio: [10, 40],
  grinderTarget: [100, 2000], safety: [0, 100], zeroRange: [1, 200],
};

function clamp(key, value, settings) {
  const [min, max] = bounds[key];
  return Math.max(min, Math.min(max, value, key === "safety" ? settings.grinderTarget - 50 : max));
}

export function validIntegrationSetting(key, value, settings) {
  if (key === "integration") return ["none", "drs", "grinder"].includes(value);
  return Object.hasOwn(bounds, key) && Number.isInteger(value) && clamp(key, value, settings) === value;
}

const decimal = value => (value / 10).toFixed(1);
const mark = value => value ? "x" : "o";
const fields = ["grinderTarget", "safety", "zeroRange"];
const names = ["Target", "Safety", "Zero Range"];

export function integrationRows({settings:s, menu}) {
  if (menu.id === "drs") return [
    "Back", "DRS " + mark(s.integration === "drs"), "API: " + (s.drsBle ? "BLE" : "WiFi"),
    "Brew: " + recipes[s.brew], ...["+", "-"].map(sign => "Pour " + decimal(s.pourDose) + " " + sign),
    ...["+", "-"].map(sign => "Esp " + decimal(s.espressoDose) + " " + sign),
    "Target: " + (s.targetEnabled ? "On" : "Off"),
    ...["+", "-"].map(sign => "Ratio 1:" + decimal(s.ratio) + " " + sign),
  ];
  if (menu.id !== "grinder") return null;
  if (menu.edit === "plug") return ["Back", "Demo plug " + mark(s.plug)];
  if (menu.edit) return ["Back", "-0.1", "+0.1", decimal(menu.draft) + "g Save"];
  return ["Back", "Enabled " + mark(s.integration === "grinder"), "Select Plug",
    ...fields.map((key,i) => names[i] + ": " + decimal(s[key]) + "g")];
}

export function editGrinder(state, held) {
  const {menu, settings} = state;
  const {selected, edit, draft, parent} = menu;
  const close = { ...state, menu: { id:"grinder", selected:parent }, status:"" };
  if (!selected || (held && (edit === "plug" || selected === 3))) return close;
  if (edit === "plug") return { ...close, settings: { ...settings, plug:!settings.plug } };
  if (selected === 3) {
    const saved = { ...settings, [edit]:draft };
    return { ...close, settings: { ...saved, safety:clamp("safety", saved.safety, saved) } };
  }
  const delta = (selected === 1 ? -1 : 1) * (held ? 10 : 1);
  return { ...state, menu: { ...menu, draft:clamp(edit, draft + delta, settings) } };
}

export function activateIntegration(state, feedback) {
  const { menu, settings } = state;
  const { id, selected } = menu;
  const set = change => ({ ...state, settings: { ...settings, ...change }, status:"" });
  if (selected === 1) {
    const integration = settings.integration === id ? "none" : id;
    return feedback({ ...set({integration}), restartPending:true }, "Restart on exit");
  }
  if (id === "grinder") {
    const edit = selected === 2 ? "plug" : fields[selected - 3];
    return { ...state, menu: {id, selected:0, parent:selected, edit, draft:settings[edit]},
      status: edit === "plug" ? "Simulated plug" : names[selected - 3] + " (g)" };
  }
  if (selected === 2) return set({drsBle:!settings.drsBle});
  if (selected === 3) return settings.integration === "drs" ?
    set({brew:(settings.brew + 1) % recipes.length}) : feedback(state, "Enable DRS");
  if (selected === 8) return set({targetEnabled:!settings.targetEnabled});
  const key = selected < 6 ? "pourDose" : selected < 8 ? "espressoDose" : "ratio";
  const step = key === "ratio" ? 1 : 5;
  const increase = [4,6,9].includes(selected);
  return set({[key]:clamp(key, settings[key] + (increase ? step : -step), settings)});
}
