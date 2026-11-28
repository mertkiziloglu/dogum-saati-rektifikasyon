# Algoritma (model v2)

> v2, v1'e beş olay türü ve olaya özgü hassas noktalar (evlerin başlangıçları ve lotlar) ekler; bkz. §4a. v1'in orb ve ağırlıkları değişmedi. Ayrıntı: `TEST_PLANI.md` §8.

Tüm sayısal değerler `src/data/model.js` dosyasında tutulur ve gerçek kişilerle
test edilmeden önce dondurulmuştur. Gerekçeler için `BILGI_TABANI.md` dosyasına
bakın.

## 1. Hesap çekirdeği (`src/engine/astro.js`)

- **Gezegenler:** astronomy-engine (MIT). Yer merkezli, görünen boylamlar;
  **gerçek ekliptik ve o tarihin ekinoksu** (true ecliptic of date).
- **Açılar:** Greenwich görünen yıldız zamanı + doğum yeri boylamı → RAMC.
  RAMC, gerçek eğiklik ve enlemden yükselen (ASC) ve tepe noktası (MC)
  hesaplanır. Gezegenler ve açılar aynı koordinat sisteminde. Karıştırılsaydı
  72 yılda yaklaşık 1° (birkaç dakikalık doğum saati) kayma olurdu.
- **Evler:** Bütün burç (whole sign). Her enlemde tanımlı olduğu için kutup
  sorunu yaşanmaz; profeksiyonla da uyumlu. Uygulama ±66° enlemi aşan doğum
  yerlerini kabul etmiyor.
- **Doğrulama:**
  - `tests/astro.test.js`: ASC ve DSC ufukta (doğuda ve batıda), MC meridyende.
    Bunu astronomy-engine'in kendi ufuk dönüşümüyle, 63 rastgele zaman ve yerde
    bağımsız olarak kontrol ediyor. Ayrıca Güneş ekinoksta 0°, gündönümünde 90°.
  - Swiss Ephemeris ile tek seferlik karşılaştırma (40 rastgele durum, repo'ya
    eklenmedi): ASC farkı en fazla 0,003° (≈0,01 dk doğum saati), gezegen farkı
    en fazla 0,3 yay dakikası.

## 2. Saat dilimi (`src/engine/time.js`)

Üç mod var:

1. **IANA (varsayılan):** Doğum yerinin koordinatından `tz-lookup` ile bölge
   bulunur, luxon ile tarihsel kurallar uygulanır.
2. **Sabit UTC farkı:** Kullanıcı elle girer.
3. **LMT:** Yerel ortalama zaman, doğrudan doğum yerinin boylamından hesaplanır
   (boylam × 4 dk).

1970 öncesi tarihlerde uyarı gösterilir, çünkü tzdb yöneticileri bu dönemi
güvenilmez buluyor. Kullanılan UTC farkı her zaman ekranda görünür.

## 3. Aday saatler

Doğum günü içinde 4 dakikalık ızgara: tüm gün için 360 aday, ya da kullanıcının
verdiği aralık. Her aday için ASC, MC, bütün burç ev yöneticileri ve natal
gezegen konumları hesaplanır. Natal gezegenler saatlik hesaplanıp doğrusal
interpolasyonla bulunur; Ay'ın saatte ~0,5° hareketi için hata ihmal edilebilir.

## 4. Bir olayın bir adaya puanı

Her olay türünün göstergeleri vardır (`EVENT_TYPES`): ilgili evler, doğal
gezegenler ve hangi açı ekseninin (ASC/DSC ya da MC/IC) ne kadar önemli olduğu.
Bir gezegen şu iki durumda **gösterge** sayılır:

- Olay türü onu doğrudan adlandırıyorsa, ya da
- **O aday haritada** olayın evlerinden birini yönetiyorsa. Yükselen burç
  değişince yöneticiler de değiştiği için doğum saatine duyarlılık buradan da
  gelir.

Göstergelerin temasları (1 + bonus) = 2 kat ağırlık alır.

Tüm temaslar sert açılardır: kavuşum (ağırlık 1,0), karşıtlık (0,9) ve kare
(0,7). Kesin açıya uzaklık `d` derece ise katkı `exp(−½·(d/σ)²)` olur.

| Teknik | Ne ölçülüyor | σ | Ağırlık |
|---|---|---|---|
| Transit | Olay tarihinde Jüpiter, Satürn, Uranüs, Neptün ve Plüton'un natal ASC ve MC'ye sert açısı | 1,0° | 1,0 |
| Solar arc | Yönlendirilmiş ASC/MC'nin natal gezegenlere, yönlendirilmiş gezegenlerin natal ASC/MC'ye açısı (yay = progrese Güneş − natal Güneş) | 0,6° | 1,0 |
| Progresyon | Progrese Ay'ın natal ASC/MC'ye, progrese ASC'nin (solar arc MC'den) natal gezegenlere açısı | 1,0° | 0,6 |
| Profeksiyon | Yılın lordu (yaşa göre ilerleyen burcun yöneticisi) olayın göstergesi mi? | — | 0,5 |

### 4a. Olaya özgü hassas noktalar (v2)

v1'de olay türü sadece hangi gezegenlerin gösterge sayılacağını belirliyordu; temaslar
yalnızca ASC/DSC ve MC/IC eksenlerine bakıyordu. v2'de her olay türünün kendi noktaları da var:

- **Olayın evlerinin başlangıcı:** Köşe olmayan evler için ASC'den eşit ev başlangıcı
  (ASC + 30° × (ev − 1)). Örneğin para olaylarında 2. ve 8. evin başı, çocukta 5. evin başı.
- **Lotlar:** Her biri ASC + A − B ile hesaplanır; gece doğumlarında gelenek tersine çevirdiyse
  ters çevrilir.

| Lot | Gündüz formülü | Kullanan olaylar |
|---|---|---|
| Kader (Fortune) | ASC + Ay − Güneş | Kaza/hastalık, para, borç, mülk |
| Ruh (Spirit) | ASC + Güneş − Ay | Kariyer (yükseliş ve kriz), eğitim |
| Evlilik | ASC + Venüs − Satürn | Evlilik, ayrılık |
| Çocuk | ASC + Satürn − Jüpiter | Çocuk doğumu |
| Baba | ASC + Satürn − Güneş | Anne/baba kaybı |
| Anne | ASC + Ay − Venüs | Anne/baba kaybı |

Bu noktalar yükselenle birlikte kaydığı için doğum saatine duyarlıdır. Puanı: dış gezegen
transitlerinin noktaya sert açısı + solar arc ile yönlendirilmiş gösterge gezegenlerin noktaya
sert açısı, nokta sayısına bölünür, ağırlık 0,6.

Tarih kesinliğine göre olay şu tarihlerle temsil edilir:

- **Gün kesin:** Tek tarih.
- **Sadece ay biliniyor:** Ay içinde 6 tarih, puanların ortalaması alınır.
- **Sadece yıl biliniyor:** Yıl içinde 12 tarih, puanların ortalaması alınır.

Olayın log-olabilirliğe katkısı `w_kesinlik · log(0,25 + puan)`. Kesinlik
ağırlığı gün için 1,0, ay için 0,6, yıl için 0,3.

## 5. Sıfır normalizasyonu (en önemli adım)

Ham toplam puan yanlıdır. Bazı haritalarda gezegenler açılara yakındır ve hangi
olaylar girilirse girilsin yüksek puan alır. Terpstra'nın testlerinde "rastgele
veri de tepe üretti" bulgusu bunun sonucu. Bu yüzden:

1. Aynı harita 200 kez yeniden puanlanır. Her seferinde olayların türü ve
   kesinliği aynı kalır, sadece **tarihleri rastgele** seçilir. Rastgele
   tarihler kişinin gerçek olaylarının kapsadığı dönemden (±1 yıl, 1 yaşından
   önce değil) seçilir; solar arc ve profeksiyon yaşa bağlı olduğu için
   rastgele olaylar benzer yaşlarda kalır.
2. Her aday saat için bu 200 çalıştırmanın ortalaması (μ) ve standart sapması (σ)
   bulunur.
3. Gerçek olayların z-skoru hesaplanır: `z = (gerçek − μ) / σ`.
4. Olasılık dağılımı: `p(t) ∝ exp(z(t) / T)`, T = 0,5.

Rastgele tarihler seed'li bir üreteçle seçilir, yani aynı girdi her zaman aynı
sonucu verir. Seed ve çekiliş sırası olayların girildiği sıraya değil, sabit bir
sıraya (tarih, tür, kesinlik) göre belirlenir: aynı olaylar hangi sırayla
yazılırsa yazılsın sonuç aynıdır. (v2'nin ilk sürümünde sıra seed'i değiştiriyordu
ve tekrar sayısı 60'tı. Bu yüzden ikinci, üçüncü aday ve "rastgeleye göre" değeri
sırf olay sırasıyla oynuyordu. Tekrar sayısı bu gürültüyü azaltmak için 200'e
çıkarıldı.)

## 6. Destek testi

Gerçek olayların en yüksek z-skoru, her rastgele çalıştırmanın en yüksek
z-skoruyla karşılaştırılır. Her rastgele çalıştırma diğer 59'una göre
standartlaştırılır.

`p = (1 + gerçeği geçen rastgele çalıştırma sayısı) / 61`

`p < 0,05` ise sonuç "rastgeleden güçlü" sayılır.

**Bu test tek kişide neredeyse hiç ayırt edici değil** (100'er sentetik vaka,
60 tekrar, `reports/`):

| Set | "Rastgeleden güçlü" oranı |
|---|---|
| Negatif kontrol (sinyal yok) | %6 |
| Seyreltilmiş pozitif (7 olayın 3'ü yerleştirilmiş) | %4 |
| Tam pozitif (7 olayın 7'si yerleştirilmiş) | %7 |

Bu yüzden arayüz bu kararı manşet olarak kullanmaz. Sadece bilgi olarak
gösterir ve tek kişilik sonucun güvenilir olamayacağını açıkça yazar.
Aracın işe yarayıp yaramadığı çok kişilik testle (sıralama yüzdeliği,
`TEST_PLANI.md`) ölçülür.

## 7. Sıcaklığın (T) seçimi

En olası saat ve p-değeri T'den bağımsızdır. T sadece dağılımın genişliğini
belirler: güven aralıkları ve gündüz/gece olasılığı.

- **Rastgele olaylarla ayarlanamaz:** Gerçek saat sonuçtan bağımsız olduğu için
  kapsama her zaman aralık genişliğine eşit çıkar.
- **Bu yüzden aralıklar "model koşullu" tanımlanır:** Modelin sinyali gerçekse,
  %80'lik aralık gerçek saati %80 oranında içermelidir.
- **Seçim:** T, sentetik pozitif kontrolde (sinyal bilerek yerleştirilmiş) bu
  koşulu en iyi sağlayan değer olarak `scripts/calibrate-temperature.mjs` ile
  seçildi (100 vaka; `reports/temperature-calibration.txt`). T = 0,5'te
  %80'lik aralık %84, %50'lik aralık %53 kapsadı.
- **Sonuç:** Model yanlışsa aralıklar bir anlam taşımaz; arayüz bunu açıkça
  yazar.

## 8. Bilinen sınırlamalar

- **Tek kişilik karar zayıf:** "Rastgeleden güçlü mü?" testi, yerleştirilmiş
  sinyalde bile vakaların sadece ~%7'sini yakaladı (§6). Sıralama yüzdeliği ise
  çok kişide sinyali güçlü biçimde yakalıyor (tam pozitifte 0,92, seyreltilmişte
  0,75, negatifte 0,48).

- **Açı simetrisi:** Sert açılar (kavuşum, kare, karşıtlık) 90°'lik simetri
  yaratır. Aynı transit, yükselen derecesi 90° veya 180° farklı (yaklaşık 6 veya
  12 saat ötedeki) adaylara da puan verir. Pozitif kontrolde gerçek saat
  sıralamada çok üstte çıkmasına rağmen en olası saatin yanılmasının ana sebebi
  bu.
- **Yakın olaylar:** Birbirine yakın olayların bağımsız olmadığı düzeltilmedi.
  Augurine bunu yapıyor; ileriki sürümlere bırakıldı.
- **Kapsam dışı yöntemler:** Vedik/KP yöntemleri, primer direksiyonlar, Trutine
  of Hermes ve Animodar v1'de yok.
- **Ağırlıkların kaynağı:** Orb ve ağırlıklar herhangi bir kaynaktan
  doğrulanmadı, bizim seçimimiz. Literatürde yayımlanmış değer yok.
