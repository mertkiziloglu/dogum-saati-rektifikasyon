# Değerlendirme raporu

- Veri: `positive-diluted.json` (bölüm: all, n=100)
- Model: v2, parmak izi `5140e86fb57ed46c`, sıfır tekrar sayısı: 60
- Ortam: Node 24.22.0, ICU tzdata 2026c
- Tarih: 2026-11-28T17:03:07.911Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| **Gerçek saatin sıralama yüzdeliği (birincil ölçüt)** | **0.727** | **0.500 (tek yönlü p=<0.0001)** |
| ±60 dk içinde (ikincil) | 10/100 | beklenen 8.1 (kesin tek yönlü p=0.2872) |
| ±30 dk içinde | 7/100 | beklenen 4.1 (p=0.1160) |
| ±15 dk içinde | 6/100 | beklenen 2.1 (p=0.0178) |
| Ortalama mutlak hata (en olası saat) | 438 dk | rastgele: 477 dk · hep 12:00: 354 dk |
| Medyan mutlak hata | 393 dk | — |
| Yükselen burç doğru | 9/100 | beklenen 9.2, enleme göre (p=0.5741) |
| Gündüz/gece doğru | 52.0% | çoğunluk sınıfı: 56.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.086 | 0.081 |
| %50 aralığın kapsaması | 14.0% | hedef %50 (model koşullu) |
| %80 aralığın kapsaması | 43.0% | hedef %80 (model koşullu) |
| "Destekleniyor" denen vaka oranı | 10.0% | sinyal yoksa ≤%5 |

