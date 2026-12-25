# Drei Häuser am Hang

Almanca mimari sunum. Cephe, mobilyalı kat kesitleri ve oda filmleri WebGL gerektirmeden çalışır.

- `npm ci` ve `npm run dev` ile http://127.0.0.1:5173/ adresinde çalışır.
- `npm run build` dağıtılabilir JS, CSS ve fontları assets altına yazar. Üretimde index.html, assets, media, data ve original.html birlikte tutulur.
- Yerel ölçüm için `/?stats` tarayıcı başlığında film oynatma istatistiklerini gösterir.

## Görüntüleme ve kaynaklar

### Pencere söveleri

Üç binanın dış çekimlerinde görünen açıklıkların köşeleri kamera hareketi boyunca izlenir. `data/window-trim.npz` içindeki `offsets[i]:offsets[i+1]` aralığı, ileri yöndeki i. kareye ait `profiles` satırlarını seçer. Her satırda sol üstten başlayarak saat yönünde dört köşenin piksel koordinatları, görünürlük, yaklaşık açıklık eni ve boyu (cm), saçak altında kalan üst kenarın görünen oranı, sol duvar maskesi ve kenar yumuşaklığı bulunur. 10 cm genişliğindeki söve, pencere doğramasıyla aynı koyu antrasit tonda işlenir. Işığa ve perspektife göre yüzey tonu değişir. Konumlar görüntüden tahmin edilmiştir. Bu işlem 3B proje dosyasını değiştirmez.

Tekrar üretim için 73844a5 sürümündeki iki ana filmi kullanın. Ara dizindeki kısa `walk-1080.mp4` yalnızca açılış ve kat filmlerinin girdisidir. Arşivdeki uzun filmin üzerine yazmayın.

```bash
root="$PWD"
stage=$(mktemp -d)
git archive 73844a5 media/film-forward.mp4 media/film-back.mp4 | tar -x -C "$stage"
uv run --with numpy scripts/window_trim.py "$stage/media" "$stage/new/media"
(
  cd "$stage/new" || exit 1
  mkdir -p media/rooms
  ffmpeg -v error -i media/walk-1080.mp4 -frames:v 1 -f image2pipe -c:v png - | magick png:- -quality 96 media/arrival.webp
  uv run --with scipy --with opencv-python-headless "$root/scripts/levels.py"
  uv run --with scipy --with opencv-python-headless "$root/scripts/opening.py"
)
```

### Ana tur

51 saniyelik film yalnız Mittelhaus 2. OG'yi gezer. Açılış uçuşundan sonra tek bir Kling 3.0 Omni ilk/son kare çekimi orijinal render'ın core 530. karesine, ön çatının ardındaki Mittelhaus çatı katına uçar (`media/masters/single-visit/raw/bridge-kling.mp4`). `scripts/bridge_master.py` çekimin sonunu orijinal çekimin hızına getirir ve son karesini core 530 ile hizalar; ikisi geçişsiz, düz kesmeyle birleşir. Oradan orijinal çekim gerçek teras kapısından salona girer. Orijinal çekim kapının önünde durup yeniden kalktığı ve kare kare titrediği için `scripts/retime_entry.py` film karelerini 44–241 arasında, optik akışla tek ve yumuşak bir harekete yeniden zamanlar (kare sayısı ve duraklar değişmez). Tasarımda olmayan kapı, geçit ya da cephe üretilmez. Salon `?tour=rooms`, mutfak `?tour=kitchen`, pencereden çıkış `?tour=exit`, sonbahar görünümü `?tour=street`, kışa yükseliş `?tour=snow` ile açılır. İleri ve geri dosyalarda 1280 × 720 çözünürlükte 1231 kare vardır. `npm run test:story` iki yönü, girişin her karesini ve bağlantı noktalarını denetler.

```sh
python3 scripts/single-visit.py .local-edits/ref6 /tmp/single-visit
cp /tmp/single-visit/{film-forward.mp4,film-back.mp4,main-start.webp,main-arrival.webp} media/
```

Kaynaklar yerel `.local-edits/ref6` klasöründedir (önceki 96 saniyelik kurgunun parçaları).

### Renkli planlar

Grundrisse ve Räume içindeki kuşbakışı planlar (`media/source/house-0..2.webp`) renklidir. Higgsfield Nano Banana 3 gri plan render'larını renklendirdi (`media/masters/plans`). `scripts/plan_colour.py` render'ı özgün gri plana hizalar ve yalnız rengini alır. Duvar, kapı ve mobilyaların yeri özgün plandan gelir. Özgün gri planlar 3f77dc7 sürümündedir.

### 360° odalar

Mittelhaus Whg. 02'nin salon, yemek, mutfak ve yatak odası 360° görünümle açılır (Räume → **360°**, ya da `&view=360`). Fare, parmak veya ok tuşlarıyla çevrilir; tekerlek ve iki parmak yakınlaştırır. Görüntüleyici `src/pano.js` içindeki küçük bir WebGL gölgelendiricidir.

1. `iç.zip` içindeki `iç.max` dosyasını `interior.max` olarak açın ve Codex içe aktarıcısını (`io_scene_max`) yanına koyun. `blender -b -P scripts/pano/import_mittelhaus.py` Mittelhaus katını `mittelhaus.blend` olarak kaydeder.
2. `blender -b mittelhaus.blend -P scripts/pano/render_pano.py -- 3072 96 12-living,12-dining,12-kitchen,12-bed` yüzeylere malzeme atar (meşe parke, sıva, perde, kumaş, doğrama) ve eşdikdörtgen panoramaları render eder. Kat dilimi tavanı içermediği için duvar üstüne bir tavan düzlemi eklenir.
3. Higgsfield Nano Banana 3 her panoramayı oda filmlerinin renkleriyle renklendirir. `scripts/pano_colour.py` sonucu render'a hizalar ve `media/pano/*.webp` olarak 4096 × 2048 yazar. Renklendirme bir nesneyi değiştirirse `--blend` ile ışık render'dan alınır.

### Oda ölçüleri

Oda filmlerinde sağ üstte yaklaşık oda ölçüleri gösterilir. Değerler `media/source/house-*.webp` kuşbakışı projeksiyonundaki duvarlardan `scripts/room_dims.py` ile ölçülür ve `data/room-dims.json` içinde tutulur. Ölçek yatak ve klozet gibi standart mobilyalardan tahmin edilmiştir. Kapı boşlukları kapatılarak oda alanı bulunur. Açık mutfaklı salonlar tek alan olarak gösterilir. İki daire elle düzeltildi. Değerler bağlayıcı plan ölçüsü değildir.

### Önceki ana kurgu ve iç mekânlar (f740532)

Aşağıdaki eski kurgu betiklerini önceki sürümün ayrı bir kopyasında çalıştırın.

Ana film 90,5 saniyedir. `?tour=entry` ile 39,5. saniyeden başlayarak Mittelhaus 2. OG’ye geçişi izleyebilirsiniz. Kamera ilk daireden çıkar, orta binanın geniş penceresine yaklaşır ve 49,5. saniyede salona ulaşır. Daire 02’nin tip planı temsilidir. Yemek alanı, mutfak (`?tour=kitchen`) ve yatak odasından sonra kamera 65. saniyede açık pencereye yönelir (`?tour=exit`). Plan 27’de yatak odasından geniş bir terasa çıkış görünmediği için bu sahne kaldırıldı. `?tour=street` ile açılan bölümde kamera 78,75–87,05 saniyeleri arasında caddeyi ve çevreyi havadan izler, ardından evlere döner. Dışarıdan ve içeriden görülen çevre ile uçuş yolu temsilidir. İleri ve geri oynatma için iki ayrı 1080p 60 fps dosya kullanılır. `npm run test:story` her iki yöndeki 5.431 kareyi karşılaştırır.

44,5–49,5 ve 65–78,75 saniye aralıklarındaki yeni uçuşları üretmek için proje kökünde aşağıdaki komutları çalıştırın. Üç Kling 3.0 Omni Pro çekimi ve iki giriş çekiminin ortak ara karesi `media/masters/mittelhaus` altındadır. Çekimler önceki filmin 2670, 2970, 3900 ve 4725 numaralı karelerine bağlanır. Kamera hızı pencere eşiğinde ve oda girişinde ayrı ayarlanır. Önceki filmin diğer bölümleri en yakın anahtar kare sınırlarından kopyalanır.

```bash
work=$(mktemp -d)
git archive 120b270 media/film-forward.mp4 media/film-back.mp4 | tar -x -C "$work"
uv run --with opencv-python-headless scripts/mittelhaus_flight.py "$work/media" media/masters/mittelhaus "$work/final"
```

### Önceki Mittelhaus kurgusu

Yukarıdaki söve hazırlığından sonra yedi Kling 3.0 Omni Pro kaydını (`clip0.mp4` ile `clip6.mp4` arası) içeren arşiv dizinini belirtin. Girişteki kamera yolu, öndeki terasa yönelmemesi için orta binanın cephesine göre yeniden hesaplanır. Son iki ana film `$stage/final` altına yazılır. Açılış ve kat videoları `$stage/new/media` içindedir. Girdiler değişirse yeni bir geçici dizin kullanın.

```bash
takes=/path/to/Mittelhaus-OG2/Kaynaklar
uv run --with opencv-python-headless --with scipy scripts/mittelhaus.py "$stage/new/media" "$takes" "$stage/final" "$stage/scratch"
uv run --with opencv-python-headless --with scipy scripts/night_windows.py "$stage/scratch"
```

### Mittelhaus salonu

Salondaki tablo ve gölgesi, pencere önünden başlayarak yemek alanına dönene kadar her iki oynatma yönünde temizlendi. Aynı işlem oda filmine de uygulanır. Ham girişler için e8ffde1 sürümünü kullanın.

```bash
work=$(mktemp -d)
git archive e8ffde1 media/film-forward.mp4 media/film-back.mp4 media/source/rooms/12-living.mp4 | tar -x -C "$work"
cp "$work/media/source/rooms/12-living.mp4" "$work/media/"
python3 scripts/restore_salon.py "$work/media" "$work/out"
PREVIEW_OUTPUT="$work/out" bash scripts/room-previews.sh "$work/out/12-living.mp4"
```

### Çevre filmleri

**Jahreszeit → Winter** veya `?season=winter` ile 90,5 saniyelik ana tur açılır. İki daireyi ve sokağa dönüşü ileri ve geri kaydırarak izleyebilirsiniz. Her yönde 2173 kare bulunur (1080p, 24 fps). İkinci dairenin 55–65. saniyeleri orijinal iç çekimdir. `node tests/winter.mjs` iki yönde kare eşleşmesini ve hareketi denetler.

Diğer seçeneklerde (`spring`, `summer`, `autumn`, `evening`) kısa çevre filminden sonra seçili dairenin gün ışığında çekilmiş oda videoları oynar. Eski `time=night` bağlantıları akşam filmine yönlendirir. Çevre ve komşu yapıların yerleşimi temsilidir.

Ana filmle açılan sayfada üst menü hep görünür. Sol alttan oynatmayı kontrol edin veya **Zu den Häusern** ile doğrudan seçime geçin. Soldaki küçük resimler mevsim önizlemelerini açar. Önizleme küçük resimden büyüyerek açılır. Seçilen mevsimden başlayarak beş film sırayla oynar ve bir sonraki film öncekini sola iterek gelir. Son film bitince önizleme küçük resmine geri küçülür ve ana film kaldığı yerden devam eder. Kapatmak için aynı resme, × düğmesine veya Esc tuşuna basın.

### Cephedeki kat seçimi

Kat sınırları ana filmin ilk karesinde çizildi ve `data/facade.json` içinde tutulur. Her bina, köşelerinde kat çizgilerinin yüksekliğini veren bir köşe zinciri olarak tanımlanır. Öndeki bina ve çatılar arkadakini örter. Son kare için `scripts/facade-arrival.npy` dönüşümü kullanılır. Bu dönüşüm iki kareyi kenar görüntüsü üzerinden eşleştirir. Sınırlar yalnız film ilk karede veya sonda dururken görünür. Kış turunda kat seçimi alttaki listeden yapılır.

```sh
uv run --with shapely --with numpy python scripts/facade_floors.py end=scripts/facade-arrival.npy > data/facade.json
```

**Grundrisse** görünümünde katın bütün daireleri kesik çizgi ve etiketle gösterilir. Seçili daire parlak çerçeveyle vurgulanır. Etikete tıklayınca o daire seçilir. Kat değişince plan yukarı veya aşağı kayarak yenilenir.

**Häuser** ekranında cepheden veya listeden seçilen kat doğrudan **Grundrisse** sekmesini açar. Yeşil çerçeve seçili daireyi tip plan üzerinde gösterir. Katlara özel ölçülü planlar mevcut değildir. Örneğin `?tour=finish&house=Mittelhaus&floor=2&unit=2&season=winter` seçimi geri yükler. Aynı adresi `tour=finish` olmadan açmak, kış ana turunu açar. Straßenhaus çatı katında yalnızca dış görünüm bulunur.

Kling 3.0 Omni Pro filmlerinin sunum kopyalarını ve kapaklarını oluşturmak için `bash scripts/season-films.sh /path/to/{spring,summer,autumn,winter,evening}.mp4` komutunu kullanın. Bu adım ffmpeg ile cwebp gerektirir. `npm run test:seasons` her filmin zamanlamasını, boyutlarını ve hareketini denetler.

### Önceki kurgular

`bash scripts/project-film.sh` 77,5 saniyelik ara kurguları oluşturur. 82 saniyelik ara çıktı için `bash scripts/garden_final.sh /path/to/masters media` çalıştırılır. Girdi olarak 3849ebe sürümündeki film-forward.mp4 ve film-back.mp4 kullanılır. Yaklaşık 7 GB geçici alan gerekir. `npm run test:story` iki yöndeki son kurguyu karşılaştırır.

88,5 saniyelik ara kurguyu üretmek için ca96f53 sürümünün media klasörünü ayrı bir dizine açın. Aşağıdaki komutlar proje kökünden çalıştırılır. Sokak çekimi için `media/masters/street-flight.mp4` kullanılır. Kamera yön değiştirirken yavaşlar. Oda işlemi videolarda nesneleri izleyerek yüzeyleri renklendirir ve Mittelhaus 1 yemek alanının tavanını tamamlar. Bu işlemler 3B modeli değiştirmez. Renkleri üst üste uygulamamak için başlangıç dosyalarını koruyun.

```bash
base=/path/to/ca96f53/media
uv run --with opencv-python-headless scripts/street_finish.py "$base" media
uv run --with opencv-python-headless scripts/room_finish.py "$base/source/rooms" media/source/rooms {01,02,03,13}-living-{0,1,2}.mp4 {11,12,14}-living.mp4 11-dining-{0,1,2}.mp4
bash scripts/room-previews.sh media/source/rooms/{01,02,03,11,12,13,14}-living*.mp4 media/source/rooms/11-dining-*.mp4
```

Açılışta film ilk karede durur. Oynatma düğmesine basılınca veya kaydırılınca başlar.

`media/source/rooms/` içindeki 49 çekim 1080p olarak sunulur. Gartenhaus’un 38 dosyasında kareler arası hareket ölçülerek zamanlama düzeltilir ve çift yönlü optik akış ile 24 fps kaynaklardan 60 fps çıktı alınır. Mittelhaus ve Straßenhaus 24 fps olarak korunur. 18 çekimde kat başına ayrı pencere görünümüyle toplam 85 dosya vardır. Zemin kat bahçeye, birinci kat dalların arasına, ikinci kat ağaç tepelerine ve uzak tepelere bakar. Bu görünümler HDR panoramadan üretilen temsili 1080p BT.709 SDR görüntülerdir. Her film bir kez oynar. Bir oda seçildiğinde tur oradan başlar ve son odada durur. Turdan çıkmak için “Tour beenden” seçilir. `&auto=0` veya hareket azaltma tercihinde otomatik ilerleme kapalıdır. Odalar arasında iki ayrı çekimin görüş açıları kamera dönüşüyle bağlanır. Banyo ve ek yatak odaları 3 saniye, Gartenhaus daire 3 yemek odası 5 saniye, diğer odalar 4 saniyedir. Kuşbakışı bölümler 2 saniyedir.

Kamera ve pencere işlemi 24 fps ara dosyaları ayrı bir klasöre yazar. Örneğin aşağıdaki komutlar yalnızca 3. dairenin üst kat salonlarını günceller. DAYLIGHT_LEVELS verilmezse üç kat da işlenir. Numaralar belirtilmezse tüm çekimler işlenir. Mittelhaus ve Straßenhaus ara dosyaları doğrudan kullanılabilir. Gartenhaus için ikinci adım zamanlamayı düzeltir ve salonlara renk ve tavan işlemi uygular.

```sh
DAYLIGHT_OUTPUT=/tmp/daylight DAYLIGHT_LEVELS=1,2 uv run --with opencv-python-headless python scripts/daylight.py /path/to/ic-max/repaired 15
uv run --with opencv-python-headless python scripts/garden_motion.py /tmp/daylight/rooms media/source/rooms 03-living-1.mp4 03-living-2.mp4
bash scripts/room-previews.sh media/source/rooms/03-living-[12].mp4
```

Her oda önizlemesi gösterileceği katın son videosundan 720×405 WebP olarak alınır. Kamera anahtarları (`tools/keys`), model videoları (`clips`), onaylı Higgsfield videoları (`higgsfield/approved`), 29. çekimin 96 karelik 1920×1080 gri derinlik maskesi (`higgsfield/29-matte.gray`, açık alan 255), [Gamrig 8K HDRI](https://polyhaven.com/a/gamrig) (kök dizinde `gamrig_8k.hdr`), `media/masters/garden-dining.mp4`, FFmpeg, cwebp ve C++17 gerekir. Kaynaklar yerel çalışma arşivindedir. Önceki birleşik iç çekimler, eski oda varyantları ve ters kurgu kaynağı Git geçmişinde `74c313e` sürümündedir.

Kamera hareketleri iç.max geometrisinden üretildi. Işık, malzeme ve küçük ayrıntılar görselleştirme amaçlıdır. Üç tip plan ve dokuz daire düzeni var. Kat ve daire numaraları doğrulanmış birebir eşleşmeler değildir. Çatı katında yalnızca dış çekim vardır.

- `/?tour=full` proje filmini, `/?tour=inside` mobilyalı kat kesitini, `/?tour=finish` kat seçimini açar.
- `/?house=Gartenhaus&floor=0&unit=3&room=living` salonu açar. Kuşbakışı için `&view=plan` ekleyin.
- `npm run test:rooms` her iki görünümdeki video dosyalarını ve kare sayılarını doğrular.

### Önceki filmler için arşiv notları

Aşağıdaki eski kurgu ve örnek oda çekimleri güncel turda oynatılmaz. Eski bölüm filmlerine gerek duyulursa `git show 7bc8a41:media/sections/tour.mp4 > media/sections/tour.mp4` ile geri alınabilir.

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

Özgün film ve kat görselleri ana depoya aittir. iç.zip arşivinden kumaş, sıva, kuvars ve parke haritaları alındı. interior-sofa.glb, iç.max sahnesinin 9259 grubundaki iki koltuk modülünün sadeleştirilmiş sırt, yastık ve oturum geometrisini içerir. Ayak ve baza yeniden modellendi. Yemek masası, sehpa ve sarkıt geometrisi iç.max dosyasından sadeleştirildi. Sehpa tablası yeniden oluşturuldu. Yerleşim ve kaplama seçimleri yaklaşıktır. Analiz sırasında 30 Corona kamera kaydı bulundu. Kamera hedefleri henüz kat ve daire numaralarına eşleştirilmedi. Kaynak arşiv ve düzenlenebilir sahne web dizinine eklenmemelidir. Arşivden gelen varlıkların yeniden dağıtım hakları yayın öncesi kontrol edilmelidir. Pencere manzaraları temsilidir. Gamrig 8K HDR kaynağı 1080p BT.709 videoya ton eşleme ile aktarılır. Yemek sandalyesi Blender’da modellendi ve walnut-chair.glb olarak dışa aktarıldı. Calacatta mermer dokusu daha önce Higgsfield ile üretilmiştir. GLB mobilyalar, ortam ve diğer yüzeyler için [Poly Haven](https://polyhaven.com/license) kaynakları kullanıldı.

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

## Mevsim geçişleri

Mevsim önizlemesi bir film bitince sıradakine kaydırmadan geçer. Filmlerin binaya yakın buluştuğu üç çiftte (ilkbahar→yaz, sonbahar→kış, kış→akşam) bir Kling ilk/son kare uçuşu oynar (`media/seasons/<a>-<b>.mp4`). Önceki film, yeni klip oynamaya başlayana kadar son karesinde durur. Diğer iki çift ve elle seçilen mevsimler doğrudan kesilir.

## Dachgeschoss

Straßenhaus DG artık tek daire olarak listelenir: Dachterrasse, Wohnbereich, Küche, Bad, Schlafzimmer. Klipler eski ilk daire çekiminden kesildi (`media/source/rooms/31-*`). Grundriss `media/kat-29.jpg`, kuşbakışı tur `scripts/overhead_tour.py` ile üretildi (`tour-3-1.mp4`).

## Grundrisse: önce daire

Kuşbakışı planda tıklanan alanlar odalar değil dairelerdir. Bir daireye (ya da soldaki listede, alttaki şeritte veya plan etiketinde) tıklamak doğrudan o dairenin salonunu açar; odalar ancak daire açıldıktan sonra alttaki şeritten seçilir.

## Häuser, kat kartı ve daire seçimi

Sayfa açılınca proje filmi kendiliğinden oynar; film sonuna kadar oynayınca Grundrisse açılır (navigasyondaki "Häuser" bu adımda durur). Häuser görünümünde mevsim küçük resimleri gizlidir. Cephede ya da kat listesinde bir kata tıklamak sağda bir kat kartı açar (küçük Grundriss, daireler ve yaklaşık alanları); "Zu diesem Geschoss" kata girer. Grundrisse'de bir daireye tıklamak onu seçer: diğerleri grileşir, sağ sütunda dairenin odaları ve ölçüleri görünür, "Wohnung betreten" daireye girer.

## 3D kat görünümü

`scripts/pano/turntable.py` bir katı Blender'da (Cycles) dollhouse olarak çevresinde döndürerek render eder ve her karede dairelerin plan sınırlarını ekran koordinatlarına izdüşürür (`flats.json`). `src/turntable.js` bu kareleri sürükleyerek döndürülen bir görünüm olarak Grundrisse'de "3D" seçeneğiyle gösterir; daireler tıklanabilir. Kareler `media/turn/<model>/` altına konduğunda `src/turntable.js` içindeki liste ile açılır.

## Außen / Innen

Site Häuser görünümünde açılır. "Außen" mevsim filmlerini (aradaki filme alınmış geçişlerle) sürekli dönen bir dış cephe filmi olarak oynatır; "Innen" her binadan bir daireyi dışarıdan tek çekimde girerek gösterir (`media/inside/`): Mittelhaus teras kapısından (proje filminin ilk 432 karesi), Straßenhaus balkon kapısından (`media/masters/garden-flight.mp4`). Gartenhaus için dışarıdan giren çekim henüz yok; sekme şimdilik Whg. 01 salonunun iç çekimini gösterir. Sağ üstteki mevsim menüsü kaldırıldı. Ekranlar arası her geçiş tarayıcı geçmişine eklenir; geri tuşu bir önceki ekrana döner.

## Yazı tipi, Katalog ve Kontakt

Ana turda Geist ve Source Serif 4 kullanılır. Katalogda Source Serif 4 başlıklar ve Geist tablolar, Kontakt formunda Geist kullanılır.

## 360° bütün odalarda

49 odanın tamamı 360° görünüme sahip. Mittelhaus Whg. 01–03 odaları önceden AI ile renklendirilmişti; Straßenhaus'un 12 odası `c kat.max` sahnesinden gerçek malzemeleriyle render edildi (aşağıdaki bölüm); geri kalanlar (Gartenhaus, Mittelhaus Whg. 04 ve Whg. 01 salonu) Blender'da iç.max modelinden render edilip renklerini modelle birebir hizalı renkli Grundriss'ten alır (`scripts/pano/plancolour.py`, `render_house_pano.py`, `houses.py`); AI ya da kredi kullanılmaz.

## Straßenhaus katı: `c kat.max`

Straßenhaus'un tip katı (Whg. 01 ve 02) mimarın `c kat.max` sahnesinden gelir: 360° görünümler, 3D kat, renkli Grundriss, kuşbakışı turlar ve 12 oda filmi. Mobilya, kumaş, mermer, perde ve lambalar sahnedeki Corona/V-Ray malzemelerinden çevrilir; AI kullanılmaz. Sahne yalnızca bu katı içerir, Dachgeschoss, Gartenhaus ve Mittelhaus değişmedi. Betikler `scripts/pano/ckat/` altındadır:

1. `blender -b --factory-startup -P import2.py -- "c kat.max" $PWD/scene` sahneyi, dokuları ve malzemeleri aktarır (`io_scene_max` gerekir). `blender -b scene.blend -P fix.py -- $PWD/fixed.blend` parke ölçeğini, cam geçirgenliğini, keskin kenarları düzeltir ve okunamayan iki sehpayı saklı ölçülerinden yeniden kurar (ölçüleri yaklaşıktır).
2. `queue.sh` panoramaları (3072 × 1536), üst planı (4096²), 36 dönüş karesini ve filmlerin her 4. karesini sırayla render eder; var olan kareleri atladığı için yarıda kalırsa yeniden başlatılabilir. Kameralar ve güneş yönleri `shots.py` içindedir.
3. `scripts/pano/tween.py KAREKLASÖRÜ ÇIKTI.mp4` ara kareleri optik akışla tamamlar ve 24 fps 1080p film yazar. Kata göre adlandırılan `-0/-1/-2` dosyaları aynı filmdir.
4. `scripts/overhead_tour.py` yeni `house-2.webp` ile `tour-2-1.mp4` ve `tour-2-2.mp4` dosyalarını üretir.

## Katalog ve iletişim

`?page=katalog` sayfasında üç binanın 10 daire tipi etkileşimli bir defterde sunulur. İçindekilerden bir daireye geçilebilir. Grundriss planı açar, Anfragen seçilen daireyi `?page=kontakt` formuna taşır. Katalog als PDF, tüm daireleri A4 baskı düzeninde açar. Oda ve alan verileri modelden türetilmiş yaklaşık değerlerdir. Stil dosyası `src/collection.css` içindedir.

`src/app.js` içinde CONTACT.email boşken form yalnızca ziyaretçinin talebini panoya kopyalar. Bir adres tanımlandığında mailto ile ziyaretçinin e-posta uygulamasında taslak açılır.

### Defterde etkileşimli görünümler

`src/book-gallery.js` açık sayfaya tek bir görüntüleyici bağlar. İçindekilerdeki üç tip kat için `media/turn` altındaki 36 açılı Blender dizileri, A–I tipi dairelerdeki 49 oda için `media/pano` altındaki küresel panoramalar kullanılır. J tipi çatı katında ve WebGL desteği olmayan cihazlarda mevcut oda videoları açılır. Görüntü üstünde sürükleme bakış açısını değiştirir, sayfa kenarlarında sürükleme sayfayı çevirir. PDF baskısı statiktir.
