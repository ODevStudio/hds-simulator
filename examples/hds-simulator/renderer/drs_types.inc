constexpr uint8_t drsGuideNameSize = 17;
constexpr uint8_t drsGuideCueSize = 49;
constexpr uint8_t drsGuideMaxSteps = 16;
constexpr uint16_t drsGuideMaxSeconds = 600;
constexpr uint16_t drsGuideMaxGhostPoints = drsGuideMaxSeconds + 1;
constexpr uint16_t drsGuideMaxDoseDg = 3000;
constexpr int16_t drsGuideMaxTargetDg = 15000;
constexpr int16_t drsGuideMinGhostWeightDg = -50;
constexpr int16_t drsGuideMaxGhostWeightDg = 30000;

struct DrsGuideStep {
  uint16_t targetDg;
  uint16_t seconds;
  uint16_t paceSeconds;
  char cue[drsGuideCueSize];
};

enum class DrsGuideTiming : uint8_t { Weight, Time, Mixed };

struct DrsGuideRecipe {
  char name[drsGuideNameSize];
  uint16_t doseDg;
  uint8_t count;
  DrsGuideTiming timing;
  DrsGuideStep steps[drsGuideMaxSteps];
};

struct DrsGuideGhost {
  char name[drsGuideNameSize];
  uint16_t startSeconds;
  uint16_t count;
  int16_t weightsDg[drsGuideMaxGhostPoints];
};

inline bool drsGuideGhostRangeValid(const DrsGuideGhost &ghost) {
  return ghost.count >= 2 && ghost.count <= drsGuideMaxGhostPoints &&
         ghost.startSeconds + ghost.count - 1 <= drsGuideMaxSeconds;
}

inline bool drsGuideGhostWeight(const DrsGuideGhost &ghost, uint32_t elapsedMs, int32_t &weightDg) {
  if (!drsGuideGhostRangeValid(ghost)) return false;
  const uint32_t startMs = 1000UL * ghost.startSeconds;
  const uint32_t endMs = startMs + 1000UL * (ghost.count - 1);
  if (elapsedMs < startMs || elapsedMs > endMs) return false;
  const uint32_t offset = elapsedMs - startMs;
  const uint16_t index = offset / 1000;
  const int32_t fraction = offset % 1000;
  if (!fraction) {
    weightDg = ghost.weightsDg[index];
    return true;
  }
  const int32_t weighted = ghost.weightsDg[index] * (1000 - fraction) + ghost.weightsDg[index + 1] * fraction;
  weightDg = (weighted + (weighted < 0 ? -500 : 500)) / 1000;
  return true;
}

constexpr unsigned long HDS_DRS_FLOW_GAP_MS = 350;

constexpr float HDS_DRS_TARGET_WARNING_G = 2.0f;

enum class DrsTargetState { None, Near, Reached };

enum class DrsContainerNotice { None, Capture, Saved, SaveFailed };

enum class DrsBrewStartPhase : uint8_t { Idle, Taring, AwaitingWater, AwaitingDrop, TareFailed };
enum class DrsGuideDisplayPhase : uint8_t { None, Setup, Taring, Ready, Pour, Wait, Drawdown, Finished, TareFailed, AwaitingWater };
enum class DrsGuidePaceState : uint8_t { None, Below, InRange, Above };

struct DrsGuideSnapshot {
  char name[drsGuideNameSize];
  char cue[drsGuideCueSize];
  DrsGuideDisplayPhase phase;
  uint8_t step;
  uint8_t count;
  uint16_t targetDg;
  uint16_t doseDg;
  uint16_t nextDg;
  uint16_t paceRateDg;
  int16_t paceDg;
  DrsGuidePaceState paceState;
  uint32_t remainingMs;
  bool reached;
  bool overshot;
  bool missedAny;
};

struct DrsBrewResult {
  float weight, ratio, averageFlow, peakFlow;
  unsigned long seconds;
  bool valid;
};

struct DrsShotTiming {
  uint32_t id;
  uint32_t originMs;
  uint32_t sampleMs;
  uint32_t timerStartMs;
  bool sampleValid;
  bool timerStarted;
  bool fallingSample;
};
