# Değerlendirme raporu

- Veri: `negative-control.json` (bölüm: all, n=100)
- Model: v1, parmak izi `1437ffb9419269fb`, sıfır tekrar sayısı: 60
- Ortam: Node 24.22.0, ICU tzdata 2026c
- Tarih: 2026-11-28T00:59:51.806Z
- Not: SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. Gerçek kişi içermez.

| Ölçüt | Uygulama | Şans / basit tahmin |
|---|---|---|
| **Gerçek saatin sıralama yüzdeliği (birincil ölçüt)** | **0.479** | **0.500 (tek yönlü p=0.7709)** |
| ±60 dk içinde (ikincil) | 5/100 | beklenen 8.0 (kesin tek yönlü p=0.9100) |
| ±30 dk içinde | 4/100 | beklenen 4.1 (p=0.5877) |
| ±15 dk içinde | 1/100 | beklenen 2.1 (p=0.8762) |
| Ortalama mutlak hata (en olası saat) | 558 dk | rastgele: 496 dk · hep 12:00: 383 dk |
| Medyan mutlak hata | 495 dk | — |
| Yükselen burç doğru | 6/100 | beklenen 8.9, enleme göre (p=0.8889) |
| Gündüz/gece doğru | 54.0% | çoğunluk sınıfı: 55.0% |
| Gerçek saatin ±60 dk'sındaki olasılık | 0.082 | 0.080 |
| %50 aralığın kapsaması | 2.0% | hedef %50 (model koşullu) |
| %80 aralığın kapsaması | 16.0% | hedef %80 (model koşullu) |
| "Destekleniyor" denen vaka oranı | 6.0% | sinyal yoksa ≤%5 |

