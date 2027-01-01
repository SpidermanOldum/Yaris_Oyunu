# V33 oynanış, kariyer, ses ve performans geliştirmeleri

- **Sürüş hissi & geri bildirim**: GT3 kadran içinde 6-LED RPM/redline vites uyarı ışıkları (`js/hud.js`), vites yükseltmede egzoz backfire alev patlaması ve turbo blow-off sesi (`js/nitrofx.js`, `js/audio.js`), ıslak asfaltta tekerlek arkası su sisi sıçraması (spray), geri sayımda doğru gazla **Mükemmel Kalkış (launch control)** ivme bonusu, hasar %45+ kaput dumanı / %78+ koyu duman + kıvılcım + tek far sönmesi (`js/game.js`).
- **Açık dünya canlı sistemler (`js/openworld-live.js`)**:
  - **Benzin istasyonu otomatik dolum & tamir noktası**: Kanopi altında yavaşlayınca yakıt, hasar ve lastik aşınması otomatik yenilenir.
  - **3B yol üstü GPS yön okları**: Aktif sprint hedefine, yakıt düşükse istasyona, yoksa en yakın yıldıza giden yüzen oklar (`N` tuşuyla aç/kapa).
  - **Polis kovalamaca modu**: Hız tuzaklarını 215+ km/sa ile geçince kırmızı-mavi çakarlı ve sirenli polis takibi başlar; 25 sn kaçışta `+500 CR`, yakalanmada `-100 CR`.
  - **6 keşif bölgesi + geliştirilmiş mini harita**: `Şehir Merkezi`, `Batı Banliyö`, `Alp Dağ Yolu`, `Zümrüt Göl`, `Drag Pisti`, `Toprak Ralli` etiketleri, keşif bonusu (`+150 CR`) ve tıklanabilir **Tam Harita / Yakın Takip** dönen radar (`B` tuşu).
- **Kariyer / Kredi (CR) & Canlı 3B Garaj (`js/garage.js`)**: Yarış, drift, yıldız, hız tuzağı, sprint, bölge keşfi ve polis kaçışından kredi kazanıp `localStorage`'a kaydetme; gövde boyası, nitro alev rengi ve far rengi anında canlı araçta değişir.
- **Fotoğraf Modu (`js/photomode.js`, `F` tuşu)**: Serbest orbit/zoom/WASD kamera, saat ve hava durumu kontrolü, FOV ayarı, arayüz gizleme (`H`) ve PNG indirme.
- **Ses geliştirmeleri (`js/audio.js`)**: Turbo blow-off / backfire, çakıl/toprak sesi, şehir içi hafif yankı (delay feedback), polis sireni, kalkış ve kredi sesleri.
- **Otomatik FPS & lamba bütçesi (`js/settings.js`, `js/quality-lighting.js`, `js/game.js`)**: Ayarlar panelinde `Otomatik FPS hedefi (Kapalı / 30 / 60)` ve `Dinamik sokak lambası (0 / 2 / 4 / 8)`.

# V32 grafik ve açık dünya geliştirmeleri

- **Hareket izi / hayalet sorunu çözüldü**: TAA ve hareket bulanıklığı varsayılan olarak kapatıldı (`js/screenfx.js`, `js/motionblur.js`, `js/game.js`, `js/settings.js`), eski `localStorage` kayıtları için otomatik tek seferlik geçiş eklendi. İsteğe bağlı açılırsa bile TAA kırpma kutusu sıkılaştırıldı (`lo..hi` overshoot kaldırıldı, hareket reddi güçlendirildi).
- **2B ekran kenarı hız çizgileri tamamen kaldırıldı**: `js/screenfx.js` son geçişindeki radyal `uSpeed` çizgileri silindi, `NR.speedFX` sıfırlandı.
- **Daha derin ve zengin gölgeler**: Yönlü güneş ışığı güçlendirildi (`3.45`), aşırı dolgu/ortam/SSGI dengelendi, gölge yumuşatma yarıçapı keskinleştirildi, AO derinliği artırıldı, araç temas gölgesi güçlendirildi, açık dünya gölge kamerası ±88 m'ye sıkılaştırıldı.
- **Gerçek gece ve şafak karanlığı**: Gece pozlama artışı tersine çevrildi (`1.06 → 0.86`), gece ay/yarıküre/ortam ışığı ve sis koyulaştırıldı, son geçişteki yapay gece gölge kaldırma azaltıldı. Şehir pencere ve mağaza vitrinleri `emissiveMap` ile gece kendiliğinden yanar.
- **Güçlü araç farları**: Çift dinamik SpotLight (135 m menzil, 1.42 decay), uzun çift loblu zemin aydınlatma havuzu ve hacimsel far huzme konileri eklendi (`js/carlights.js`). Trafik araçlarına da gece yol ışığı havuzu eklendi.
- **Etkili sokak lambaları**: PC'de aynı anda 8 yakın lamba SpotLight (165 yoğunluk, 40 m menzil, sıcak amber), TÜM lambalarda instanced zemin ışık havuzları ve yumuşak hacimsel ışık konileri (`js/quality-lighting.js`).
- **Onarılmış yol ağı ve 2.25× genişletilmiş harita**: Açık dünya `1800×1800 m`'den `2700×2700 m`'ye (`HALF = 1350`) büyütüldü. Tüm yollar tam düğüm koordinatlarına oturtuldu, Z-fighting yapan `ri % 5` yükseklik farkı kaldırıldı, kavşak tablaları, yaya geçitleri, yüksek kaldırımlar, batı banliyö bölgesi, genişletilmiş havaalanı (kontrol kulesi + 3 rampa) ve göl iskelesi eklendi (`js/openworld.js`, `js/road-realism.js`, `js/openfill.js`, `js/terrainfx.js`).
- **Yüksek kaliteli şehir binaları**: 128×128 bulanık tek cephe yerine 3 farklı 512×512 prosedürel mimari atlas (cam gökdelen, modern apartman, klasik tuğla apartman) — her birinin kendi `roughnessMap` ve gece yanan `emissiveMap` haritası var. Podyum, kademeli gökdelen çatıları, su depoları, antenler, cam korkuluklu balkonlar ve zemin kat mağaza vitrinleri/tenteleri (`js/citydetail.js`). Köy evleri ve çiftlik ahırlarına apartman balkonu/klima eklenmesi hatası düzeltildi.
- **Gelişmiş nitro efekti**: Yeni `js/nitrofx.js` ile tüm araçlara animasyonlu şok elmaslı plazma GLSL shader alevleri, egzoz arkası dinamik mavi-beyaz `PointLight`, parlak egzoz halesi, daha zengin parçacık izi (`js/effects.js`) ve akışkan animasyonlu HUD nitro barı (`css/style.css`, `css/pc.css`).

# V31 grafik geliştirmeleri (HDR işlem hattı + AgX + ıslak yol + HDRI + KTX2)

V30'un tüm oynanış ve görsel özellikleri korunur. Bu sürüm araştırma
raporundaki A, B ve C maddelerini uygular.

## A — Işık, ton, yüzey, gökyüzü

- **Zaman/havaya bağlı ışık**: pozlama `1.05..1.38` arasında gece/gündüz
  arasında değişir; bulutluluk dolguyu ve ortam ışığını azaltır; sis rengi
  gökyüzüyle eşleşir. Gece gökyüzü koyu lacivert, yıldızlı ve okunaklıdır.
- **AgX tone mapping**: doğrusal HDR üzerinde AgX (punchy varyant) —
  parlak noktalarda renk kayması azalır, gölgelerde sıkışma olmaz.
- **Islak/parlak yol** (`js/photo-surfaces.js`): prosedürel su birikintisi
  maskesi (`puddleMask`), ıslak zeminde albedo koyulaşması, birikintide
  roughness `0.065` / nemli asfaltta `0.42` çarpanı, normal haritası
  düzleştirme + yağmur halkaları (normal'e eklenen dalgalanma), SSR ve
  ortam yansıması.
- **Çoklu HDRI**: `assets/sky/{sunset,day,night,overcast}.hdr` (Poly Haven
  CC0). `environment.skyVariant` saat ve havaya göre seçilir; PMREM
  önbelleği `NR.Assets.envFor(key, renderer)` ile varyant başına bir kez
  üretilir; gök çemberi güneş hizası ve bulut için görünür kalır.
- **Gökyüzü/dağ/ağaç**: gökyüzünde katmanlı gradyan, güneş halesi/disk,
  ay, yıldızlar ve bulut katmanı; dağlarda pişmiş palet nötrleme + mesafe
  pusu (`NR.mountainAtmos`); ağaç yapraklarında geri ışık ve gökyüzü rim
  ışığı (`foliage()` onBeforeCompile; impostorlar dahil).
- **Bloom**: doğrusal HDR üzerinde, HalfFloat hedeflerde, çeyrek
  çözünürlükte ön filtre + iki ayrılmış 5 örnekli Gauss.

## B — Performans, gölge, sıkıştırma, VFX, boya

- **Tek sahne geçişi**: `copyFramebufferToTexture` yok; AO (≤8 örnek),
  SSGI-lite (5 örnek), SSR (ıslaklığa göre ölçekli ≤16 adım), TAA (3x3
  kırpma + geçmiş) ve isteğe bağlı hareket bulanıklığı tek çözümleme
  geçişinde birleştirilir. Telefon/düşük kademe doğrudan ACES çizer.
- **Gölgeler**: gölge kamerası oyuncuya ortalanır (pist ±90 m, açık dünya
  ±98 m); seçici `castShadow`.
- **KTX2/Basis**: 24 PBR dokusu ETC1S `.ktx2` (asfalt 4K dahil, 3072'ye
  ölçekli). `vendor/basis/basis_transcoder.*` ve `THREE.KTX2Loader`;
  kaynak JPG'ler kaldırıldı (102 MB → 21 MB). Araç GLB'leri meshopt
  (`EXT_meshopt_compression`) ile sıkıştırıldı.
- **VFX** (`js/smoke.js`): 192 örnekli tek çizim çağrılı `InstancedBufferGeometry`
  billboard havuzu; beyaz duman / koyu duman / toz modları, prosedürel
  gürültü, zemine yumuşak kesişim, yakın kamera solması. Hız çizgileri ve
  nitro hissi `js/screenfx.js` son geçişinde `uSpeed` ile çizilir.
- **Araç boyası**: clearcoat 1, clearcoatRoughness 0.055, metalness 0.86,
  normalScale 0.34; sabit envMap kaldırıldı — HDRI IBL ve PC'de küp
  yansıması kullanılır.

## C — İşlem hattı (WebGL2 eşdeğeri)

- WebGPU/TSL MRT `RenderPipeline` bu deponun derlemesiz klasik betik
  yapısına ve three r159 vendor dosyasına doğrudan eklenemediği için aynı
  hedefi veren **WebGL2 HDR RenderPipeline v2** tercih edildi:
  `HalfFloatType` sahne hedefi + `DepthTexture`, tek birleşik çözümleme
  geçişi (AO + SSGI-lite + SSR + TAA + hareket bulanıklığı), final
  geçişi (keskinleştirme, bloom, güneş ışınları, AgX, sRGB, renk
  düzenleme, gece kaldırma, hız çizgileri, vinyet, film taneciği).
- SSGI-lite masaüstünde açıktır; HDRI PMREM ortam yoklamaları statik IBL
  sağlar (ışık yoklaması/light probe eşdeğeri). Telefon kademesinde
  SSGI, SSR, TAA, hareket bulanıklığı ve bloom kapatılır.

## Kaynaklar

- [AgX](https://arxiv.org/abs/2305.02012) — Blender 4.0 renk yönetimi.
- [Poly Haven HDRIs](https://polyhaven.com/hdris) — CC0.
- [Basis Universal / KTX2](https://github.com/BinomialLLC/basis_universal) — Apache-2.0.
- [meshoptimizer gltf-transform](https://meshoptimizer.org/) — MIT.
- [three.js r159 WebGLRenderer](https://threejs.org/) — KTX2Loader, PMREMGenerator.

# V28 görsel geliştirmeleri

V25’in pist düzeni ve araç modelleri korunur. V27’deki yol ve cephe ayrıntıları da dahildir.

## V28

- Yakın ağaçlarda eğimli gövdeler, kökler, dallar ve kıvrımlı yaprak yüzeyleri.
- Ağaç tabanlarında zemine göre eğilen temas gölgeleri.
- Kayalarda yumuşatılmış yüzey normalleri, daha ayrıntılı kaya ve ekipman geometrisi.
- Şehir binalarında yuvarlatılmış köşeler ve açık dünyada daha düzgün yuvarlak yüzeyler.
- Lambalarda taban, bağlantı cıvataları, gövde, kol ve ışık yüzeyi.
- Gece yakındaki lambalardan zemine düşen ışık. Güneş ve gökyüzü renkleri zamanla yumuşak geçiş yapar.
- Araç modelleri ve araç malzemeleri değiştirilmedi.

## V27

## Uygulananlar

- Yol malzemesinde değişken tekerlek izleri, kenar tozu ve ıslaklığa bağlı pürüzlülük.
- Aşınmış şeritler ve yol onarım izleri, yol geometrisini izleyen yüzeyler üzerinde çizilir.
- Virajlara yaklaşırken yön levhaları ve metal taşıyıcılar.
- Arazi pistinde zemine oturan, katmanlı kumtaşı oluşumları.
- Şehir pistinde yola bakan cephelere vitrin, kapı, saçak ve farklı dükkân tabelaları.
- Yol işaretleri birleştirilmiş geometrilerle, kayalar ve levhalar örneklenmiş ağlarla çizilir.

## Araştırma

- [Three.js renk yönetimi](https://threejs.org/manual/pages/color-management.html) renk ve veri dokularının farklı işlenmesini açıklıyor.
- [Three.js gölgeler](https://threejs.org/manual/pages/shadows.html) gölge haritaları ve önceden hesaplanmış gölgelerin kullanımını ele alıyor.
- [Çöl yolu ortamı](https://shab42.artstation.com/projects/ZlYdBZ) çalışmasında yol kenarı aşınması, katmanlar ve lastik izleri kullanılıyor.
- [80 Level ortam çalışması](https://80.lv/articles/creating-a-roswell-gas-station-in-ue4-001agt-002mrs-004adk) spline ve decal kullanımını anlatıyor.
- [Bağımsız geliştiricinin AI iş akışı](https://www.meshy.ai/blog/solo-indie-dev-3d-platformer) referans, model, malzeme ve oyun içi ölçek kontrolünü örnekliyor. Bu kaynak araç sağlayıcısının vaka çalışmasıdır.

Yeni bir AI modeli veya dışarıdan yeni bir ücretli varlık kullanılmadı. Kumtaşı ve işaretler prosedürel üretildi.
