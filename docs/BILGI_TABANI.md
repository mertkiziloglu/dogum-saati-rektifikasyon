# Bilgi Tabanı — Doğum Saati Rektifikasyonu

Bu belge, uygulamayı tasarlamadan önce yapılan derin araştırmanın özetidir
(Kasım 2026; 5 arama açısı, 19 kaynak okundu, 88 iddia çıkarıldı, 25'i 3 bağımsız
oylamayla doğrulandı; 24'ü doğrulandı, 1'i çürütüldü).

Arama İngilizce, Türkçe, Almanca, Fransızca, İspanyolca, İtalyanca, Portekizce,
Rusça ve Hintçe/Sanskritçe terimlerle yapıldı. **Dürüst not:** İngilizce dışındaki
aramalardan doğrulama aşamasını geçen hiçbir iddia çıkmadı.

Belge üç katmandan oluşur:

1. **Doğrulanmış bulgular** — birincil kaynağa dayanan, oylamayı geçen iddialar.
2. **Doğrulanmamış notlar** — arama özetlerinden gelen, faydalı ama kontrol edilmemiş bilgiler.
3. **Eksikler** — araştırmanın cevaplayamadığı sorular.

---

## 1. Doğrulanmış bulgular

### 1.1 Rektifikasyonun bilinen saatlerle test edilmesi

**Stellium çalışması (2026, açık kaynak, hakemli değil — güven: düşük-orta).**
63 kişi, doğum saati belgeli (48'i Rodden AA, 15'i A), toplam 888 tarihli olay.
Rektifiye edilmiş ("düzeltilmiş") saatler bilerek dışarıda bırakıldı; çünkü
rektifikasyonu rektifiye edilmiş bir saatle test etmek döngüsel olur.
Sonuçlar:

| Ölçüt | Sonuç | Şans düzeyi |
|---|---|---|
| Ortalama mutlak hata (primer direksiyonlar) | 406 dk | ~360 dk |
| Gerçek saatin ±90 dk içindeki olasılık kütlesi | 0,138 | 0,125 |
| Yükselen burcu doğru bulma | %9,5 | %8,3 |
| Gündüz/gece (sekt) sınıflaması | %69,8 (holdout: %70,6) | %54 (çoğunluk sınıfı) |

Hiçbir zamanlama tekniği (profeksiyon, firdaria, primer direksiyonlar) şanstan
iyi değildi. Sadece gündüz/gece ayrımı şansın üzerinde çıktı.
Kaynak: [Stellium – Rectification Report](https://stellium.readthedocs.io/en/stable/development/specs/rectification/RECTIFICATION_REPORT.html)

**Ürün için sonucu:** Uygulama tek bir dakika vermemeli; bir olasılık dağılımı,
güven aralıkları ve gündüz/gece olasılığı göstermeli.

### 1.2 Astrolojinin genel kontrollü testleri

- **Carlson (1985), Nature 318:419–425 — güven: yüksek.** Çift kör deney.
  Astrologlara bir doğum haritası ve üç kişilik profili verildi (şans = 1/3). 116 denemenin
  40'ında doğruyu birinci seçtiler (0,34). Astrologların önceden öngördüğü
  0,50'nin 3,3 standart sapma altında. Bu test rektifikasyonu değil,
  harita–kişilik eşleştirmesini ölçtü.
  [ADS özeti](https://ui.adsabs.harvard.edu/abs/1985Natur.318..419C/abstract)
- **Dean & Kelly (2003), Journal of Consciousness Studies — güven: orta.**
  Birbirinden 5 dakikadan az arayla doğan "zaman ikizleri" üzerinde büyük çaplı
  test: astrolojinin öngördüğü benzerliklerin izi yok. 40'tan fazla kontrollü
  çalışmanın taraması: astrologlar şans düzeyinde.
  Çıkarım (çalışmanın test ettiği şey değil): dakikalar arayla doğanların
  hayatları ayırt edilebilir şekilde benzemiyorsa, olaylardan dakika hassasiyetinde
  saat çıkarmanın deneysel bir dayanağı yok.
  [astrology-and-science.com](https://astrology-and-science.com/D-psia1.htm)

### 1.3 Algoritma tasarımı için referans (Stellium tasarım belgeleri — güven: orta)

- Aday saatler bir zaman ızgarası üzerinde puanlanır (saat bilinmiyorsa tüm gün,
  yaklaşık biliniyorsa ±N saat). Varsayılan adım ~4 dakika (ortalama 1° yükselen
  hareketi).
- Puan bir Bayesçi log-olasılıktır:
  `log P(t) + Σ_olaylar Σ_teknikler w_j · log L_ij(t)`.
- Çıktı: en olası saat (MAP), güven aralıkları, gündüz/gece olasılığı ve her
  olayın katkısı. Tek bir zaman damgası asla.
- **Teknikler bağımsız değildir.** Hepsi aynı açılara (ASC/MC) dayandığı için
  olasılıkları çarpmak kanıtı iki kez sayar ve sonucu gereğinden emin gösterir.
  Önerilen birleştirme: önce uzman ağırlıkları ve global kalibrasyon (temperature
  scaling), gerekirse düzenlileştirilmiş lojistik regresyon. Derin ağlar
  reddediliyor (kişi başına az olay, tek boyutlu çıkarım, açıklanabilirlik
  gerekli).
- **Olay → gösterge eşleştirmesi (başlangıç tablosu):**

  | Olay | Evler / noktalar | Gezegenler |
  |---|---|---|
  | Evlilik / ilişki | 7. ev, DSC, Evlilik Lotu, 7. ev yöneticisi | Venüs |
  | Kariyer / tanınma | 10. ev, MC, Ruh Lotu, 10. ev yöneticisi | Güneş |
  | Taşınma | 4. ve 9. ev, 4. ev yöneticisi | Ay |
  | Anne/baba kaybı | 4./10. ev, 8. ev | Satürn |
  | Çocuk doğumu | 5. ev, Çocuk Lotu | Jüpiter |
  | Hukuki sorun / hapis | 12. ev, 12. ev yöneticisi | Satürn |

  Gelenekler bu konuda anlaşamıyor (Batı, KP ve Parashari evleri farklı atıyor;
  geleneksel astrolojide davalar çoğu zaman 7./9. eve verilir). Bu yüzden tablo
  koda gömülmemeli, ağırlıklı ve ayarlanabilir bir veri olarak tutulmalı.

Kaynaklar: [Theory](https://stellium.readthedocs.io/en/stable/development/specs/rectification/RECTIFICATION_THEORY.html),
[Spec](https://stellium.readthedocs.io/en/stable/development/specs/rectification/RECTIFICATION_SPEC.html)

### 1.4 Test metodolojisi (güven: orta)

- Veri seti: AA dereceli (doğum belgesine dayalı), tarihli olayları olan kişiler.
- Rektifiye edilmiş saatler dışarıda kalır.
- Her saat, toplayıcı sitenin derecesine güvenilmeden orijinal kaynağa karşı
  kontrol edilir.
- Raporlama için ayrı bir holdout (hiç görülmemiş) grup tutulur.
- Ölçütler: gündüz/gece doğruluğu, medyan mutlak hata, kalibrasyon (%68'lik aralık
  gerçek saati yaklaşık %68 oranında içeriyor mu?).
- Şans baz çizgileri: rastgele saat, çoğunluk gündüz/gece sınıfı, enleme göre
  değişen yükselen burç oranları.

### 1.5 Teknik altyapı

- **Swiss Ephemeris lisansı — güven: yüksek.** İki seçenek var: GNU AGPL ya da
  ücretli Profesyonel Lisans (6 yıl için 700 CHF). AGPL seçilirse tüm proje AGPL
  uyumlu olmalı ve web uygulaması kullanıcılarına kaynak kodu sunulmalı (AGPL
  madde 13). Seçim, yazılım dağıtılmadan veya halka açık servis başlamadan önce
  yapılmalı. Node portu `sweph`: v2.10.1 ve sonrası AGPL-3.0, v2.10.0'a kadar
  GPL-2.0. [astro.com](https://www.astro.com/swisseph/swephinfo_e.htm),
  [fiyat](https://www.astro.com/swisseph/swephprice_e.htm),
  [sweph](https://github.com/timotejroiko/sweph)
- **`sweph` tarayıcıda çalışmaz — güven: yüksek.** Native N-API eklentisi;
  tarayıcıda hesap için WASM portu veya başka kütüphane gerekir.
- **astronomy-engine — güven: yüksek.** MIT lisanslı, bağımlılığı yok, son sürüm
  2.1.19 (Aralık 2023). Yıldız zamanı (GAST), eğiklik ve koordinat dönüşümleri
  var; **yükselen, MC veya ev hesabı yok**, bunları biz yazmalıyız.
  [npm](https://npmjs.com/package/astronomy-engine)
- **Kutup bölgesi — güven: orta.** Kutup dairelerinin ötesinde Placidus/Koch
  evleri bazen hesaplanamaz; Swiss Ephemeris bu durumda Porphyry'ye geçer ve uyarı
  verir. Bizim modülümüz de aynısını yapmalı.
- **Tarihsel saat dilimleri — güven: yüksek.** IANA tzdb'nin kendi
  yöneticilerine göre 1970 öncesi kayıtların çoğu güvenilmez kaynaklardan
  (çoğu zaman kaynak göstermeyen astroloji kitaplarından) geliyor. Standart saat
  öncesi dönem "yerel ortalama zaman" (LMT) ile modelleniyor ve tzdb'deki LMT
  değerleri sadece referans şehrin boylamında geçerli. Uygulama LMT'yi doğum
  yerinin kendi boylamından hesaplamalı ve 1970 öncesi dönüşümleri "belirsiz"
  diye işaretlemeli. [IANA](https://www.iana.org/time-zones/theory.html)
- **Astro-Databank lisansı — güven: yüksek.** Uygulama ya da web servisinde
  kullanım için ücretli abonelik gerekir (geri bağlantıyla yıllık 200 CHF ya da
  5 yıllık 800 CHF; geri bağlantısız yıllık 500 CHF ya da 5 yıllık 2.000 CHF).
  Abonelik bitince hak da biter. Araştırmacılar en az 1 yıllık abonelik alır ama
  süre bitince veriyi kullanmaya devam edebilir. Bu, tek seferlik bir test için
  uygun; ücretsiz uygulamaya gömmek için uygun değil.
  [ADB Licensing](https://www.astro.com/astro-databank/Help:Licensing)

---

## 2. Doğrulanmamış notlar (arama özetlerinden; kontrol edilmedi)

Bunlar faydalı ipuçları ama doğrulama aşamasından geçmedi. Koda dökülmeden önce
birincil kaynakla karşılaştırılmalı.

- **Augurine (ücretsiz web aracı):** 5–10 olay; dış gezegen transitleri
  ASC/DSC/MC/IC'ye, solar arc direksiyonları, progrese Ay ve profeksiyonlar.
  Tam tarihli olaylar daha ağır, sadece ay bilinen olaylar ay boyunca
  ortalanıyor, sadece yıl bilinenler sıralamaya katkı veriyor ama güvene
  vermiyor, birbirine yakın olaylar daha az bağımsız sayılıp ağırlığı düşürülüyor.
  En iyi aday, ilgisiz olay setleriyle elde edilen sonuçla ve şans sıfır
  hipoteziyle karşılaştırılıyor. Orb, ağırlık veya doğruluk rakamı yayımlanmıyor.
- **Kepler / Sirius (ticari):** Her olay türü için ayarlanabilir "AstroSignature"
  (açı kümesi + ağırlıklar). Sıralama yöntemi ve orblar belgelenmemiş; doğrulama
  yok.
- **Kerykeion (açık kaynak):** Klasik manuel akış: dış gezegen transitleri
  ASC/MC'ye aralığı daraltır, solar arc ve primer direksiyonlar inceltir, sonra
  kullanılmamış olaylarla doğrulanır (pratikteki train/holdout karşılığı).
  Tam gün tarihli olaylar, sadece ay bilinenlerden daha değerli.
- **KP yöntemi (Vedik):** Yöneten gezegenler (gün yöneticisi; Lagna burç, yıldız
  ve alt yöneticileri; Ay burç, yıldız ve alt yöneticileri) aktif Vimshottari
  dasha-bhukti-antara ile karşılaştırılıyor. Alt yönetici çok zamana duyarlı;
  birkaç dakika her şeyi kaydırıyor. Kaynaklar birden fazla saatin aynı olaylara
  uyabileceğini kabul ediyor; tanımlar kaynaktan kaynağa değişiyor.
- **Kunda / Pranapada (Vedik):** Kunda: Lagna boylamı × 81 Ay'dan veya Lagna'dan
  üçgen evlere ya da 7. eve düşmeli. Pranapada'nın kuralları metinden metne
  farklı. İkili (evet/hayır) kurallar; filtre olarak kodlanması kolay.
- **Trutine of Hermes / Animodar (Helenistik):** Doğum öncesi epok (gebelik
  ~259–284 gün önce) ve doğum öncesi syzygy kuralı. Olay gerektirmeyen,
  belirlenimci kurallar; bilinen saatlerle doğrudan test edilebilir. Uygulayıcılar
  bunları sadece doğrulayıcı olarak görüyor.
- **Terpstra testleri (1990–92):** Progresyon tabanlı bilgisayarlı
  rektifikasyon; Jack Chandu'nun 179 olayının 17'si en yüksek tepeye düştü ama
  tepe kayıtlı saatte değildi. 12 astroloğun rektifikasyonu birbirini tutmadı.
  Reagan için 15 saate yayılan 30'dan fazla rektifiye saat var. Rastgele veri de
  tepe üretti. Bu, "rastgele veri / permütasyon" sıfır hipotezinin şart olduğunu
  gösteriyor. [astrology-and-science.com](https://astrology-and-science.com/D-rese2.htm)
- **Carlson (1985) deney tasarımı:** Astrologlar NCGR üzerinden aday gösterildi
  ve tasarımı önceden adil kabul etti (arama özetinden; birincil metinde kontrol
  edilmedi). Eleştirmenler, deneklerin kendi kişilik profillerini de seçemediğini
  hatırlatıyor.
- **Narlikar ve ark. (2009, Current Science):** Vedik astrologlarla kör test
  (200 çocuk: akademik olarak parlak / özel eğitim). Astrologlar şans düzeyinde
  veya altında. Tam skorlar kontrol edilmedi.
- **Gauquelin "Mars etkisi":** En çok atıf alan pozitif bulgu; çok küçük ve
  tartışmalı (Ertel: Kendall tau ≈ 0,037). Doğum saati veri kalitesi sonucu
  doğrudan etkiliyor.
- **Türkiye yaz saati geçmişi (Wikipedia):** Ülke çapında yaz saati
  1940–1952, 1962–1965, 1973–1978 ve 1985–2016 arasında uygulandı; düzensiz
  değişiklikler oldu (ör. 2011'de üniversite sınavı için bir gün kaydırma).
  2016'dan beri tüm yıl UTC+3. tzdb'de Europe/Istanbul 1880'e kadar LMT +1:55:52,
  Ekim 1910'a kadar İstanbul Ortalama Zamanı +1:56:56 kullanıyor. 1940–1985
  geçişleri 2019'da gazete ve Resmî Gazete araştırmasıyla düzeltildi; yani
  kullanılan tzdata sürümü sonucu etkiler.
- **Rodden derecelendirmesi:** AA = doğum belgesi veya kaydı; A = kişinin veya
  ailesinin beyanı; B = biyografi; C = dikkat / belgesiz; DD = çelişkili kaynaklar;
  X = saatsiz tarih. Pek çok AA saati tam saate veya yarım saate yuvarlanmış;
  bu da dakika hatası testinin hassasiyetini sınırlıyor.
- **Open Gauquelin Database:** 25.872 kişi, 24.542'sinde saat; CSV olarak ücretsiz,
  Creative Commons. Ama çoğu kayıt resmî belgeye bağlanmamış (sadece 75'i
  belgeyle doğrulanmış) ve olay geçmişi yok. Baz oran çalışması için kullanılabilir.
- **Yükselen burç oranı enleme bağlı:** Kuzey enlemlerinde en sık yükselen burç,
  en nadir olandan ~1,8 kat sık çıkabiliyor. Baz oran 1/12 sanılmamalı, doğum
  yerinin enlemine göre hesaplanmalı.

---

## 3. Eksikler (araştırmanın cevaplayamadıkları)

- Transit, progresyon, solar arc ve primer direksiyonlar için **somut orb ve
  ağırlık değerleri**: ne ticari araçlar ne de açık kaynak projeler yayımlıyor.
  Bu yüzden uygulamadaki değerler bizim seçimimiz ve test öncesinde
  dondurulacak (bkz. `TEST_PLANI.md`).
- Vedik/KP yöntemlerinin kör testte Batı yöntemlerinden iyi olup olmadığı.
- NCGR, AFAN veya ISAR'ın düzenlediği rektifikasyon yarışmalarının sonuçları.
- Olay geçmişiyle birlikte, ücretsiz ve açık lisanslı, doğrulanmış doğum saati
  verisi.
- Türkiye için 1970 öncesi tzdb hatalarının büyüklüğü ve hangi tarihsel
  kaynakların tzdb'yi geçersiz kılması gerektiği.
- Geocoding (doğum yerinden koordinat bulma) için kaynak karşılaştırması.

---

## Uygulama için çıkarılan kararlar

1. **Tamamen tarayıcıda çalışan bir web uygulaması.** Doğum verisi hiçbir
   sunucuya gönderilmez.
2. **astronomy-engine (MIT).** AGPL yükümlülüğü yok. Yükselen, MC ve evleri
   kendimiz hesaplıyoruz ve geometrik testlerle doğruluyoruz.
3. **Çıktı bir olasılık dağılımı:** en olası saatler, güven aralıkları,
   gündüz/gece olasılığı, olay katkıları.
4. **Sıfır hipotezi zorunlu:** Her sonuç, aynı haritada rastgele olay
   tarihleriyle elde edilen sonuçlarla karşılaştırılır ve "destekleniyor /
   desteklenmiyor" diye etiketlenir.
5. **Kullanıcıya bilimsel durum açıkça söylenir.** Uygulama eğlence ve kendi
   kendini test etme aracı olarak sunulur.
6. **Olay → gösterge tablosu ve tüm orb/ağırlıklar veri dosyasında tutulur**
   ve test öncesinde dondurulur.
7. **Saat dilimi:** IANA tzdb (luxon) kullanılır, ama kullanılan UTC farkı
   kullanıcıya gösterilir ve elle değiştirilebilir. 1970 öncesi doğumlar için
   uyarı verilir.
