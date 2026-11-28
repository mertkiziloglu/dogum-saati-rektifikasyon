# Değerlendirme raporu

- Veri: `positive-diluted.json` (bölüm: all, n=100)
- Model: v1, parmak izi `1437ffb9419269fb`, sıfır tekrar sayısı: 60
- Ortam: Node 24.22.0, ICU tzdata 2026c
- Tarih: 2026-11-28T00:56:57.981Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| **Gerçek saatin sıralama yüzdeliği (birincil ölçüt)** | **0.750** | **0.500 (tek yönlü p=<0.0001)** |
| ±60 dk içinde (ikincil) | 8/100 | beklenen 8.1 (kesin tek yönlü p=0.5634) |
| ±30 dk içinde | 6/100 | beklenen 4.1 (p=0.2261) |
| ±15 dk içinde | 5/100 | beklenen 2.1 (p=0.0568) |
| Ortalama mutlak hata (en olası saat) | 504 dk | rastgele: 477 dk · hep 12:00: 354 dk |
| Medyan mutlak hata | 515 dk | — |
| Yükselen burç doğru | 10/100 | beklenen 9.2, enleme göre (p=0.4359) |
| Gündüz/gece doğru | 53.0% | çoğunluk sınıfı: 56.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.086 | 0.081 |
| %50 aralığın kapsaması | 14.0% | hedef %50 (model koşullu) |
| %80 aralığın kapsaması | 50.0% | hedef %80 (model koşullu) |
| "Destekleniyor" denen vaka oranı | 4.0% | sinyal yoksa ≤%5 |

