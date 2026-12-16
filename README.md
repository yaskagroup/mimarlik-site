# Drei Häuser am Hang

Almanca mimari sunum. Cephe, mobilyalı kat kesitleri ve oda filmleri WebGL gerektirmeden çalışır.

- `npm ci` ve `npm run dev` ile http://127.0.0.1:5173/ adresinde çalışır.
- `npm run build` dağıtılabilir JS, CSS ve fontları assets altına yazar. Üretimde index.html, assets, media, data ve original.html birlikte tutulur.
- Yerel ölçüm için `/?stats` tarayıcı başlığında film oynatma istatistiklerini gösterir.

## Görüntüleme ve kaynaklar

Ana film 81,4 saniyelik bir zaman çizelgesinde ilerler. Tekerlekle, sürükleyerek veya ok tuşlarıyla iki yönde gezilebilir. İnce çizgi zaman konumunu seçer. Automatisch erkunden tüm turu oynatır. 39. saniyedeki açık pencere, Higgsfield çekimiyle köprüye ve giriş kapısına bağlanır. 46,85 ile 70. saniyeler arasında arşivdeki iç mekân çekimi izlenir. İkinci bağlantı çekimi üç evin ilk kadrajında biter. Cephe üzerindeki katlar data/floors.json verisiyle seçilir. Zur Auswahl ile doğrudan son kareye geçilebilir. Planda aşağı kaydırmak seçili katın filmini açar. Yukarı kaydırmak planı değiştirmez.

Ana sayfa beklerken ilk 34 kare aralığını 6,4 saniyede ileri geri izler. İlk kaydırma o anki kamera konumunu devralır. Hareket azaltma veya veri tasarrufu etkinse döngü başlamaz. Ana film değiştiğinde `uv run --with opencv-python-headless --with scipy scripts/opening.py` ile açılışı yenileyin. `src/motion.js` ve `scripts/opening.py` aynı zaman eğrisini kullanır.

`src/rooms.js` içindeki daire profilleri odaların sırasını, çekim açılarını ve kısa açıklamaları belirler. Pencere manzarası kat yüksekliğini temsili olarak gösterir. Görüntüler daireye özel ölçülmüş görüş açıları sunmaz. Salon varyantları için `uv run --with opencv-python-headless --with scipy scripts/outlooks.py garten mitte strasse`, ek mutfak ve banyo açıları için `sh scripts/angles.sh` çalıştırın. Bu işlem FFmpeg ve ImageMagick gerektirir. `npm run test:navigation` kat filmlerini, daire rotalarını ve kaydırma hesabını sınar.

`/?tour=full` baştan, `/?tour=terrace` terastan, `/?tour=inside` plandan, `/?tour=outlook` pencereden, `/?tour=entry` kamera dönüşünden, `/?tour=rooms` girişten, `/?tour=exit` son pencere çıkışından, `/?tour=floors` terastan cepheye dönüşten başlar. `/?tour=finish` son kareyi açar.

İkinci filmin ara kurgusunu yeniden üretmek için özgün videoyu aşağıdaki gibi Git arşivinden çıkarın. Boş bir çalışma dizinine Higgsfield kaynaklarını entry.mp4 ve return.mp4 olarak kopyalayın. Yaklaşık 17 GB geçici alan gerekir. `uv run --with scipy --with opencv-python-headless scripts/passage.py /path/to/work --archive /tmp/yaska-project.mp4 --join` iki yönde media/sections/tour dosyalarını üretir. Süreler değişirse src/timeline.js eşleşmesini güncelleyin. `npm run test:story` giriş, çıkış, ileri ve geri oynatmayı denetler. scripts/glazing.py kaynak filmin 980–994. karelerindeki sürgülü kapı profillerini ayrı takip eder. Kaynak değişirse bu koordinatları ve tests/story.mjs içindeki pencere denetimini güncelleyin. İlk masterın 2340. karesinden sonraki eski bahçe dönüşü gösterilmez. Sol kat seçicideki Blender görselleri için `bash scripts/render-sections.sh` kullanılır.

`media/timing.json` her çıktı karesini özgün filmin kare numarasına eşler. Kat ve oda seçimleri bu zamanı kullanır. `media/walk-1080.mp4`, `media/walk-1080-reverse.mp4`, `media/arrival.webp` ve zaman tablosunu birlikte güncelleyin. Yeniden üretmek için özgün filmle aynı kamera rotası ve kare sırasındaki 60 fps Full HD ara dosyası, FFmpeg ve yaklaşık 20 GB geçici disk alanı gerekir. Depo kökünde `uv run --with opencv-python-headless --with scipy scripts/reel.py /path/to/Sommer-1080-Master.mp4 --shots /path/to/Cine` ve ardından `npm run build` çalıştırın. Kaynak dosya değiştiğinde yanındaki .motion.npy önbelleğini yenileyin. Özgün 720p uygulama yalnızca original.html sayfasında korunur.

### Stüdyo çekimi ve son iki kamera hareketi

Katın döndüğü çekimde özgün stüdyo fonunu koruyun. Her iki oynatma yönü için `scripts/reel.py` çıktısını doğrudan kullanın. Bağlantı çekimlerini hazırlamak için boş bir dizinde `media/walk-1080.mp4` dosyasını `base.mp4`, ikinci ara kurguyu `base-tour.mp4` olarak saklayın. Cine klasöründeki `Zugang-Neu-1080.mp4` ve `Ausfahrt-Neu-1080.mp4` dosyalarını sırasıyla `shot0.mp4` ve `shot1.mp4` olarak aynı dizine kopyalayın. Kaynakları değiştirirseniz yeni bir çalışma dizini açın. Betik ara kareleri önbellekten okuyabilir.

```sh
work=/path/to/work
uv run --with scipy --with opencv-python-headless scripts/finish.py "$work"
cp "$work"/tour*.mp4 media/sections/
node scripts/covers.mjs
npm run build
npm test && npm run test:rooms && npm run test:story && npm run test:reel
```

Oda videolarını yeniden ürettikten sonra da `node scripts/covers.mjs` çalıştırın. Bu adım yeni girişin kısa sürümünü ve oda önizlemelerini üretir.

### İlk film

Cine dizinindeki dört Higgsfield çekimi 1920 × 1080 ve 24 fps olarak üretildi. Betik yinelenen kareleri ayıklar, referans karelerine hizalar ve çift yönlü optik akışla 60 fps zaman çizelgesine yerleştirir. Teras için move-2.mp4 ve key-372.png, key-578.png, plan için move-1.mp4 ve key-578.png, key-784.png, salon için move-0.mp4 ve key-1156.png, key-1310.png gerekir. Ausblick, proje filmindeki dönüşü izleyip key-2490.png üzerinden move-3.mp4 çekiminin son 42 karesini ters yönde kullanır. Çekimin ortasındaki çift görüntü kullanılmaz. Üretilen kareler mimari detaylarda farklılık içerebilir.

`scripts/lighting.py` mutfak dolaplarını, banyo girişindeki duvarı ve yatak başını kamera hareketi boyunca takip ederek parlamaları azaltır. Düzeltme ileri ve geri videolar kodlanmadan önce aynı karelere uygulanır. Maske koordinatları 512 × 288 referans görüntüsüne ve 60 fps hızındaki 3005 karelik kurguya aittir. Klipler veya süreler değişirse maske konumlarını ve testlerdeki örnekleri yeniden kontrol edin.

`npm run test:reel` ileri ve geri dosyalarının zamanlarını, çözünürlüklerini, birleşimlerini, mutfak dolabındaki parlaklık farkını ve koridordaki ışık değişimini sınar. Yerel önizlemede `?tour=outlook&stats` tarayıcı başlığında kare sayısını, atlanan kareleri ve tampon beklemelerini gösterir.

Filmin hareketli çatı katı planında oda üzerine geldiğinizde bölge aydınlanır. Tıklayın veya klavyeyle seçip Enter tuşuna basın. src/film-zones.js içindeki yaklaşık seçim sınırları data/room-camera.json kamera verisiyle kareye yansıtılır. Kamera verisini data/shots.json ve data/anchors.json üzerinden yeniden hesaplamak için `uv run --with opencv-python-headless --with scipy scripts/room_camera.py` çalıştırın.

| Bina        | Kat          | Kaynak                      | Daire   |
| ----------- | ------------ | --------------------------- | ------- |
| Gartenhaus  | 1. ve 2. OG  | [Plan 28](media/kat-28.jpg) | Katta 3 |
| Mittelhaus  | 1. ve 2. OG  | [Plan 27](media/kat-27.jpg) | Katta 4 |
| Straßenhaus | Dachgeschoss | [Plan 29](media/kat-29.jpg) | 1       |

Bu eşleştirme özgün assets/content-DS73GK9E.js içeriğine dayanıyor. Üç zemin kat ile Straßenhaus’un iki ara katı Entwurf olarak işaretlendi. Gartenhaus ve Mittelhaus zemin katları 28 ve 27 üzerinden uyarlandı. Straßenhaus’un üç katı iç.max kesitinden yorumlanan iki daireli bir düzen kullanıyor. Modellschnitt bina kesitini gösterir. Kat bazında dağılım doğrulanmadı. Üç perspektif görselinden yaklaşık geometri çıkarıldı. Ölçüler, mobilya, açıklıklar ve daire numaraları uygulama projesi olarak kullanılmamalıdır.

Grundrisse içinde katları sol taraftaki kesitlerden veya Etage menüsünden seçin. Küçük ekranlarda katlar alttadır. Oda üzerine gelince alan aydınlanır. Oda seçilince kesit hedefe doğru hareket eder ve kamera görüntüsü seçilen alanın merkezinden açılır. Hareket azaltma tercihi açıkken geçiş atlanır. Räume seçilen dairenin salonunu açar. Raumtour çatı katında kesintisiz kamera rotasını izler. Diğer katlarda tur, cepheden sonra antreye ve seçili dairenin planındaki odalara ilerler. Tur son odada durur. Balkon videosu yalnız planda balkon olan üst kat dairelerinde açılır. Zemin kattaki bahçe terasları için ilgili çekim bulunmadığından bunlar planda işaretlenir. Projektfilm genel tanıtıma döner. Ansicht ile diğer temsili videolara geçilir. Escape ile kata ve dış çekime dönülür. Çatı katında giriş için özgün filmden Zugang kesiti vardır. Diğer katlarda doğrulanmış kapı çekimi yoktur. `/?house=Gartenhaus&floor=2&unit=3&plan=1` kat görünümüne gider. `/?house=Gartenhaus&floor=2&unit=2&room=living&auto=1` örnek oda turunu başlatır.

src/plans.js bina, kat ve daire eşlemelerini içerir. src/sections.js mobilyalı görsellerin perspektifindeki oda ve kesit sınırlarını tanımlar. Plan 30 geçici Blender görselleştirmesidir. `npm test` kat eşlemelerini ve eski modeldeki kamera rotalarını denetler. `npm run test:rooms` 28 dairedeki oda eşlemelerini, kesitleri ve kullanılan örnek filmlerin formatını denetler. Benzer daireler aynı çekimleri paylaşır.

Özgün proje filmini `git show fd64a65:media/film.mp4 > /tmp/yaska-project.mp4` ile çıkarın. Oda çekimlerini yeniden oluşturmak için `uv run --with opencv-python-headless --with scipy scripts/rooms.py /tmp/yaska-project.mp4 --takes ../Yaska-Blender/Cine` çalıştırın. Cine dizinindeki altı Higgsfield kaynağı `room-{living,dining,kitchen,bed2,bath,balcony}.mp4` adlarıyla tutulur. Kaynaklar 1080p 24 fps, sunum dosyaları optik akışla 60 fps olarak hazırlanmıştır.

## Eski etkileşimli modelin kaynakları

`npm run test:models` yalnızca yerel mobilya arşivindeki `interior-sofa.glb` ve `walnut-chair.glb` dosyalarını denetler. Bu özel dosyalar video turunda kullanılmaz ve yayın paketine girmez.

Özgün film ve kat görselleri ana depoya aittir. iç.zip arşivinden kumaş, sıva, kuvars ve parke haritaları alındı. interior-sofa.glb, iç.max sahnesinin 9259 grubundaki iki koltuk modülünün sadeleştirilmiş sırt, yastık ve oturum geometrisini içerir. Ayak ve baza yeniden modellendi. Yemek masası, sehpa ve sarkıt geometrisi iç.max dosyasından sadeleştirildi. Sehpa tablası yeniden oluşturuldu. Yerleşim ve kaplama seçimleri yaklaşıktır. Analiz sırasında 30 Corona kamera kaydı bulundu. Kamera hedefleri henüz kat ve daire numaralarına eşleştirilmedi. Kaynak arşiv ve düzenlenebilir sahne web dizinine eklenmemelidir. Arşivden gelen varlıkların yeniden dağıtım hakları yayın öncesi kontrol edilmelidir. Tüm katların pencere manzarası Higgsfield ile üretilmiş temsili bir panoramadır (3840 × 1920). Ortam ışığı Gamrig HDR kaynağını kullanır. Yemek sandalyesi Blender’da modellendi ve walnut-chair.glb olarak dışa aktarıldı. Calacatta mermer dokusu daha önce Higgsfield ile üretilmiştir. GLB mobilyalar, ortam ve diğer yüzeyler için [Poly Haven](https://polyhaven.com/license) kaynakları kullanıldı.

- [american_walnut_veneer](https://polyhaven.com/a/american_walnut_veneer)
- [ceramic_vase_02](https://polyhaven.com/a/ceramic_vase_02)
- [denim_fabric](https://polyhaven.com/a/denim_fabric)
- [herringbone_parquet](https://polyhaven.com/a/herringbone_parquet)
- [Gamrig](https://polyhaven.com/a/gamrig)
- [concrete_pavers_02](https://polyhaven.com/a/concrete_pavers_02)
- [outdoor_table_chair_set_01](https://polyhaven.com/a/outdoor_table_chair_set_01)
- [leafy_grass](https://polyhaven.com/a/leafy_grass)
- [modern_arm_chair_01](https://polyhaven.com/a/modern_arm_chair_01)
- [modern_ceiling_lamp_01](https://polyhaven.com/a/modern_ceiling_lamp_01)
- [modern_coffee_table_02](https://polyhaven.com/a/modern_coffee_table_02)
- [modern_wooden_cabinet](https://polyhaven.com/a/modern_wooden_cabinet)
- [potted_plant_01](https://polyhaven.com/a/potted_plant_01)
- [potted_plant_04](https://polyhaven.com/a/potted_plant_04)
- [quatrefoil_jacquard_fabric](https://polyhaven.com/a/quatrefoil_jacquard_fabric)
- [tea_set_01](https://polyhaven.com/a/tea_set_01)
- [throw_pillows_01](https://polyhaven.com/a/throw_pillows_01)
- [vintage_electric_kettle](https://polyhaven.com/a/vintage_electric_kettle)
- [white_plaster_02](https://polyhaven.com/a/white_plaster_02)
