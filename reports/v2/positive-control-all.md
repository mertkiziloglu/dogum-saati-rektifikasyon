# Değerlendirme raporu

- Veri: `positive-control.json` (bölüm: all, n=100)
- Model: v2, parmak izi `38f5620912f1a6ea`, sıfır tekrar sayısı: 200
- Ortam: Node 24.22.0, ICU tzdata 2026c
- Tarih: 2026-11-28T19:10:44.693Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| **Gerçek saatin sıralama yüzdeliği (birincil ölçüt)** | **0.906** | **0.500 (tek yönlü p=<0.0001)** |
| ±60 dk içinde (ikincil) | 31/100 | beklenen 8.1 (kesin tek yönlü p=<0.0001) |
| ±30 dk içinde | 23/100 | beklenen 4.1 (p=<0.0001) |
| ±15 dk içinde | 23/100 | beklenen 2.1 (p=<0.0001) |
| Ortalama mutlak hata (en olası saat) | 391 dk | rastgele: 484 dk · hep 12:00: 368 dk |
| Medyan mutlak hata | 343 dk | — |
| Yükselen burç doğru | 29/100 | beklenen 9.3, enleme göre (p=<0.0001) |
| Gündüz/gece doğru | 59.0% | çoğunluk sınıfı: 50.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.141 | 0.081 |
| %50 aralığın kapsaması | 53.0% | hedef %50 (model koşullu) |
| %80 aralığın kapsaması | 81.0% | hedef %80 (model koşullu) |
| "Destekleniyor" denen vaka oranı | 7.0% | sinyal yoksa ≤%5 |

