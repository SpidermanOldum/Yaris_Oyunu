# NİTRO ROTASI — V31

Görsel geliştirmeler için [GRAFIK_NOTLARI.md](GRAFIK_NOTLARI.md) dosyasına bakın.

3B yarış ve açık dünya oyunu.

V31 ile HDR görüntü hattı (HalfFloat sahne hedefi, doğrusal bloom, tek çözümleme geçişinde AO + SSGI-lite + SSR + TAA), AgX tone mapping, saat/havaya bağlı pozlama ve gece ışığı, su birikintili ıslak yol gölgelendirmesi, Poly Haven CC0 HDRI varyantları (gün/gün batımı/gece/bulutlu), dağ pusu ve yaprak ışığı, oyuncuyu izleyen gölgeler, KTX2/Basis sıkıştırılmış PBR dokuları, meshopt sıkıştırılmış GLB araçlar, tek çizim çağrılı duman/toz partikülleri ve hız çizgileri eklendi. Ayrıntılar için [GRAFIK_NOTLARI.md](GRAFIK_NOTLARI.md) dosyasına bakın.

V30 ile Zamana Karşı modu (kayıtlı hayalet araç, canlı fark ve G ile hayalet aç/kapat), drift puanı ve drift rekorları, gamepad desteği ve titreşim, araç özellik kartı (hız/hızlanma/tutuş), sonuç ekranında rekor rozetleri ve tur dökümü eklendi. Ayrıca lastik aşınması ve uyarı renkleri, mobil yatay menü yerleşimi iyileştirildi.

## Tarayıcıda oyna

[GitHub Pages](https://spidermanoldum.github.io/Yaris_Oyunu/)

Güncel, WebGL 2 destekli bir tarayıcı kullanın. Araç ve çevre modelleri
ile PBR dokuları depodaki `assets` klasöründen yüklenir.

## Pardus / Linux

Depoyu indirin veya klonlayın. Oyun klasöründeki terminalde

```sh
sh oyna.sh
```

komutunu çalıştırın ve http://127.0.0.1:8123/ adresini açın.
Python 3 veya Node.js gerekir. Sunucuyu Ctrl+C ile durdurabilirsiniz.
Dosyayı doğrudan açmak yerine yerel sunucuyu kullanın.

Windows için `OYNA.bat` kullanılabilir.
