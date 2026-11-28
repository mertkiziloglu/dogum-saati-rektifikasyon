# Değerlendirme raporu

- Veri: `negative-control.json` (bölüm: all, n=30)
- Model: v1, parmak izi `ed5e388c38c46d96`, sıfır tekrar sayısı: 60
- Tarih: 2026-11-28T00:42:35.499Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| Ortalama mutlak hata (en olası saat) | 551 dk | rastgele: 506 dk · hep 12:00: 408 dk |
| Medyan mutlak hata | 603 dk | — |
| ±15 dk içinde | 0/30 | beklenen 0.6 (tek yönlü p=0.925) |
| ±30 dk içinde | 0/30 | beklenen 1.2 (p=0.945) |
| **±60 dk içinde (birincil ölçüt)** | **1/30** | **beklenen 2.4 (p=0.9016)** |
| Yükselen burç doğru | 0/30 | beklenen 2.6 (enleme göre) (p=0.979) |
| Gündüz/gece doğru | 46.7% | çoğunluk sınıfı: 60.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.076 | 0.081 |
| Gerçek saatin sıralama yüzdeliği | 0.394 | 0.500 |
| %50 aralığın kapsaması | 0.0% | hedef %50 |
| %80 aralığın kapsaması | 3.3% | hedef %80 |
| "Destekleniyor" denen vaka oranı | 3.3% | sinyal yoksa ~%5 |

