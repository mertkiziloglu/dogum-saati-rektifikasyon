# Değerlendirme raporu

- Veri: `negative-control.json` (bölüm: all, n=100)
- Model: v2, parmak izi `38f5620912f1a6ea`, sıfır tekrar sayısı: 200
- Ortam: Node 24.22.0, ICU tzdata 2026c
- Tarih: 2026-11-28T18:58:18.987Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| **Gerçek saatin sıralama yüzdeliği (birincil ölçüt)** | **0.504** | **0.500 (tek yönlü p=0.4453)** |
| ±60 dk içinde (ikincil) | 9/100 | beklenen 8.0 (kesin tek yönlü p=0.4079) |
| ±30 dk içinde | 7/100 | beklenen 4.1 (p=0.1155) |
| ±15 dk içinde | 2/100 | beklenen 2.1 (p=0.6148) |
| Ortalama mutlak hata (en olası saat) | 533 dk | rastgele: 496 dk · hep 12:00: 383 dk |
| Medyan mutlak hata | 487 dk | — |
| Yükselen burç doğru | 10/100 | beklenen 8.9, enleme göre (p=0.3963) |
| Gündüz/gece doğru | 60.0% | çoğunluk sınıfı: 55.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.088 | 0.080 |
| %50 aralığın kapsaması | 5.0% | hedef %50 (model koşullu) |
| %80 aralığın kapsaması | 22.0% | hedef %80 (model koşullu) |
| "Destekleniyor" denen vaka oranı | 4.0% | sinyal yoksa ≤%5 |

