#pragma once

#include "drs_types.inc"

constexpr int BATTERY_CHARGING = 4;
constexpr int drsGuideGhostChoice = 1;
constexpr int i_decimal_precision = 1;
DrsGuideSnapshot guide{};
DrsBrewResult drsBrewResult{};
DrsShotTiming drsShotTiming{};
DrsGuideGhost drsGuideGhost{};
DrsBrewStartPhase startPhase;
bool drsBrewMode, b_extraction, drsContainerEnabled;
unsigned long t_extraction_first_drop;
constexpr unsigned long drsEspressoCupTaredAt = 0;
float drsExtractionWeight, f_flow_rate, f_weight_dose, drsContainerWeight;
int drsGuideBrewChoice;
struct { bool hasDrink; float targetWeight; } drsBrewCapture;

DrsGuideSnapshot hdsDrsGuideStatus(unsigned long) { return guide; }
bool hdsDrsSelectedRecipe() { return guide.phase != DrsGuideDisplayPhase::None; }
DrsBrewStartPhase hdsDrsBrewStartStatus() { return startPhase; }

#include "drs_oled.inc"

void drawSofronio() {
  const JsonVariantConst data = input["drs"];
  const auto result = data["result"];
  drsBrewMode = (data["mode"] | 0) == 1;
  b_extraction = data["extraction"] | false;
  drsContainerEnabled = data["subtract"] | false;
  drsContainerWeight = data["container"] | 0.0f;
  startPhase = static_cast<DrsBrewStartPhase>(std::clamp(data["start"] | 0, 0, 4));
  drsExtractionWeight = f_displayedValue;
  f_flow_rate = data["flow"] | 0.0f;
  f_weight_dose = data["dose"] | 0.0f;
  t_extraction_first_drop = readMillis(data["first_drop_ms"]);
  drsBrewCapture = {!data["first_drop_ms"].isNull(), data["target"] | 0.0f};
  drsBrewResult = {result["weight_g"] | 0.0f, result["ratio"] | 0.0f,
                   result["average_flow_g_s"] | 0.0f, result["peak_flow_g_s"] | 0.0f,
                   simTimerSeconds, !result.isNull()};
  drsShotTiming.originMs = readMillis(data["origin_ms"]);
  drsShotTiming.timerStartMs = readMillis(data["timer_start_ms"]);
  drsShotTiming.sampleMs = readMillis(data["sample_ms"]);
  drsShotTiming.sampleValid = !data["sample_ms"].isNull();
  const auto ghost = data["ghost"];
  drsGuideGhost.count = 0;
  drsGuideBrewChoice = ghost.isNull() ? 0 : drsGuideGhostChoice;
  if (drsGuideBrewChoice) {
    std::snprintf(drsGuideGhost.name, sizeof(drsGuideGhost.name), "%s", readText(ghost["name"]).c_str());
    drsGuideGhost.startSeconds = ghost["start_s"] | 0;
    for (auto value : ghost["weights_dg"].as<JsonArrayConst>()) {
      if (drsGuideGhost.count >= drsGuideMaxGhostPoints) break;
      drsGuideGhost.weightsDg[drsGuideGhost.count++] = value | 0;
    }
  }

  guide = {};
  guide.phase = static_cast<DrsGuideDisplayPhase>(std::clamp(data["guide"] | 0, 0, 9));
  guide.count = std::clamp(data["count"] | 0, 0, 16);
  guide.step = std::clamp(data["step"] | 0, 0, int(guide.count));
  guide.doseDg = data["doseDg"] | 0;
  guide.targetDg = data["targetDg"] | 0;
  guide.remainingMs = readMillis(data["remaining"]);
  guide.reached = data["reached"] | false;
  const float pace = data["pace"] | -1.0f;
  if (pace >= 0) {
    const auto difference = lroundf(f_displayedValue * 10) - lroundf(pace * 10);
    guide.paceState = difference < -20 ? DrsGuidePaceState::Below :
                      difference > 20 ? DrsGuidePaceState::Above : DrsGuidePaceState::InRange;
  }
  const auto cue = readText(data["cue"]);
  const auto recipe = makeDrsRecipeOledFrame(simNow, cue.empty() ? nullptr : cue.c_str());
  const AppPromptScrollState scroll = {true, guide.step, readMillis(data["cueAt"])};
  u8g2.setFont(u8g2_font_6x10_tr);
  const int x = appPromptTextX(scroll, u8g2.getStrWidth(recipe.cue), drsRecipeCueViewport(), simNow);
  u8g2.firstPage();
  do {
    drawDrsOledPage(simNow, DrsContainerNotice::None, recipe, x);
  } while (u8g2.nextPage());
}
