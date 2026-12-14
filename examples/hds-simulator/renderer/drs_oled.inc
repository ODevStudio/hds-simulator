inline float hdsDrsBrewRatio() {
  return b_extraction && f_weight_dose > 0.0f && drsExtractionWeight > 0.0f
             ? drsExtractionWeight / f_weight_dose : 0.0f;
}

inline DrsTargetState hdsDrsTargetState() {
  const float target = drsBrewCapture.targetWeight;
  if (!drsBrewMode || !stopWatch.isRunning() || target <= 0.0f) return DrsTargetState::None;
  if (drsExtractionWeight >= target) return DrsTargetState::Reached;
  if (drsExtractionWeight >= target - HDS_DRS_TARGET_WARNING_G) return DrsTargetState::Near;
  return DrsTargetState::None;
}

struct DrsRecipeOledFrame {
  char cue[drsGuideCueSize];
  char weight[16];
  char timer[8];
  char detail[20];
  char compactDetail[20];
  char secondary[20];
  char step[8];
  uint16_t progressDg;
  uint16_t progressGoalDg;
  bool active;
};

constexpr int drsRecipeOledMargin = 4;
constexpr int drsStatusLeft = 96;
void drawTare();

static inline int drsOledContentWidth() {
  return LCDWidth - 2 * drsRecipeOledMargin;
}

static inline int drsRecipeCueViewport() {
  return drsStatusLeft - 2 * drsRecipeOledMargin;
}

static inline void formatDrsRecipeTimer(char (&timer)[8], unsigned long elapsed) {
  if (elapsed > 5999) elapsed = 5999;
  snprintf(timer, sizeof(timer), "%02lu:%02lu", elapsed / 60, elapsed % 60);
}

static inline DrsRecipeOledFrame makeDrsRecipeOledFrame(unsigned long now, const char *cue) {
  DrsRecipeOledFrame frame{};
  const auto guide = hdsDrsGuideStatus(now);
  if (guide.phase == DrsGuideDisplayPhase::None) return frame;
  frame.active = true;
  const bool finished = guide.phase == DrsGuideDisplayPhase::Finished;
  const float weight = finished ? drsBrewResult.weight : b_extraction ? drsExtractionWeight : f_displayedValue;
  const unsigned total = guide.count + 2;
  unsigned step = guide.step ? guide.step + 1 : 1;
  unsigned goal = guide.targetDg;
  const unsigned remaining = (guide.remainingMs + 999) / 1000;
  const float precision = i_decimal_precision == 2 ? 100.0f : 10.0f;
  const float shownWeight = roundf(weight * precision) / precision;
  bool showProgress = false;
  const char *label = cue;

  switch (guide.phase) {
    case DrsGuideDisplayPhase::Setup:
    case DrsGuideDisplayPhase::Ready:
      goal = guide.doseDg;
      showProgress = true;
      label = shownWeight > goal / 10.0f ? "CHECK DOSE" :
              shownWeight == goal / 10.0f ? "DOSE READY" : "ADD COFFEE";
      snprintf(frame.secondary, sizeof(frame.secondary), "[] Start");
      break;
    case DrsGuideDisplayPhase::Taring:
    case DrsGuideDisplayPhase::TareFailed:
      label = guide.phase == DrsGuideDisplayPhase::Taring ? "Taring..." : "Tare failed";
      snprintf(frame.secondary, sizeof(frame.secondary), "%s",
               guide.phase == DrsGuideDisplayPhase::Taring ? "[] Cancel" : "[] Retry");
      break;
    case DrsGuideDisplayPhase::AwaitingWater:
      showProgress = true;
      if (!label) label = "POUR TO START";
      snprintf(frame.secondary, sizeof(frame.secondary), "[] Cancel");
      break;
    case DrsGuideDisplayPhase::Pour: {
      showProgress = !guide.reached;
      if (guide.reached || !label) {
        label = frame.cue;
        const char *action = guide.reached ? "HOLD" : "POUR";
        if (remaining) snprintf(frame.cue, sizeof(frame.cue), "%s %us", action, remaining);
        else snprintf(frame.cue, sizeof(frame.cue), "%s", action);
      }
      const char *pace = guide.paceState == DrsGuidePaceState::Below ? " LOW" :
                         guide.paceState == DrsGuidePaceState::InRange ? " OK" :
                         guide.paceState == DrsGuidePaceState::Above ? " HIGH" : "";
      char flow[10];
      formatFloatSafe(flow, sizeof(flow), f_flow_rate, 1);
      snprintf(frame.secondary, sizeof(frame.secondary), "%sg/s%s", flow, pace);
      break;
    }
    case DrsGuideDisplayPhase::Wait:
      showProgress = true;
      if (label) snprintf(frame.secondary, sizeof(frame.secondary), "WAIT %us", remaining);
      else {
        snprintf(frame.cue, sizeof(frame.cue), "WAIT %us", remaining);
        label = frame.cue;
      }
      break;
    case DrsGuideDisplayPhase::Drawdown:
      step = total;
      label = "LET DRAIN";
      break;
    case DrsGuideDisplayPhase::Finished:
      step = 0;
      label = "BREW COMPLETE";
      snprintf(frame.detail, sizeof(frame.detail), "Ratio 1:%.*f", i_decimal_precision, drsBrewResult.ratio);
      break;
    case DrsGuideDisplayPhase::None:
      break;
  }

  if (label && label != frame.cue) snprintf(frame.cue, sizeof(frame.cue), "%s", label);
  char grams[12];
  formatFloatSafe(grams, sizeof(grams), shownWeight, i_decimal_precision);
  snprintf(frame.weight, sizeof(frame.weight), "%sg", grams);
  if (step) snprintf(frame.step, sizeof(frame.step), "%u/%u", step, total);
  if (goal) {
    if (guide.phase == DrsGuideDisplayPhase::Pour && cue && !guide.reached && remaining) {
      if (goal % 10) snprintf(frame.detail, sizeof(frame.detail), "%u.%ug %us", goal / 10, goal % 10, remaining);
      else snprintf(frame.detail, sizeof(frame.detail), "%ug %us", goal / 10, remaining);
    } else {
      snprintf(frame.detail, sizeof(frame.detail), "Goal %u.%ug", goal / 10, goal % 10);
      snprintf(frame.compactDetail, sizeof(frame.compactDetail), "%u.%ug", goal / 10, goal % 10);
    }
  }
  const auto startDg = guide.previousTargetDg;
  if (showProgress && goal > startDg && std::isfinite(shownWeight) && shownWeight < goal / 10.0f) {
    const auto weightDg = lroundf(fmaxf(0.0f, shownWeight) * 10);
    frame.progressDg = weightDg > startDg ? weightDg - startDg : 0;
    frame.progressGoalDg = goal - startDg;
  }
  if (finished || guide.phase == DrsGuideDisplayPhase::Pour || guide.phase == DrsGuideDisplayPhase::Wait ||
      guide.phase == DrsGuideDisplayPhase::Drawdown) {
    formatDrsRecipeTimer(frame.timer, finished ? drsBrewResult.seconds : stopWatch.elapsed());
  }
  return frame;
}

static inline void drawDrsReading(const char *weight, const char *timer) {
  const int width = drsOledContentWidth();
  u8g2.setFont(FONT_EXTRACTION);
  if (u8g2.getStrWidth(weight) + u8g2.getStrWidth(timer) + 4 > width) u8g2.setFont(FONT_S);
  if (u8g2.getStrWidth(weight) + u8g2.getStrWidth(timer) + 4 > width) u8g2.setFont(u8g2_font_6x10_tr);
  u8g2.drawStr(drsRecipeOledMargin, 32, weight);
  if (*timer) u8g2.drawStr(LCDWidth - drsRecipeOledMargin - u8g2.getStrWidth(timer), 32, timer);
}

static inline void drawDrsDetails(int baseline, const char *detail, const char *secondary, const char *compact) {
  const int left = drsRecipeOledMargin;
  u8g2.setFont(u8g2_font_6x10_tr);
  const int secondaryX = LCDWidth - left - u8g2.getStrWidth(secondary);
  if (*compact && left + u8g2.getStrWidth(detail) + 4 > secondaryX) detail = compact;
  if (*detail) u8g2.drawStr(left, baseline, detail);
  if (*secondary && left + u8g2.getStrWidth(detail) + 4 <= secondaryX) u8g2.drawStr(secondaryX, baseline, secondary);
}

static inline void drawDrsRecipeOled(const DrsRecipeOledFrame &frame) {
  const int left = drsRecipeOledMargin;
  const int right = LCDWidth - left;

  drawDrsReading(frame.weight, frame.timer);
  drawDrsDetails(45, frame.detail, frame.secondary, frame.compactDetail);

  if (frame.progressGoalDg) {
    const int trackWidth = drsOledContentWidth() - u8g2.getStrWidth("18/18") - 5;
    const int rounded = (uint32_t(frame.progressDg) * trackWidth + frame.progressGoalDg / 2) / frame.progressGoalDg;
    const int fill = rounded < trackWidth ? rounded : trackWidth - 1;
    u8g2.drawBox(left, 57, trackWidth, 1);
    if (fill) u8g2.drawBox(left, 55, fill, 5);
    u8g2.drawBox(left + trackWidth - 1, 55, 1, 5);
  }
  if (*frame.step) u8g2.drawStr(right - u8g2.getStrWidth(frame.step), 61, frame.step);
  drawTare();
}

static bool formatDrsGuideLines(char (&action)[20], char (&detail)[20], unsigned long now) {
  detail[0] = '\0';
  const auto startPhase = hdsDrsBrewStartStatus();
  const char *label = startPhase == DrsBrewStartPhase::Taring ? "Taring..." :
    startPhase == DrsBrewStartPhase::AwaitingDrop ? "Wait for drop" :
    startPhase == DrsBrewStartPhase::TareFailed ? "Tare failed" :
    startPhase == DrsBrewStartPhase::AwaitingWater && !hdsDrsSelectedRecipe() ? "Pour to start" : nullptr;
  if (label) {
    snprintf(action, sizeof(action), "%s", label);
    snprintf(detail, sizeof(detail), "%s", startPhase == DrsBrewStartPhase::TareFailed ? "[] Retry" : "[] Cancel");
    return true;
  }
  if (drsBrewMode || drsGuideBrewChoice != drsGuideGhostChoice || !drsGuideGhost.count) return false;
  const uint32_t start = drsShotTiming.originMs + drsShotTiming.timerStartMs;
  int32_t reference;
  if (stopWatch.isRunning() && drsShotTiming.sampleValid && now - drsShotTiming.sampleMs <= HDS_DRS_FLOW_GAP_MS &&
      drsGuideGhostWeight(drsGuideGhost, drsShotTiming.sampleMs - start, reference)) {
    snprintf(action, sizeof(action), "GHOST %+.1fg", drsExtractionWeight - reference / 10.0f);
  } else {
    snprintf(action, sizeof(action), "GHOST --");
  }
  snprintf(detail, sizeof(detail), "%s", drsGuideGhost.name);
  return true;
}

static bool drsOledShowsBrewResult() {
  return drsBrewResult.valid && hdsDrsBrewStartStatus() == DrsBrewStartPhase::Idle;
}

void drawDrsTimerText(char *text, size_t size) {
  const unsigned long elapsed = stopWatch.elapsed();
  if (drsBrewMode) {
    const unsigned long seconds = elapsed < 999 ? elapsed : 999;
    snprintf(text, size, "%02lus", seconds);
    return;
  }
  unsigned long minutes = elapsed / 60;
  unsigned long seconds = elapsed % 60;
  if (minutes > 99) {
    minutes = 99;
    seconds = 59;
  }
  snprintf(text, size, "%02lu:%02lu", minutes, seconds);
}

void drawDrsBattery(unsigned long now, int top) {
  if (digitalRead(BATTERY_CHARGING) == LOW) {
    u8g2.drawXBM(121, top, 7, 12, image_battery_charging);
    return;
  }
  if (powerCadence.batterySampleSequence == 0) return;
  switch (EnergyRuntimePolicy::batteryDisplayBucket(batteryPercent())) {
    case 0:
      if ((now / 500) & 1) u8g2.drawXBM(121, top, 7, 12, image_battery_0);
      break;
    case 1: u8g2.drawXBM(121, top, 7, 12, image_battery_1); break;
    case 2: u8g2.drawXBM(121, top, 7, 12, image_battery_2); break;
    case 3: u8g2.drawXBM(121, top, 7, 12, image_battery_3); break;
    default: u8g2.drawXBM(121, top, 7, 12, image_battery_4); break;
  }
}

void drawDrsBle(unsigned long now, int top) {
  if (!b_ble_enabled) return;
  if (bleHasLiveClient() || ((now / 1000) & 1)) {
    u8g2.drawXBM(109, top, 5, 13, image_ble_enabled);
  }
}

void drawDrsWifi(unsigned long now, int baseline) {
#if HDS_FEATURE_WIFI
  if (!b_wifiEnabled) return;
  const bool connecting = WiFi.getMode() == WIFI_STA && WiFi.status() != WL_CONNECTED;
  if (connecting && !((now / 500) & 1)) return;
  u8g2.setFont(u8g2_font_open_iconic_www_1x_t);
  const int glyph = WiFi.getMode() == WIFI_STA ? 0x004F : 0x0051;
  u8g2.drawGlyph(drsStatusLeft, baseline, glyph);
#endif
}

static void drawDrsStatusIcons(unsigned long now, int centerY) {
  drawDrsBattery(now, centerY - 12 / 2);
  drawDrsBle(now, centerY - 13 / 2);
  drawDrsWifi(now, centerY + 8 / 2);
}

static void drawDrsHeader(unsigned long now, const char *label, int cueX = 0) {
  u8g2.setFont(u8g2_font_6x10_tr);
  u8g2.setClipWindow(drsRecipeOledMargin, 0, drsRecipeOledMargin + drsRecipeCueViewport(), 16);
  u8g2.drawStr(drsRecipeOledMargin + (cueX < 0 ? cueX : 0), 11, label);
  u8g2.setMaxClipWindow();
  drawDrsStatusIcons(now, 7);
}

static void drawDrsTarget() {
  const auto target = hdsDrsTargetState();
  u8g2.setFont(u8g2_font_6x10_tr);
  if (target == DrsTargetState::None) {
    if (drsBrewMode && stopWatch.isRunning() && drsBrewCapture.targetWeight > 0) {
      char goal[12];
      snprintf(goal, sizeof(goal), "%.1fg", drsBrewCapture.targetWeight);
      if (u8g2.getStrWidth(goal) <= 36) u8g2.drawStr(92 - u8g2.getStrWidth(goal), 11, goal);
    }
    return;
  }
  const bool reached = target == DrsTargetState::Reached;
  if (reached) {
    u8g2.drawBox(64, 1, 28, 12);
    u8g2.setDrawColor(0);
  } else u8g2.drawFrame(64, 1, 28, 12);
  u8g2.drawStr(66, 11, reached ? "GOAL" : "NEAR");
  u8g2.setDrawColor(1);
}

static void drawDrsDose(float dose, const char *right) {
  char text[20];
  snprintf(text, sizeof(text), "Dose %.1fg", dose);
  drawDrsDetails(59, text, right, text + 5);
}

void drawDrsPurePage(unsigned long now) {
  char action[20], detail[20], weight[20];
  const bool arming = hdsDrsBrewStartStatus() != DrsBrewStartPhase::Idle && formatDrsGuideLines(action, detail, now);
  drawDrsHeader(now, arming ? action : drsBrewMode ? "ESPRESSO" : "POUR OVER");
  snprintf(weight, sizeof(weight), "%.*fg", i_decimal_precision, b_extraction ? drsExtractionWeight : f_displayedValue);
  u8g2.setFont(FONT_L);
  if (u8g2.getStrWidth(weight) > drsOledContentWidth()) u8g2.setFont(FONT_EXTRACTION);
  u8g2.drawStr((LCDWidth - u8g2.getStrWidth(weight)) / 2, 41, weight);
  drawDrsDose(b_extraction ? f_weight_dose : hdsDrsDefaultDose(), arming ? detail : "[] Start");
  drawTare();
}

static void drawDrsExtractionPage(unsigned long now) {
  if (hdsDrsBrewStartStatus() != DrsBrewStartPhase::Idle) {
    drawDrsPurePage(now);
    return;
  }
  char weight[20], timer[8], left[20], right[20];
  const bool ghost = formatDrsGuideLines(left, right, now);
  drawDrsHeader(now, drsBrewMode ? "ESPRESSO" : "POUR OVER");
  drawDrsTarget();
  snprintf(weight, sizeof(weight), "%.*fg", i_decimal_precision, drsExtractionWeight);
  drawDrsTimerText(timer, sizeof(timer));
  drawDrsReading(weight, timer);
  if (ghost) {
    drawDrsDetails(45, left, "", "");
    drawDrsDetails(59, right, "", "");
  } else {
    const bool drop = drsBrewMode && drsBrewCapture.hasDrink;
    const float ratio = hdsDrsBrewRatio();
    left[0] = '\0';
    if ((!drsBrewMode || drop) && ratio > 0) snprintf(left, sizeof(left), "1:%.*f", i_decimal_precision, ratio);
    snprintf(right, sizeof(right), "%.*fg/s", i_decimal_precision, f_flow_rate);
    if (strlen(left) + strlen(right) > 19) snprintf(right, sizeof(right), "%.1fg/s", f_flow_rate);
    drawDrsDetails(45, left, right, "");
    right[0] = '\0';
    if (drop) {
      const unsigned long seconds = (t_extraction_first_drop - drsEspressoCupTaredAt) / 1000;
      snprintf(right, sizeof(right), "Drop %02lus", seconds > 999 ? 999 : seconds);
    } else if (stopWatch.isRunning()) snprintf(right, sizeof(right), "[] Stop");
    drawDrsDose(f_weight_dose, right);
  }
  drawTare();
}

static void drawDrsBrewResult(unsigned long now) {
  const auto &result = drsBrewResult;
  const unsigned long seconds = result.seconds;
  char weight[20], timer[16], ratio[20], flow[20];
  drawDrsHeader(now, "BREW COMPLETE");
  snprintf(weight, sizeof(weight), "%.*fg", i_decimal_precision, result.weight);
  if (seconds < 60) snprintf(timer, sizeof(timer), "%lus", seconds);
  else snprintf(timer, sizeof(timer), "%lu:%02lu", seconds / 60, seconds % 60);
  drawDrsReading(weight, timer);
  snprintf(ratio, sizeof(ratio), "1:%.*f", i_decimal_precision, result.ratio);
  snprintf(flow, sizeof(flow), "Avg %.2fg/s", result.averageFlow);
  if (strlen(flow) + strlen(ratio) > 19) snprintf(flow, sizeof(flow), "Avg %.1fg/s", result.averageFlow);
  drawDrsDetails(45, ratio, flow, "");
  snprintf(flow, sizeof(flow), "Max %.2fg/s", result.peakFlow);
  drawDrsDose(f_weight_dose, flow);
}

static void drawDrsOledPage(unsigned long now, const DrsRecipeOledFrame &recipe, int cueX) {
  if (recipe.active) {
    drawDrsHeader(now, recipe.cue, cueX);
    drawDrsRecipeOled(recipe);
  } else if (b_extraction && drsOledShowsBrewResult()) {
    drawDrsBrewResult(now);
  } else if (b_extraction) {
    drawDrsExtractionPage(now);
  } else {
    drawDrsPurePage(now);
  }
}
