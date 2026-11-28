import { describe, it, expect } from 'vitest';
import { classifyEvent, normalizeTr } from '../src/classify.js';

describe('normalizeTr', () => {
  it('lowercases with Turkish rules and strips diacritics', () => {
    expect(normalizeTr('  İŞTEN Çıkarıldım  ')).toBe('isten cikarildim');
    expect(normalizeTr('Boşandık')).toBe('bosandik');
  });
});

describe('classifyEvent', () => {
  const cases = [
    ['En sevdiğim arkadaşımı kaybettim, aramız bozuldu', 'separation'],
    ['Eşimden boşandım', 'separation'],
    ['Sevgilimden ayrıldım', 'separation'],
    ['Evlendim', 'marriage'],
    ['Nişanlandık', 'marriage'],
    ['Babam vefat etti', 'parent_death'],
    ['Annemi kaybettim', 'parent_death'],
    ['Oğlum doğdu', 'child_birth'],
    ['İlk çocuğum dünyaya geldi', 'child_birth'],
    ['İşten çıkarıldım', 'career_down'],
    ['İşimden ayrıldım', 'career_down'],
    ['Terfi aldım', 'career_up'],
    ['Yeni işe başladım', 'career_up'],
    ['İstanbul\'a taşındık', 'relocation'],
    ['Yurt dışına gittim', 'relocation'],
    ['Trafik kazası geçirdim', 'accident'],
    ['Ameliyat oldum', 'accident'],
    ['Üniversiteden mezun oldum', 'education'],
    ['Dava açıldı', 'legal'],
    ['Babam öldü', 'parent_death'],
    ['Kredi çektim, borçlandım', 'debt'],
    ['Borcumu kapattım', 'debt'],
    ['Arkadaşıma borç verdim', 'debt'],
    ['Bankadan borç aldım', 'debt'],
    ['Yüklü miktarda para geldi', 'money_gain'],
    ['Dedemden miras kaldı', 'money_gain'],
    ['Para cezası aldım', 'legal'],
    ['Dedemi kaybettim', 'loss_other'],
    ['Eşim vefat etti', 'loss_other'],
    ['Kardeşim evlendi', 'sibling'],
    ['Krediyle ev aldım', 'property'],
    ['Arsamızı sattık', 'property'],
    ['Babam ameliyat oldu', 'accident'],
    ['Annem hasta oldu', 'accident'],
  ];
  for (const [text, type] of cases) {
    it(`"${text}" -> ${type}`, () => expect(classifyEvent(text)).toBe(type));
  }

  it('returns null when nothing matches', () => {
    expect(classifyEvent('')).toBeNull();
    expect(classifyEvent('güzel bir gündü')).toBeNull();
    expect(classifyEvent('Çocukluk arkadaşım öldü')).toBe('loss_other');
  });
});
