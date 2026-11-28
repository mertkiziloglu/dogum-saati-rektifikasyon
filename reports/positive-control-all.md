# Değerlendirme raporu

- Veri: `positive-control.json` (bölüm: all, n=30)
- Model: v1, parmak izi `ed5e388c38c46d96`, sıfır tekrar sayısı: 60
- Tarih: 2026-11-28T00:41:18.855Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| Ortalama mutlak hata (en olası saat) | 536 dk | rastgele: 500 dk · hep 12:00: 393 dk |
| Medyan mutlak hata | 487 dk | — |
| ±15 dk içinde | 4/30 | beklenen 0.6 (tek yönlü p=0.000) |
| ±30 dk içinde | 4/30 | beklenen 1.2 (p=0.016) |
| **±60 dk içinde (birincil ölçüt)** | **6/30** | **beklenen 2.3 (p=0.0152)** |
| Yükselen burç doğru | 6/30 | beklenen 2.9 (enleme göre) (p=0.052) |
| Gündüz/gece doğru | 46.7% | çoğunluk sınıfı: 50.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.152 | 0.078 |
| Gerçek saatin sıralama yüzdeliği | 0.913 | 0.500 |
| %50 aralığın kapsaması | 56.7% | hedef %50 |
| %80 aralığın kapsaması | 83.3% | hedef %80 |
| "Destekleniyor" denen vaka oranı | 10.0% | sinyal yoksa ~%5 |

