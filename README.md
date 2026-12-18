# HDS Simulator

A photo-backed browser simulator for the Half Decent Scale. The OLED uses the
firmware's U8g2 fonts, icons and drawing functions through WebAssembly. A local
WebSocket API lets automation operate the same controls and read the state.

## Browser Versions

- [Current simulator](https://decentespresso.github.io/hds-simulator/) follows `main`.
- [Menu demo](https://decentespresso.github.io/hds-simulator/demo/) follows `odev/menu-demo`.

Current retains the 3.1.17 menu. The demo models the 3.1.18-based
[SofronioDRS build](https://github.com/decentespresso/openscale/commit/2b72104)
with SofronioDRS and Grind by weight in the main menu and screen picker.
The integrations are mutually exclusive. Plug selection and grinder settings
are local simulations only. Enabling DRS lets the dashboard simulators start
with the saved doses, espresso target and brew preset.
The demo shows compact `BH` and `CL` readings in
`Info` > `Bat. Info` and offers `Icons`, `Side lines`, and `XOR corner icons`
as alternate button feedback in Session.
Reloading or resetting defaults restores `Firmware` feedback. Each page saves
its own settings.
The local WebSocket API is available only in the standalone packages or local server,
not on GitHub Pages. There is no Bluetooth connection in either version.

The demo also includes the [SofronioDRS WiFi dashboard](https://decentespresso.github.io/hds-simulator/demo/?drs=wifi)
and [BLE dashboard](https://decentespresso.github.io/hds-simulator/demo/?drs=ble).
Both start with simulated scale readings. Loading a recipe shows the dosing
screen; starting a brew drives the HDS OLED, graph and history from the same
session. Circle tares when idle. Square starts or stops a simulated brew and
closes a finished result. Only the OLED toggles zoom. These views share browser-local
history, never pair with a scale and do not implement a radio emulator.
The menu simulator remains available at the original demo URL.

Pushes to either branch redeploy both pages through `.github/workflows/pages.yml`.
The site contains only the browser app, renderer and legal notices, not the local
server, dependencies or connection credentials. The renderer stays prebuilt:
JavaScript/CSS menu changes need no compiler; changes to native drawing code need
the renderer rebuild described below and updated `dist/` files on that branch.

## Standalone Downloads

The packages include the renderer, photo, runtime and server dependencies.
No Python, npm, compiler or library installation is needed to run them.

| Computer | Download |
| --- | --- |
| Windows x64 | [HDS-Simulator-Windows-x64.zip](https://github.com/decentespresso/hds-simulator/releases/download/v0.1.0/HDS-Simulator-Windows-x64.zip) |
| Mac with Apple silicon | [HDS-Simulator-macOS-Apple-Silicon.tar.gz](https://github.com/decentespresso/hds-simulator/releases/download/v0.1.0/HDS-Simulator-macOS-Apple-Silicon.tar.gz) |
| Mac with Intel processor | [HDS-Simulator-macOS-Intel.tar.gz](https://github.com/decentespresso/hds-simulator/releases/download/v0.1.0/HDS-Simulator-macOS-Intel.tar.gz) |

Extract the entire archive. Double-click `START.cmd` on Windows or
`START.command` on macOS. Keep the launcher window open; Ctrl+C stops the
server. It binds only to this computer, tries port 18916, and opens the browser.

**Mac limitation:** the launcher is unsigned and not notarized. A native Mac
launch has not been tested. Only approve a package you trust using Apple's
[Privacy & Security instructions](https://support.apple.com/en-us/102445).
Do not disable Gatekeeper or remove quarantine flags from untrusted downloads.

[Release notes](https://github.com/decentespresso/hds-simulator/releases/tag/v0.1.0)
and [SHA-256 checksums](SHA256SUMS.txt) describe the exact reviewed archives.

## Simulation

- Boot, weighing, standard menus, information pages and Circle/Square gestures.
- One controllable clock for timers, pouring, blinking and scrolling App Text.
- Independent applied weight and tare offset; the initial pour rate is 3 g/s.
- Full-scale, enlarged-display and clean recording views.
- Local connection/battery fixtures and authenticated WebSocket control.

Number arrows advance one step per activation without hold-to-repeat
acceleration. USB presence alone does not show a charging bolt: inactive
charging shows the firmware's battery-level icon instead.

This is a browser simulation, not an ESP32 or electrical-hardware emulator.
It cannot operate physical scales, access Bluetooth, flash firmware, record
video, or export SVG/GIF. Hardware-only menu actions remain unavailable.

## API

See the [API reference](examples/hds-simulator/API.md) for authentication,
control IDs, settings/state readback, subscriptions and deterministic holds.
The open browser page owns the simulation; the server only relays commands.

The launcher prints the private connection-file location. Treat its token as
a local control credential, and do not publish or commit it.

## Run From Source

Use Node.js 22 or newer:

```sh
npm ci --prefix examples/hds-simulator
node examples/hds-simulator/server.mjs
```

Open `http://localhost:18916/`. Prebuilt renderer files are committed under
`examples/hds-simulator/dist/`, so this does not need a compiler.

## Renderer Rebuild

The renderer builds on standard V8.1 HDS firmware 3.1.16 and incorporates menu
feedback and App Text scrolling from
[`v3.1.17`](https://github.com/decentespresso/openscale/releases/tag/v3.1.17).
The simulator already includes the charging-icon fix from that release. Renderer
metadata records the reference source hashes and simulator-only changes. This
repository is not a hardware-firmware release and does not simulate the ADC.

The demo includes the drawing functions from OpenScale's SofronioDRS
`main` patch. Refresh the checked-in snapshots with the plugin directory
and its staged main filesystem. The web importer copies only browser code,
recipe media and notices; it excludes both real transports. The bridge
and dashboard controller are simulator-only and are not installed on HDS.

```sh
node tools/import-drs-web.mjs /path/to/plugins/hds-drs /path/to/custom-data
node tools/import-drs-oled.mjs /path/to/plugins/hds-drs
```

Only changing the native OLED renderer requires Python and an activated
Emscripten 3.1.74 SDK. U8g2 2.36.18 and ArduinoJson 7.4.3 source is vendored:

```sh
python tools/build_hds_simulator.py --emsdk /path/to/emsdk --u8g2-dir vendor/U8g2/src/clib --arduino-json-dir vendor/ArduinoJson/src
```

No ESP-IDF or PlatformIO build is needed. `include/`, `src/` and
`platformio.ini` preserve firmware reference source for extraction and tests;
this standalone repository does not provide a supported hardware-firmware build.
Future rebuilds record this repository's current Git commit as their source
commit. The stock rendering sources remain pinned; the demo supplies its own
firmware identity, menu rows and plugin settings at runtime.

## Verification

```sh
node --test examples/hds-simulator/tests/state.test.mjs examples/hds-simulator/tests/button-input.test.mjs examples/hds-simulator/tests/api-bridge.test.mjs examples/hds-simulator/tests/server-security.mjs
node examples/hds-simulator/tests/api.mjs
node examples/hds-simulator/tests/numeric-controls.mjs
node examples/hds-simulator/tests/pages.mjs
```

Browser checks require Playwright Chromium, and numeric-control checks also
require Playwright Firefox. Existing installations can be selected through
`PLAYWRIGHT_MODULE_PATH`, `PLAYWRIGHT_CHROMIUM_PATH` and `PLAYWRIGHT_FIREFOX_PATH`.
The [developer README](examples/hds-simulator/README.md) lists additional
native/WASM pixel and photo-framing checks.

The reviewed build passed 289 Chromium/Firefox numeric checks, 125 API checks,
860 native/WASM frames, 160 charging-icon comparisons, 22 unchanged menu/sample
comparisons, and 28 photo-framing views. The Windows portable package was
executed; Mac archive hashes, shell syntax and executable permissions were
verified without executing a Mac runtime.

## Licenses And Credits

HDS-derived code is provided under [GPLv3](LICENSE). The firmware and scale
photograph originate from Decent Espresso; libraries, fonts and the photo
retain their own terms. The photo is not relicensed by the code's GPL grant.

See [third-party notices](THIRD_PARTY_NOTICES.md) and the complete notices in
`licenses/`, including the unresolved upstream Logisoso license discrepancy.
The exact downloadable archives retain their original packaging notes.
