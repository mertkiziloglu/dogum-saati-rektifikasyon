# Değerlendirme raporu

- Veri: `positive-diluted.json` (bölüm: all, n=100)
- Model: v2, parmak izi `38f5620912f1a6ea`, sıfır tekrar sayısı: 200
- Ortam: Node 24.22.0, ICU tzdata 2026c
- Tarih: 2026-11-28T19:04:26.186Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| **Gerçek saatin sıralama yüzdeliği (birincil ölçüt)** | **0.730** | **0.500 (tek yönlü p=<0.0001)** |
| ±60 dk içinde (ikincil) | 12/100 | beklenen 8.1 (kesin tek yönlü p=0.1079) |
| ±30 dk içinde | 8/100 | beklenen 4.1 (p=0.0529) |
| ±15 dk içinde | 6/100 | beklenen 2.1 (p=0.0178) |
| Ortalama mutlak hata (en olası saat) | 435 dk | rastgele: 477 dk · hep 12:00: 354 dk |
| Medyan mutlak hata | 349 dk | — |
| Yükselen burç doğru | 11/100 | beklenen 9.2, enleme göre (p=0.3090) |
| Gündüz/gece doğru | 51.0% | çoğunluk sınıfı: 56.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.086 | 0.081 |
| %50 aralığın kapsaması | 18.0% | hedef %50 (model koşullu) |
| %80 aralığın kapsaması | 47.0% | hedef %80 (model koşullu) |
| "Destekleniyor" denen vaka oranı | 6.0% | sinyal yoksa ≤%5 |

