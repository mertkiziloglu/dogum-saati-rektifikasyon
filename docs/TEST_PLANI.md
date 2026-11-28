# Ön Kayıtlı Test Planı (model v1)

Bu belge, **gerçek kişilerle tek bir test bile yapılmadan önce** yazıldı ve
git'te `prereg-v1` etiketiyle donduruldu. Amaç, sonuçları gördükten sonra
yöntemi değiştirip kendimizi kandırmamak.

## 1. Neyi test ediyoruz?

**Hipotez (H1):** Uygulama, doğum saati belgeli kişilerde en olası saati gerçek
saatin ±60 dakikası içinde şanstan daha sık bulur.

**Sıfır hipotezi (H0):** İsabet oranı şans düzeyindedir. Mevcut kanıtlar
(Stellium 2026, Carlson 1985, Dean & Kelly 2003) H0'ı destekliyor; bkz.
`BILGI_TABANI.md`.

## 2. Dondurulan her şey

- `src/data/model.js`: tüm orb, ağırlık ve olay eşleştirmeleri;
  T = 0,5; 60 rastgele tekrar; α = 0,05.
- `src/engine/*.js`: hesap ve puanlama kodu.
- Bu dosyadaki ölçütler ve karar kuralları.

Değerlendirme betiği bu dosyaların SHA-256 parmak izini her raporun başına
yazar. Raporun parmak izi `prereg-v1` etiketindeki kodla eşleşmiyorsa, o rapor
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

- **±60 dakika isabeti.** En olası saatin gerçek saatin ±60 dk içinde olduğu
  kişi sayısı.
- Her kişinin şans olasılığı: aynı arama penceresinde rastgele bir saatin ±60 dk
  içine düşme oranı (tüm gün için ≈ 120/1440).
- **Test:** Poisson-binom dağılımı, normal yaklaşım, tek yönlü.
- **Karar:** p < 0,05 ise H0 reddedilir.

### İkincil ölçütler (sadece betimleyici, karar vermez)

| Ölçüt | Karşılaştırma |
|---|---|
| Ortalama ve medyan mutlak hata (dk) | Rastgele tahminin beklenen hatası, "hep 12:00" tahmini |
| ±15 ve ±30 dk isabeti | Aynı şans hesabı |
| Yükselen burç isabeti | O gün o enlemde rastgele saatin aynı burcu verme oranı (1/12 değil) |
| Gündüz/gece doğruluğu | Veri setindeki çoğunluk sınıfı |
| Gerçek saatin sıralama yüzdeliği | 0,5 |
| %50 ve %80 aralık kapsaması | %50 ve %80 |
| "Destekleniyor" denen vaka oranı | ~%5 (sinyal yoksa) |

## 5. Örneklem büyüklüğü

±60 dk isabetinde şans oranı yaklaşık %8,3.

| Gerçek isabet oranı | Gereken kişi sayısı (güç %80, α = 0,05, tek yönlü) |
|---|---|
| %20 (güçlü etki) | ≈ 45 |
| %12 (zayıf etki) | ≈ 325 |

**Hedef: en az 45 kişi.** 45'ten az kişiyle yapılan test sonuçsuz sayılır;
"etki yok" denmez, "yetersiz veri" denir.

## 6. Sonucun nasıl yorumlanacağı

- **p < 0,05:** Ayrıntılı rapor yayımlanır, kod ve veri toplama yöntemi
  açıklanır. Bağımsız tekrar istenir; tek bir test kanıt sayılmaz.
- **p ≥ 0,05 (45+ kişiyle):** Uygulama, saat bulmadaki başarısının şanstan
  ayırt edilemediğini açıkça yazar ve "eğlence / kendini test etme aracı"
  olarak sunulur.

Her iki durumda da sonuç gizlenmez.

## 7. Sentetik kontroller (yapıldı; kanıt değil, yazılım kontrolü)

`data/fixtures/` klasöründe, gerçek kişi içermeyen iki veri seti var:

- **Negatif kontrol (rastgele olaylar):** Motor şans düzeyinde kalmalı ve
  vakaların ~%5'inden azına "destekleniyor" demeli.
  - 100 vakada ±60 dk isabeti 8/100 (beklenen 8,0).
  - Sıralama yüzdeliği 0,485.
  - "Destekleniyor" oranı %3.
- **Pozitif kontrol (olaylar, gerçek haritada transit ve solar arc temaslarına
  denk gelen tarihlere yerleştirildi):** Motor sinyali yakalamalı.
  - Sıralama yüzdeliği 0,91 (şans 0,5).
  - ±15 dk isabeti 4/30 (beklenen 0,6).
  - Kare ve karşıtlık simetrisi yüzünden en olası saat çoğu zaman 6 veya 12
    saat ötede çıkıyor; bkz. `ALGORITMA.md` §8.

Güncel çıktılar için `reports/` klasörüne bakın.
