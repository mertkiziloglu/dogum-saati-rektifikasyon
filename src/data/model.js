// FROZEN MODEL DATA — v1
//
// Every orb, weight and event mapping used by the engine lives here.
// No commercial tool or open-source project publishes concrete values
// (see docs/BILGI_TABANI.md §3), so these are our own choices. They are
// frozen BEFORE any test on real people (docs/TEST_PLANI.md). Changing
// anything in this file after seeing test results invalidates the test:
// bump MODEL_VERSION and run on a fresh holdout instead.

// v2 (after prereg-v1, before any real data was seen):
//  - five new event types (money, debt, property, sibling, loss of a loved one)
//  - richer significators: each event type also activates the cusps of its own
//    (non-angular) houses and traditional Lots (Fortune, Spirit, Marriage,
//    Children, Father, Mother), all of which move with the ascendant.
// The pre-registered v1 test must be run from the prereg-v1 tag.
export const MODEL_VERSION = 'v2';

// Event type -> significators. Mapping follows the starting table in the
// knowledge base; traditions disagree, so several houses are allowed.
// axis: how much each angle axis matters (asc = ASC/DSC, mc = MC/IC).
export const EVENT_TYPES = {
  marriage: {
    label: 'Evlilik / ciddi ilişki başlangıcı',
    houses: [7], planets: ['Venus'], axis: { asc: 1.0, mc: 0.5 },
    lots: ['marriage'],
  },
  separation: {
    label: 'Boşanma / ayrılık',
    houses: [7], planets: ['Saturn', 'Uranus'], axis: { asc: 1.0, mc: 0.5 },
    lots: ['marriage'],
  },
  career_up: {
    label: 'Yeni iş / terfi / kariyer başarısı',
    houses: [10], planets: ['Sun', 'Jupiter'], axis: { asc: 0.5, mc: 1.0 },
    lots: ['spirit'],
  },
  career_down: {
    label: 'İş kaybı / kariyer krizi',
    houses: [10], planets: ['Saturn'], axis: { asc: 0.5, mc: 1.0 },
    lots: ['spirit'],
  },
  relocation: {
    label: 'Taşınma (şehir veya ülke değişikliği)',
    houses: [4, 9], planets: ['Moon'], axis: { asc: 0.6, mc: 1.0 },
    lots: [],
  },
  parent_death: {
    label: 'Anne veya baba kaybı',
    houses: [4, 10, 8], planets: ['Saturn'], axis: { asc: 0.5, mc: 1.0 },
    lots: ['father', 'mother'],
  },
  child_birth: {
    label: 'Çocuk doğumu',
    houses: [5], planets: ['Jupiter'], axis: { asc: 1.0, mc: 0.6 },
    lots: ['children'],
  },
  accident: {
    label: 'Kaza / ameliyat / ciddi hastalık',
    houses: [1, 6, 8], planets: ['Mars', 'Uranus'], axis: { asc: 1.0, mc: 0.5 },
    lots: ['fortune'],
  },
  education: {
    label: 'Mezuniyet / önemli sınav başarısı',
    houses: [9, 10], planets: ['Jupiter', 'Mercury'], axis: { asc: 0.6, mc: 1.0 },
    lots: ['spirit'],
  },
  legal: {
    label: 'Hukuki sorun / dava',
    houses: [7, 9, 12], planets: ['Saturn'], axis: { asc: 0.8, mc: 0.8 },
    lots: [],
  },
  // v2: 2nd house = own money, 8th = other people's money (loans, debts, inheritance).
  money_gain: {
    label: 'Büyük para girişi / miras / kazanç',
    houses: [2, 8], planets: ['Jupiter', 'Venus'], axis: { asc: 0.8, mc: 0.7 },
    lots: ['fortune'],
  },
  debt: {
    label: 'Borç / kredi (alma, verme, kapatma)',
    houses: [2, 8], planets: ['Saturn'], axis: { asc: 0.8, mc: 0.7 },
    lots: ['fortune'],
  },
  property: {
    label: 'Ev / mülk alımı veya satımı',
    houses: [4, 2], planets: ['Moon', 'Venus'], axis: { asc: 0.6, mc: 1.0 },
    lots: ['fortune'],
  },
  sibling: {
    label: 'Kardeşle ilgili önemli olay',
    houses: [3], planets: ['Mercury'], axis: { asc: 0.8, mc: 0.6 },
    lots: [],
  },
  loss_other: {
    label: 'Yakın kaybı (eş, kardeş, büyükanne/büyükbaba, dost)',
    houses: [8, 12], planets: ['Saturn', 'Pluto'], axis: { asc: 0.8, mc: 0.8 },
    lots: [],
  },
};

export const PRECISION = {
  day: { label: 'Gün kesin', weight: 1.0 },
  month: { label: 'Sadece ay biliniyor', weight: 0.6 },
  year: { label: 'Sadece yıl biliniyor', weight: 0.3 },
};

export const PARAMS = {
  gridStepMin: 4,           // ~1° of ascendant on average
  aspects: { conj: 1.0, opp: 0.9, square: 0.7 },
  significatorBonus: 1.0,   // contact by a significator counts (1 + bonus)x

  transit: {
    weight: 1.0,
    sigma: 1.0,             // degrees
    planets: { Jupiter: 0.7, Saturn: 1.0, Uranus: 1.0, Neptune: 0.9, Pluto: 1.0 },
  },
  solarArc: { weight: 1.0, sigma: 0.6 },     // 1° of arc ≈ 1 year of life
  progressed: { weight: 0.6, sigma: 1.0 },   // progressed Moon / ASC
  profection: { weight: 0.5 },               // lord of the year is a significator
  // v2: event-specific sensitive points (cusps of the event's non-angular
  // houses, equal houses from the ASC, and the event's Lots). Scored with
  // outer-planet transits and solar-arc-directed significators.
  points: { weight: 0.6 },

  epsilon: 0.25,            // floor inside log(epsilon + score)
  // posterior ∝ exp(z / temperature). Chosen by scripts/calibrate-temperature.mjs
  // on the synthetic positive control (80% interval covered the truth in 83%
  // of cases at T = 0.5). Intervals are model-conditional: meaningful only
  // if the support test says the signal beats random dates.
  temperature: 0.5,
  nullReplicates: 200,      // random-date reruns per case (60 until v2.1: too noisy)
  supportAlpha: 0.05,       // 'supported' if null p-value < alpha
  peakSeparationMin: 40,    // distinct candidate peaks at least this far apart
};
