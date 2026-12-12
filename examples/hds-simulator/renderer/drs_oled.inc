inline bool hdsDrsContainerApplies(float gross) {
  return drsContainerEnabled && drsContainerWeight >= 1.0f &&
         gross >= drsContainerWeight - NegativeTolerance &&
         gross <= drsContainerWeight + PositiveTolerance;
}

inline float hdsDrsPureWeight(float gross) {
  if (!hdsDrsContainerApplies(gross)) return gross;
  const float net = gross - drsContainerWeight;
  return fabsf(net) < 0.05f ? 0.0f : net;
}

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
void drawTare();

static inline int drsRecipeCueViewport() {
  return LCDWidth - 2 * drsRecipeOledMargin;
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
  if (showProgress && goal && std::isfinite(shownWeight) && shownWeight < goal / 10.0f) {
    frame.progressDg = lroundf(fmaxf(0.0f, shownWeight) * 10);
    frame.progressGoalDg = goal;
  }
  if (finished || guide.phase == DrsGuideDisplayPhase::Pour || guide.phase == DrsGuideDisplayPhase::Wait ||
      guide.phase == DrsGuideDisplayPhase::Drawdown) {
    formatDrsRecipeTimer(frame.timer, finished ? drsBrewResult.seconds : stopWatch.elapsed());
  }
  return frame;
}

static inline void drawDrsRecipeOled(const DrsRecipeOledFrame &frame, int cueX) {
  const int width = drsRecipeCueViewport();
  const int left = drsRecipeOledMargin;
  const int right = LCDWidth - left;
  u8g2.setFont(u8g2_font_6x10_tr);
  const int cueWidth = u8g2.getStrWidth(frame.cue);
  u8g2.setClipWindow(left, 0, right, 16);
  u8g2.drawStr(left + (cueWidth <= width ? (width - cueWidth) / 2 : cueX), 11, frame.cue);
  u8g2.setMaxClipWindow();

  u8g2.setFont(FONT_EXTRACTION);
  if (u8g2.getStrWidth(frame.weight) + u8g2.getStrWidth(frame.timer) + 4 > width) u8g2.setFont(FONT_S);
  u8g2.drawStr(left, 32, frame.weight);
  if (*frame.timer) u8g2.drawStr(right - u8g2.getStrWidth(frame.timer), 32, frame.timer);

  u8g2.setFont(u8g2_font_6x10_tr);
  const int secondaryX = right - u8g2.getStrWidth(frame.secondary);
  const char *detail = frame.detail;
  if (*frame.compactDetail && left + u8g2.getStrWidth(detail) + 4 > secondaryX) detail = frame.compactDetail;
  if (*detail) u8g2.drawStr(left, 45, detail);
  if (*frame.secondary && left + u8g2.getStrWidth(detail) + 4 <= secondaryX) u8g2.drawStr(secondaryX, 45, frame.secondary);

  if (frame.progressGoalDg) {
    const int trackWidth = width - u8g2.getStrWidth("18/18") - 5;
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
    snprintf(detail, sizeof(detail), "%s", startPhase == DrsBrewStartPhase::TareFailed ? "Square: Retry" : "Square: Cancel");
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
    const unsigned long seconds = elapsed < 99 ? elapsed : 99;
    snprintf(text, size, "%02lu", seconds);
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
  u8g2.drawGlyph(96, baseline, glyph);
#endif
}

static void drawDrsStatusIcons(unsigned long now, int centerY) {
  drawDrsBattery(now, centerY - 12 / 2);
  drawDrsBle(now, centerY - 13 / 2);
  drawDrsWifi(now, centerY + 8 / 2);
}

static void drawDrsExtractionPage(unsigned long now) {
  char text[16];
  char timerText[8];
  char ratioText[18];
  char action[20], detail[20];
  const bool guided = formatDrsGuideLines(action, detail, now);
  u8g2.setFont(FONT_EXTRACTION);
  const int weightBaseline = u8g2.getMaxCharHeight() - 5;
  formatFloatSafe(text, sizeof(text), drsExtractionWeight, i_decimal_precision);
  drawDrsTimerText(timerText, sizeof(timerText));
  if (guided && u8g2.getUTF8Width(text) + u8g2.getUTF8Width(timerText) + 4 > LCDWidth) {
    u8g2.setFont(FONT_S);
  }
  u8g2.drawStr(0, weightBaseline, text);
  u8g2.drawStr(LCDWidth - u8g2.getUTF8Width(timerText), weightBaseline, timerText);
  if (guided) {
    u8g2.setFont(u8g2_font_6x10_tr);
    u8g2.drawStr(0, 40, action);
    u8g2.drawStr(0, 58, detail);
    drawDrsStatusIcons(now, 37);
    drawTare();
    return;
  }
  if (drsBrewMode && drsBrewCapture.hasDrink) {
    unsigned long firstDrop = (t_extraction_first_drop - drsEspressoCupTaredAt) / 1000;
    if (firstDrop > 99) firstDrop = 99;
    snprintf(text, sizeof(text), "%02lu", firstDrop);
    u8g2.drawStr(70, weightBaseline, text);
  }
  const int flowBaseline = weightBaseline + u8g2.getMaxCharHeight() + 3;
  const int flowCenter = flowBaseline - (u8g2.getAscent() + 1) / 2;
  formatFloatSafe(text, sizeof(text), f_flow_rate, i_decimal_precision);
  const auto target = hdsDrsTargetState();
  constexpr int badgeX = 66;
  if (target != DrsTargetState::None && u8g2.getStrWidth(text) + 4 > badgeX) {
    u8g2.setFont(u8g2_font_6x10_tr);
    if (u8g2.getStrWidth(text) + 4 > badgeX) snprintf(text, sizeof(text), "%.1e", f_flow_rate);
  }
  u8g2.drawStr(0, flowCenter + (u8g2.getAscent() + 1) / 2, text);
  if (target != DrsTargetState::None) {
    const bool reached = target == DrsTargetState::Reached;
    constexpr int badgeWidth = 28;
    constexpr int badgeHeight = 12;
    const int badgeTop = flowCenter - badgeHeight / 2;
    const char *label = reached ? "GOAL" : "NEAR";
    u8g2.setFont(u8g2_font_6x10_tr);
    if (reached) {
      u8g2.drawBox(badgeX, badgeTop, badgeWidth, badgeHeight);
      u8g2.setDrawColor(0);
    } else {
      u8g2.drawFrame(badgeX, badgeTop, badgeWidth, badgeHeight);
    }
    u8g2.drawStr(badgeX + (badgeWidth - u8g2.getStrWidth(label)) / 2,
                 flowCenter + (u8g2.getAscent() + 1) / 2, label);
    u8g2.setDrawColor(1);
    u8g2.setFont(FONT_EXTRACTION);
  }
  formatFloatSafe(text, sizeof(text), f_weight_dose, i_decimal_precision);
  u8g2.drawStr(0, LCDHeight, text);
  formatFloatSafe(text, sizeof(text), hdsDrsBrewRatio(), i_decimal_precision);
  snprintf(ratioText, sizeof(ratioText), "1:%s", text);
  u8g2.drawStr(LCDWidth - u8g2.getUTF8Width(ratioText), LCDHeight, ratioText);
  drawDrsStatusIcons(now, flowCenter);
  drawTare();
}

static void drawDrsBrewResult(unsigned long now) {
  char weight[20];
  char time[16];
  char detail[24];
  const auto &result = drsBrewResult;
  const unsigned long seconds = result.seconds;
  snprintf(weight, sizeof(weight), "%.*fg", i_decimal_precision, result.weight);
  if (seconds < 60) snprintf(time, sizeof(time), "%lus", seconds);
  else snprintf(time, sizeof(time), "%lu:%02lu", seconds / 60, seconds % 60);
  u8g2.setFont(FONT_EXTRACTION);
  if (u8g2.getStrWidth(weight) + u8g2.getStrWidth(time) + 4 > LCDWidth) u8g2.setFont(FONT_S);
  u8g2.drawStr(0, 21, weight);
  u8g2.drawStr(LCDWidth - u8g2.getStrWidth(time), 21, time);

  u8g2.setFont(u8g2_font_6x10_tr);
  snprintf(detail, sizeof(detail), "Ratio 1:%.*f", i_decimal_precision, result.ratio);
  u8g2.drawStr(0, 38, detail);
  snprintf(detail, sizeof(detail), "Avg %.2f g/s", result.averageFlow);
  u8g2.drawStr(0, 50, detail);
  snprintf(detail, sizeof(detail), "Max %.2f g/s", result.peakFlow);
  u8g2.drawStr(0, 62, detail);
  drawDrsStatusIcons(now, 33);
}

void drawDrsPurePage(unsigned long now) {
  char text[24];
  const bool containerActive = hdsDrsContainerApplies(f_displayedValue);
  u8g2.setFont(FONT_S);
  snprintf(text, sizeof(text), "%s%s", drsBrewMode ? "Espresso" : "Pour over",
           containerActive ? " *" : "");
  u8g2.drawStr(0, 12, text);
  formatFloatSafe(text, sizeof(text), hdsDrsPureWeight(f_displayedValue), i_decimal_precision);
  u8g2.setFont(FONT_L);
  u8g2.drawStr(AC(text), AM() + 3, text);
  drawDrsStatusIcons(now, 6);
  if (hdsDrsBrewStartStatus() != DrsBrewStartPhase::Idle) {
    char action[20], detail[20];
    if (formatDrsGuideLines(action, detail, now)) {
      u8g2.setFont(u8g2_font_6x10_tr);
      u8g2.drawStr(0, 49, action);
      u8g2.drawStr(0, 59, detail);
    }
  }
  drawTare();
}

static void drawDrsContainerNotice(DrsContainerNotice notice) {
  char text[24];
  u8g2.setFont(FONT_S);
  if (notice == DrsContainerNotice::Capture) {
    u8g2.drawStr(AC("Place container"), 24, "Place container");
    snprintf(text, sizeof(text), "%.1fg", f_displayedValue);
    u8g2.setFont(FONT_L);
    u8g2.drawStr(AC(text), 56, text);
    return;
  }
  if (notice == DrsContainerNotice::SaveFailed) {
    u8g2.drawStr(AC("Save Failed"), 32, "Save Failed");
    return;
  }
  snprintf(text, sizeof(text), "Container %.1fg", drsContainerWeight);
  u8g2.drawStr(AC(text), 32, text);
}

static void drawDrsOledPage(unsigned long now, DrsContainerNotice containerNotice, const DrsRecipeOledFrame &recipe, int cueX) {
  if (containerNotice != DrsContainerNotice::None) {
    drawDrsContainerNotice(containerNotice);
  } else if (recipe.active) {
    drawDrsRecipeOled(recipe, cueX);
  } else if (b_extraction && drsOledShowsBrewResult()) {
    drawDrsBrewResult(now);
  } else if (b_extraction) {
    drawDrsExtractionPage(now);
  } else {
    drawDrsPurePage(now);
  }
}
