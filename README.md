# Doğum Saati Rektifikasyonu

Hayattaki önemli olayların tarihlerinden doğum saatini tahmin etmeye çalışan,
**ücretsiz** ve **tamamen tarayıcıda çalışan** bir web uygulaması. Doğum
verileri hiçbir sunucuya gönderilmez.

**Canlı site:** https://mertkiziloglu.github.io/dogum-saati-rektifikasyon/

Benzer araçlardan farkı **dürüst olması**:

- **Tek saat değil, dağılım:** Uygulama tek bir saat söylemez. Bir olasılık
  dağılımı, en olası 3 saati, güven aralıklarını ve gündüz/gece olasılığını
  gösterir.
- **Rastgele tarihlerle sınama:** Her aday saatin puanı, aynı haritada
  **rastgele tarihli** olaylarla 200 kez tekrarlanan hesaba göre
  standartlaştırılır. Böylece "her olaya uyan" haritalar avantaj kazanmaz.
  Tek kişilik "rastgeleden güçlü mü?" kontrolünün neredeyse hiç ayırt edici
  olmadığı da kullanıcıya açıkça söylenir.
- **Test modu:** Doğum saatini bilenler aracı kendileri sınayabilir. Vakalar
  JSON olarak indirilip ön kayıtlı bir teste eklenebilir.

> **Bilimsel durum:** Doğrulayabildiğimiz tek bilgisayarlı rektifikasyon testi
> (Stellium, 2026; 63 kişi; hakemli değil) saati şanstan iyi bulamadı. Sadece
> gündüz/gece ayrımı (~%70) şansın üzerinde çıktı. Astrolojinin genel
> kontrollü testleri de (Carlson 1985, Dean & Kelly 2003) şans düzeyinde
> kaldı. Ayrıntılar: [`docs/BILGI_TABANI.md`](docs/BILGI_TABANI.md).

## Çalıştırma

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # birim testleri (geometri, saat dilimi, motor)
npm run build      # dist/ klasörüne statik site
```

`dist/` klasörü herhangi bir statik hostingde (GitHub Pages, Netlify vb.)
yayınlanabilir; sunucu gerekmez.

## Belgeler

| Dosya | İçerik |
|---|---|
| [`docs/BILGI_TABANI.md`](docs/BILGI_TABANI.md) | Derin araştırmanın özeti: doğrulanmış bulgular, doğrulanmamış notlar, eksikler, kaynaklar |
| [`docs/ALGORITMA.md`](docs/ALGORITMA.md) | Hesap çekirdeği, puanlama, sıfır normalizasyonu, destek testi, kalibrasyon |
| [`docs/TEST_PLANI.md`](docs/TEST_PLANI.md) | Gerçek kişilerle yapılacak ön kayıtlı test planı (`prereg-v1` etiketiyle donduruldu) |
| [`reports/`](reports) | Sentetik kontrol raporları, sıcaklık kalibrasyonu, güç analizi |

## Kendi testinizi yapmak

1. Doğum saati **hastane kaydı veya doğum belgesiyle** belgeli kişileri bulun.
2. Uygulamada "Test modu"nu açın. Gerçek saati gizli alana girin, olayları
   gerçek saate bakmadan girin, hesaplayın.
3. "Vakayı JSON olarak indir" ile kaydı alın. Kayıtları
   `data/real/v1.json` dosyasında `{"people": [ ... ]}` biçiminde toplayın.
   Bu klasör git'e girmez.
4. En az 30 (tercihen 45) kişi olunca:

```bash
node scripts/eval.mjs data/real/v1.json --split holdout
```

Ön kayıtlı v1 testi `prereg-v1` etiketindeki kodla yapılır: önce
`node scripts/filter-v1.mjs data/real/v1.json data/real/v1-only.json` ile v2'de
eklenen para/borç olaylarını çıkarın, sonra etiketi ayrı bir klasöre alıp
değerlendirmeyi süzülmüş dosyayla çalıştırın. Rapordaki parmak izi etiketteki
kodla eşleşmelidir (bkz. `docs/TEST_PLANI.md` §8).

## Proje yapısı

```
src/engine/astro.js     gezegenler (astronomy-engine), ASC/MC, bütün burç evleri
src/engine/time.js      yerel saat ↔ UTC (IANA / sabit fark / LMT)
src/engine/rectify.js   aday ızgarası, puanlama, sıfır normalizasyonu, destek testi
src/data/model.js       orb, ağırlık ve olay eşleştirmeleri (v2; v1 = prereg-v1 etiketi)
src/data/cities.js      81 il merkezinin koordinatları
src/main.js, worker.js  arayüz (hesap Web Worker'da çalışır)
scripts/eval.mjs        bilinen saatlerle kör değerlendirme
scripts/make-fixtures.mjs        sentetik pozitif/negatif kontrol verisi
scripts/calibrate-temperature.mjs  sıcaklık kalibrasyonu (sadece sentetik veri)
scripts/power.mjs       birincil ölçütün güç analizi (sadece sentetik veri)
scripts/stats.mjs       kesin Poisson-binom ve sıralama testleri
scripts/filter-v1.mjs   gerçek veriyi v1 testi için süzer (v2 türlerini çıkarır)
```

## Lisans

MIT. Gezegen hesapları için kullanılan [astronomy-engine](https://github.com/cosinekitty/astronomy)
de MIT lisanslıdır. Swiss Ephemeris kullanılmadığı için AGPL yükümlülüğü yoktur.
Dünya haritası [Natural Earth](https://www.naturalearthdata.com/) 1:110m kara verisinden
(kamu malı) `scripts/build-land.mjs` ile üretildi (`src/data/land.js`).
