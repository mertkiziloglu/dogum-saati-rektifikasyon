# Ön Kayıtlı Test Planı (model v1)

Bu belge, **gerçek kişilerle tek bir test bile yapılmadan önce** yazıldı ve
git'te `prereg-v1` etiketiyle donduruldu. Amaç, sonuçları gördükten sonra
yöntemi değiştirip kendimizi kandırmamak.

## 1. Neyi test ediyoruz?

**Hipotez (H1):** Doğum saati belgeli kişilerde uygulamanın olasılık
dağılımı, gerçek saati aday saatler arasında şanstan daha üst sıralara koyar.

**Sıfır hipotezi (H0):** Dağılım gerçek saat hakkında bilgi taşımaz; gerçek
saatin sıralama yüzdeliği ortalamada 0,5'tir. Mevcut kanıtlar (Stellium 2026,
Carlson 1985, Dean & Kelly 2003) H0'ı destekliyor; bkz. `BILGI_TABANI.md`.

## 2. Dondurulan her şey

- `src/data/model.js`: tüm orb, ağırlık ve olay eşleştirmeleri;
  T = 0,5; 60 rastgele tekrar.
- `src/engine/astro.js`, `rectify.js`, `time.js`: hesap ve puanlama kodu.
- `package-lock.json`: kütüphane sürümleri.
- `scripts/eval.mjs`, `scripts/stats.mjs`: ölçütler ve istatistik testleri.
- Bu dosyadaki ölçütler ve karar kuralları.

Değerlendirme betiği bu dosyaların SHA-256 parmak izini, Node sürümünü ve
tzdata sürümünü her raporun başına yazar. Raporun parmak izi `prereg-v1` etiketindeki kodla eşleşmiyorsa, o rapor
bu planın sonucu sayılmaz.

**Kural:** Sonuçları gördükten sonra model değiştirilirse, bu yeni bir sürüm
olur (v2). v2, v1 verisiyle hiç karşılaşmamış **yeni** kişilerle test edilmelidir.

## 3. Veri toplama

### Kim katılabilir?

- Doğum saati **hastane kaydı, doğum belgesi veya nüfus kaydıyla belgeli**
  olanlar (Rodden AA eşdeğeri).
- "Annem öğlene doğru dedi" gibi hatıraya dayalı saatler kabul edilmez.
- Tam saate veya yarım saate yuvarlanmış görünen saatler (ör. 14:00, 09:30)
  kabul edilir ama işaretlenir; analizde ayrıca raporlanır.
- Rektifiye edilmiş ("astrolog düzeltti") saatler kesinlikle kabul edilmez.

### Olaylar

- Kişi başına 5–10 olay. Mümkünse gün kesin.
- Olaylar, kişinin doğum saati **bilinmeden** toplanmalı. Uygulamanın
  "Test modu" bunu sağlar: gerçek saat ayrı ve gizli bir alana girilir,
  sonuç gösterildikten sonra açılır.
- Olay türleri uygulamadaki 10 türden seçilir. Toplayan kişi olayları
  "işe yarar" görünenlere göre seçmemeli; kişinin hatırladığı önemli olayların
  tamamı girilir.

### Kayıt biçimi

Her kişi bir JSON kaydıdır. Uygulamadaki "Vakayı indir" düğmesi bu biçimi
üretir:

```json
{
  "id": "k-001",
  "split": "holdout",
  "birthDate": "1990-07-15",
  "lat": 41.01, "lon": 28.98,
  "tz": { "kind": "iana", "zone": "Europe/Istanbul" },
  "trueUtc": "1990-07-15T06:30:00.000Z",
  "timeSource": "hastane kaydı",
  "rounded": false,
  "events": [
    { "type": "marriage", "date": "2016-05-21", "precision": "day" }
  ]
}
```

- `trueUtc` UTC olarak saklanır ve kaydın kendi `tz` ayarıyla yerel saate
  çevrilir. Böylece tarihsel saat dilimi hatası hem gerçek saati hem adayları
  aynı şekilde kaydırır ve rektifikasyon hatası olarak sayılmaz.
- Kişisel veri içerdiği için gerçek veri **repo'ya eklenmez**. `.gitignore`,
  `data/real/` klasörünü dışarıda tutar.

### Bölme (train / holdout)

v1'in parametreleri gerçek veri görülmeden donduruldu. Bu yüzden v1 için
**toplanan tüm gerçek kayıtlar holdout'tur**. İleride v2 geliştirilirse v1
verisi onun eğitim verisi olur, v2'nin testi için yeni kişiler toplanır.

## 4. Ölçütler

`node scripts/eval.mjs data/real/v1.json --split holdout` komutu hepsini
hesaplar.

### Birincil ölçüt (tek karar ölçütü)

- **Gerçek saatin sıralama yüzdeliği.** Gerçek saati içeren 4 dakikalık
  hücrenin olasılığı, tüm aday hücreler arasında kaçıncı sırada (orta sıra
  yöntemi; 1 = en üst, 0 = en alt).
- H0 altında her kişinin değeri yaklaşık Uniform(0,1) dağılır: ortalama 0,5,
  varyans 1/12. Sıfır normalizasyonu her aday saati kendi rastgele dağılımına
  göre standartlaştırdığı için, gerçek doğum saatleri günün belli saatlerinde
  yoğunlaşsa bile (ör. planlı sezaryenler) bu beklenti 0,5 kalır.
- **Test:** Ortalama sıralama yüzdeliği için tek yönlü z-testi,
  `z = (ortalama − 0,5) · √(12n)`.
- **Karar:** p < 0,05 ise H0 reddedilir.

**Neden bu ölçüt?** Gerçek veri görülmeden, sadece sentetik kontrollerle
yapılan güç analizinde en hassas ölçüt buydu (§5). ±60 dk isabeti, kare ve
karşıtlık simetrisi yüzünden çok daha az güçlü.

### İkincil ölçütler (sadece betimleyici, karar vermez)

| Ölçüt | Karşılaştırma |
|---|---|
| ±60, ±30, ±15 dk isabeti | Kişi başı şans olasılığıyla kesin Poisson-binom testi |
| Ortalama ve medyan mutlak hata (dk) | Rastgele tahminin beklenen hatası, "hep 12:00" tahmini |
| Yükselen burç isabeti | O gün o enlemde rastgele saatin aynı burcu verme oranı (1/12 değil) |
| Gündüz/gece doğruluğu | Veri setindeki çoğunluk sınıfı |
| %50 ve %80 aralık kapsaması | %50 ve %80 (model koşullu) |
| "Rastgeleden güçlü" denen vaka oranı | ~%5 (sinyal yoksa) |

## 5. Örneklem büyüklüğü (güç analizi)

`scripts/power.mjs`: 100'er sentetik vakanın sonuçlarından yeniden örnekleme
(4.000 tekrar), α = 0,05, tek yönlü. Ham çıktılar `reports/power-*.txt`
dosyalarında.

| n | Set | Sıralama testi | ±60 dk kesin testi |
|---|---|---|---|
| 10 | Negatif (yanlış alarm) | %2,5 | %1,1 |
| 10 | Seyreltilmiş (7 olayın 3'ü) | %89,5 | %4,7 |
| 20 | Seyreltilmiş | %99,3 | %1,7 |
| 30 | Seyreltilmiş | %100 | %2,5 |
| 45 | Negatif (yanlış alarm) | %1,5 | %0,1 |
| 45 | Seyreltilmiş | %100 | %2,6 |
| 45 | Tam pozitif (7 olayın 7'si) | %100 | %90,7 |

Gerçek hayattaki sinyal (varsa) sentetik seyreltilmiş setten çok daha zayıf
olabilir. Bu yüzden:

- **En az 30 kişi.** Daha azıyla yapılan test sonuçsuz sayılır; "etki yok"
  denmez, "yetersiz veri" denir.
- **Hedef 45 kişi.**

## 6. Sonucun nasıl yorumlanacağı

- **p < 0,05:** Ayrıntılı rapor yayımlanır, kod ve veri toplama yöntemi
  açıklanır. Bağımsız tekrar istenir; tek bir test kanıt sayılmaz. Etki
  büyüklüğü (ortalama sıralama yüzdeliği) de raporlanır: 0,52 gibi bir değer
  istatistiksel olarak anlamlı olsa bile pratikte saat bulmaya yetmez.
- **p ≥ 0,05 (30+ kişiyle):** Uygulama, gerçek saat hakkındaki bilgisinin
  şanstan ayırt edilemediğini açıkça yazar ve "eğlence / kendini test etme
  aracı" olarak sunulur.

Her iki durumda da sonuç gizlenmez.

## 7. Sentetik kontroller (yapıldı; kanıt değil, yazılım kontrolü)

`data/fixtures/` klasöründe, gerçek kişi içermeyen üç veri seti var (100'er
vaka). Sonuçlar 60 tekrarla, dondurulmuş modelle üretildi (`reports/`).

| Set | Sıralama yüzdeliği | ±60 dk isabeti (beklenen) | %80 aralık kapsaması | "Rastgeleden güçlü" |
|---|---|---|---|---|
| Negatif kontrol: rastgele olaylar | 0,479 | 5/100 (8,0) | %16 | %6 |
| Seyreltilmiş pozitif: 7 olayın 3'ü yerleştirilmiş | 0,750 | 8/100 (8,1) | %50 | %4 |
| Tam pozitif: 7 olayın 7'si yerleştirilmiş | 0,922 | 25/100 (8,1) | %84 | %7 |

- **Negatif kontrol:** Motor olmayan sinyali uydurmuyor.
- **Pozitif kontroller:** Olaylar, gerçek haritada transit ve solar arc
  temaslarına denk gelen tarihlere yerleştirildi. Motor sinyali sıralamada
  güçlü biçimde yakalıyor. Ama en olası saat çoğu zaman 6 veya 12 saat ötede
  çıkıyor (kare/karşıtlık simetrisi, bkz. `ALGORITMA.md` §8).
- Bu kontroller sadece yazılımın sinyal olduğunda onu yakalayabildiğini
  gösterir. **Gerçek hayatta böyle bir sinyal olup olmadığı hakkında hiçbir
  şey söylemez.**

## 8. Ek (28.11.2026): model v2

Bu ek, v1 ön kaydından sonra ama **hiçbir gerçek veri görülmeden** yazıldı. Yukarıdaki
ölçütler ve karar kuralları değişmedi.

- **Ne değişti:**
  - Beş yeni olay türü: büyük para girişi (`money_gain`), borç/kredi (`debt`), ev/mülk
    (`property`), kardeş (`sibling`), yakın kaybı (`loss_other`).
  - Olaya özgü hassas noktalar: olayın köşe olmayan evlerinin başlangıcı ve geleneksel
    lotlar (Kader, Ruh, Evlilik, Çocuk, Baba, Anne). Ayrıntı: `ALGORITMA.md` §4a.
  - v1'deki orb ve ağırlıklar değişmedi; ama yeni terim v1 türlerinin puanına da eklendiği
    için v1 türlerinde de sonuçlar v1'den farklıdır.
- **v1 testi:** `prereg-v1` etiketindeki kodla yapılır. Toplanan kayıtlar önce
  `node scripts/filter-v1.mjs data/real/v1.json data/real/v1-only.json` ile süzülür.
  Bu betik v2 türlerindeki olayları çıkarır ve 3'ten az olayla kalan kişileri dışarıda
  bırakır. Çıkarılan olay ve kişi sayısı raporlanır.
- **v2 testi:** v2'nin kendi testi için aynı kurallarla, v1 verisinden ayrı **yeni**
  kişiler toplanır (§2'deki kural).
- **v2 sentetik kontrolleri** (`reports/v2/`, 100'er vaka, 60 tekrar; v1 raporları `reports/` altında aynen duruyor):

  | Set | v1 sıralama | v2 sıralama | v2 ±60 dk | v2 %80 kapsama |
  |---|---|---|---|---|
  | Negatif (sinyal yok) | 0,479 | 0,509 | 9/100 | %19 |
  | Seyreltilmiş pozitif | 0,750 | 0,727 | 10/100 | %43 |
  | Tam pozitif | 0,922 | 0,906 | 25/100 | %80 |

  **v2.1 (aynı model; olay sırasından bağımsız seed, 200 tekrar):** Önceki sürümde
  rastgele karşılaştırma tarihleri olayların girildiği sıraya bağlıydı. Aynı olaylar
  farklı sırayla girilince ikinci/üçüncü aday ve "rastgeleye göre" değeri değişiyordu.
  Seed artık sabit bir sıradan üretiliyor ve tekrar sayısı 60'tan 200'e çıktı.
  `reports/v2/` bu ayarla yeniden üretildi:

  | Set | v2 (60 tekrar) sıralama · ±60 dk · %80 | v2.1 (200 tekrar) sıralama · ±60 dk · %80 |
  |---|---|---|
  | Negatif | 0,509 · 9/100 · %19 | 0,504 · 9/100 · %22 |
  | Seyreltilmiş pozitif | 0,727 · 10/100 · %43 | 0,730 · 12/100 · %47 |
  | Tam pozitif | 0,906 · 25/100 · %80 | 0,906 · 31/100 · %81 |

  Negatif kontrol hâlâ şans düzeyinde: yeni terimler olmayan bir sinyal uydurmuyor.
  Pozitif kontrollerde hafif düşüş bekleniyordu, çünkü sentetik sinyal sadece v1
  tekniklerine (ASC/MC'ye transit ve solar arc) yerleştirilmişti. Yeni noktalar bu
  veride bilgi taşımaz, yalnızca gürültü ekler. **Yeni eşleştirmenin gerçek hayatta
  işe yarayıp yaramadığını sentetik veri gösteremez; bunu ancak gerçek kişilerle
  yapılacak v2 testi gösterir.**
