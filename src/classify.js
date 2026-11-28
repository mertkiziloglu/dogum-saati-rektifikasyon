// Free-text event -> one of the frozen EVENT_TYPES.
//
// This is a UI helper only: it suggests a type from what the user wrote
// ("en yakın arkadaşımla aramız bozuldu" -> separation). The engine still
// receives only the type, date and precision, so the frozen model (v1) is
// untouched. The user can always override the suggestion.

/** Lowercase (Turkish rules) and strip diacritics: "Boşandık" -> "bosandik". */
export function normalizeTr(s) {
  return String(s || '')
    .toLocaleLowerCase('tr')
    .replace(/[ıİ]/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[âà]/g, 'a')
    .replace(/[îì]/g, 'i')
    .replace(/[ûù]/g, 'u')
    .replace(/\s+/g, ' ')
    .trim();
}

const PARENT = /\b(anne|annem|annemi|annemin|babam|babami|babamin|baba|ebeveyn)/;
const DEATH = /(vefat|kaybet|rahmet|cenaze|hayatini kaybet|yitir)/;
// "öldü" and "oldu" collapse after stripping diacritics, so detect death on the raw text.
const DIED_RAW = /(^|[\s,.;:'’"(])öl(dü|du|üm|um|mü|müş|mesi|mek)/;

// Order matters: the first matching rule wins.
const RULES = [
  { type: 'parent_death', test: (t, died) => PARENT.test(t) && (died || DEATH.test(t)) },
  {
    type: 'child_birth',
    test: (t, died) => !died && /(cocug|cocuk|bebeg|bebek|oglum|kizim|ikiz)/.test(t) && /(dogdu|dogum|dunyaya|geldi)/.test(t)
      || /(dogum yaptim|anne oldum|baba oldum|evlat edin)/.test(t),
  },
  {
    type: 'loss_other',
    test: (t, died) => died || /(vefat|rahmet|cenaze|hayatini kaybet)/.test(t)
      || (/(dede|nine|babaanne|anneanne|esimi|esim|kardesimi|amca|dayi|teyze|hala|kuzen|torun)/.test(t) && /(kaybet|yitir)/.test(t)),
  },
  { type: 'sibling', test: (t) => /kardes/.test(t) },
  {
    type: 'property',
    test: (t) => /(ev aldi|ev sat|evi sat|daire al|daire sat|arsa|mulk|tapu|ev sahibi oldum|evimizi al|ev satin|yazlik al|dukkan al)/.test(t),
  },
  {
    type: 'debt',
    test: (t) => /(kredi|borc|borclan|iflas|haciz|taksit|ipotek|batik)/.test(t),
  },
  {
    type: 'money_gain',
    test: (t) => /(yuklu|para geldi|para kazan|miras|ikramiye|piyango|buyuk kazanc|servet|zengin|tazminat aldim|hisse sat)/.test(t),
  },
  {
    type: 'career_down',
    test: (t) => /(isten|isimden|isinden)\s*(atil|cikar|kovul|ayril|cik)/.test(t)
      || /(issiz|kovul|iflas|isimi kaybet|isini kaybet|is kaybi|sirket(im)? bat|istifa|emekli)/.test(t),
  },
  { type: 'accident', test: (t) => /(kaza|ameliyat|hasta( |$)|hastal|hastane|kanser|tumor|kirik|kirild|yarala|yogun bakim|teshis|kalp krizi|felc)/.test(t) },
  { type: 'legal', test: (t) => /(dava|mahkeme|avukat|hukuk|tutukla|gozalti|hapis|ceza|icra|karakol|sikayet edildi)/.test(t) },
  {
    type: 'separation',
    test: (t) => /(bosan|ayril|aramiz bozul|arasi bozul|bozustuk|kustuk|kusmus|terk|nisan(i|imiz)? boz|ayrilik|koptu|koptuk|iliski(m|miz)? bit|sevgilimden|ihanet|aldat)/.test(t)
      || (/arkadas|dost|sevgili/.test(t) && /(kaybet|yitir|bit|uzaklas)/.test(t)),
  },
  { type: 'marriage', test: (t) => /(evlen|nikah|dugun|nisanlan|nisan tak|sevgili|iliskiye basla|iliskim basla|birlikte olmaya|tanistik|tanistim|asik)/.test(t) },
  {
    type: 'career_up',
    test: (t) => /(terfi|yeni is|ise basla|ise girdim|ise girdi|is buldum|\bzam\b|sirket kur|is kur|isimi kur|atan|mudur oldum|yonetici|kariyer|odul|basari|patron)/.test(t),
  },
  { type: 'relocation', test: (t) => /(tasin|goc|yurt ?disi|baska (sehr|ulke)|sehir degis|ulke degis|yerles)/.test(t) },
  { type: 'education', test: (t) => /(mezun|diploma|universite|sinav|kazandim|yuksek lisans|doktora|okul|lise|askerlik|burs)/.test(t) },
];

/** Returns an EVENT_TYPES key, or null if nothing matched. */
export function classifyEvent(text) {
  const t = normalizeTr(text);
  if (!t) return null;
  const died = DIED_RAW.test(String(text).toLocaleLowerCase('tr'));
  for (const r of RULES) if (r.test(t, died)) return r.type;
  return null;
}
