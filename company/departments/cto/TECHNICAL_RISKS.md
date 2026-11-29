# Technical Risks & Mitigation Strategies

**Document Version:** 1.0.0  
**Status:** Approved  
**Author:** Chief Technology Officer (CTO)  
**Target System:** Contextual Desktop Application (`contextual`)  

---

## 1. Executive Summary

Contextual, yerel-öncelikli masaüstü mimarisi, yapay zeka entegrasyonu ve yoğun doküman işleme (PDF/Word rendering) bileşenlerini bir araya getiren bir sistemdir. Bu yapı doğası gereği hem geleneksel web/frontend risklerini hem de masaüstü işletim sistemi ve yapay zeka entegrasyon risklerini barındırır.

Bu dokümanda, projenin ölçeklenebilirliği, kararlılığı ve veri güvenliği açısından tespit edilen kritik teknik riskler, etki olasılıkları ve bunlara karşı uygulanacak önleyici/düzeltici (mitigation) stratejileri listelenmiştir.

---

## 2. Risk Değerlendirme Matrisi (Risk Matrix)

| Risk ID | Kategori | Risk Tanımı | Olasılık | Şiddet | Risk Skoru | Öncelik |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TR-01** | Performance | Büyük PDF/DOCX Dosyalarında Bellek Tüketimi (Canvas & DOM Sızıntısı) | Yüksek | Yüksek | **KRİTİK** | **P0** |
| **TR-02** | Concurrency | Senkron SQLite (`DatabaseSync`) Sebebiyle Main Thread Kilitlenmesi | Orta | Yüksek | **YÜKSEK** | **P1** |
| **TR-03** | AI Integration | AI Yanıt Gecikmesi, Hız Sınırları (Rate Limit) ve Şema Değişkenliği | Yüksek | Orta | **YÜKSEK** | **P1** |
| **TR-04** | Security | Hassas API Anahtarlarının Veritabanında Açık Metin Saklanması | Orta | Yüksek | **YÜKSEK** | **P1** |
| **TR-05** | Compatibility | Çapraz Platform Dosya Yolları, İzinler ve Karakter Kodlaması | Orta | Orta | **ORTA** | **P2** |
| **TR-06** | Data Integrity | Anormal Kapanmalarda SQLite Bozulması ve Okuma İlerlemesi Kaybı | Düşük | Yüksek | **ORTA** | **P2** |
| **TR-07** | Offline/Network | Ağ Kesintilerinde Kullanıcı Deneyimi ve Çevrimdışı Çalışabilirlik | Orta | Düşük | **DÜŞÜK** | **P3** |

---

## 3. Detaylı Risk Analizleri ve Azaltma Stratejileri

---

### TR-01: Büyük PDF/DOCX Dosyalarında Bellek Tüketimi (Canvas & DOM Sızıntısı)

* **Açıklama:**
  Kullanıcı yüzlerce sayfalık bir kitabı (örneğin 500+ sayfa akademik PDF veya Word dokümanı) açıp okuduğunda, her sayfa için oluşturulan HTML5 Canvas nesneleri ve PDF.js text layer DOM düğümleri serbest bırakılmazsa renderer sürecinin RAM tüketimi hızla birkaç gigabayta ulaşabilir ve uygulamanın çökmesine (Out of Memory - OOM crash) yol açabilir.
* **Potansiyel Etki:**
  Renderer çökmesi (beyaz ekran hatası), donma, okuyucu akıcılığının kaybolması, kötü kullanıcı deneyimi.
* **Mitigation Stratejisi:**
  1. **Virtual Windowing / Sayfa Sanallaştırma:** Sadece aktif viewport içinde ve hemen öncesi/sonrasındaki sayfalar (örneğin `activePage ± 2`) DOM'da render edilmeli; ekrandan çıkan sayfaların canvas'ları `canvas.width = 0; canvas.height = 0` yapılarak V8 garbage collector'a teslim edilmelidir.
  2. **PDF.js Cleanup API:** Sayfa unmount edildiğinde `page.cleanup()` ve `renderTask.cancel()` çağrıları eksiksiz yürütülmelidir.
  3. **DOCX Sanallaştırma:** Uzun Word belgelerinde tüm paragraflar aynı anda DOM'a basılmamalı, sanal liste (`virtualized list`) yaklaşımıyla görünür elemanlar render edilmelidir.

---

### TR-02: Senkron SQLite (`DatabaseSync`) Sebebiyle Main Thread Kilitlenmesi

* **Açıklama:**
  Node 22'nin yerleşik `DatabaseSync` modülü senkron çalışır. Büyük kütüphanelerde (binlerce kelime veya geniş doküman içerikleri) yapılacak ağır bir SQL sorgusu (örneğin karmaşık LIKE veya regex arama), sorgu bitene kadar Electron main process event loop'unu bloke eder. Bu süreçte IPC yanıt veremez ve pencere kullanıcıya "Yanıt Vermiyor" (Application Not Responding - ANR) şeklinde yansıyabilir.
* **Potansiyel Etki:**
  Masaüstü penceresinin donması, ses oynatımının veya hover pop-up'larının gecikmesi.
* **Mitigation Stratejisi:**
  1. **İndeksleme Disiplini:** Veritabanındaki tüm arama ve yabancı anahtar (foreign key) sütunları indekslenmiştir (`idx_vocabulary_lemma`, `idx_vocabulary_status`, `idx_documents_last_opened`). İndekssiz Full Table Scan sorgularına asla izin verilmez.
  2. **WAL (Write-Ahead Logging) Modu:** `PRAGMA journal_mode = WAL;` ile okuma ve yazma kilitleri ayrılmıştır; okumalar yazmaları engellemez.
  3. **Limit ve Sayfalama (Pagination):** Kelime ve doküman listelerinde her zaman `LIMIT` ve `OFFSET` kullanılmalıdır (tek seferde maksimum 50-100 kayıt).
  4. **Gelecek Genişletme:** Ağır analitik veya FTS aramaları gerektiğinde işlemler bir Node `Worker` thread içerisine delege edilebilir.

---

### TR-03: AI Yanıt Gecikmesi, Hız Sınırları (Rate Limit) ve Şema Değişkenliği

* **Açıklama:**
  Kullanıcı sayfada fareyi hızlıca hareket ettirirken onlarca kelimenin üzerine gelebilir. Her hover için harici API çağrısı tetiklenirse hız sınırları (Rate Limit / 429 Too Many Requests) aşılabilir, API maliyetleri fırlar ve dönen yanıtların sıralaması karışabilir. Ayrıca harici LLM'ler her zaman beklenen JSON formatını eksiksiz dönmeyebilir.
* **Potansiyel Etki:**
  Hover kutusunda hatalar, yüksek gecikme (1-3 saniye bekleme), gereksiz API token harcaması.
* **Mitigation Stratejisi:**
  1. **Debounce & AbortController:** Fare hover hareketine 200ms debounce uygulanmıştır. Kullanıcı başka bir kelimeye geçtiğinde önceki bekleyen istek `AbortController.abort()` ile anında iptal edilir.
  2. **Bağlamsal Önbellek (Contextual Cache):** `cacheKey = MD5(word + sentence)` ile sorgular önbelleğe alınır. Bir kez çevrilen kelime için asla mükerrer API çağrısı yapılmaz.
  3. **Şema Normalizasyonu (`normalizeTranslationPayload`):** LLM'den gelen çıktılar sıkı bir normalizasyon fonksiyonundan geçirilir. Model `meaning` veya `definition` gibi alternatif anahtarlar dönse dahi sistem otomatik olarak bunları `contextual_meaning` ve `english_definition` alanlarına haritalar; JSON bozuksa güvenli fallback değerleri üretir (`AI_INVALID_RESPONSE` çökmesi önlenir).

---

### TR-04: Hassas API Anahtarlarının Veritabanında Açık Metin Saklanması

* **Açıklama:**
  Kullanıcının girdiği OpenAI/OpenRouter API anahtarı `contextual.db` SQLite dosyasında açık metin (plaintext) olarak saklandığı takdirde, cihazdaki zararlı yazılımlar veya veritabanı dosyasının yanlışlıkla paylaşılması durumunda API anahtarı çalınabilir.
* **Potansiyel Etki:**
  Kullanıcı kimlik bilgilerinin ifşası, yetkisiz API kullanımı ve maddi zarar.
* **Mitigation Stratejisi:**
  1. **`electron.safeStorage` Kullanımı (Sprint 3 Hedefi):** İşletim sisteminin yerel şifreleme altyapısı (macOS Keychain, Windows DPAPI, Linux Secret Service) kullanılarak API anahtarı şifrelenmelidir (`safeStorage.encryptString`).
  2. **Bellekte İzolasyon:** API anahtarı renderer sürecine ASLA IPC üzerinden açık halde gönderilmemelidir. Renderer sadece anahtarın var olup olmadığını (`hasApiKey: boolean`) veya masked halini (`sk-...abc`) bilmelidir.

---

### TR-05: Çapraz Platform Dosya Yolları, İzinler ve Karakter Kodlaması

* **Açıklama:**
  Windows ve macOS/Linux arasında dosya yolu ayracı (`\` vs `/`), büyük/küçük harf duyarlılığı (case sensitivity) ve dosya kilitleme (file locking) mekanizmaları farklıdır. Ayrıca dışa aktarılan CSV/Anki dosyalarında Türkçe ve özel karakterler Excel tarafından bozuk görüntülenebilir.
* **Potansiyel Etki:**
  Windows kullanıcılarında dokümanların açılamaması, dışa aktarılan kelime listelerinde Türkçe karakter bozukluğu (mojibake).
* **Mitigation Stratejisi:**
  1. **`node:path` Modülü:** Dosya yolları hiçbir zaman string birleştirme ile (`dir + '/' + file`) oluşturulmaz; her zaman `join`, `resolve`, `normalize` fonksiyonları kullanılır.
  2. **UTF-8 BOM Entegrasyonu:** Sprint 2'de hayata geçirilen CSV dışa aktarımında dosyanın başına `\uFEFF` (Byte Order Mark) eklenmiştir. Bu sayede Microsoft Excel dosyayı otomatik olarak UTF-8 olarak algılar ve Türkçe karakterleri (`ç`, `ğ`, `ı`, `ö`, `ş`, `ü`) kusursuz gösterir.
  3. **Salt Okunur Akış:** Orijinal dosyalar `fs.openSync(path, 'r')` ile salt okunur açılır; işletim sisteminin dosyayı kilitlemesi ve kullanıcının diğer programlarla dosyaya erişiminin engellenmesi önlenir.

---

### TR-06: Anormal Kapanmalarda SQLite Bozulması ve Veri Kaybı

* **Açıklama:**
  Uygulamanın elektrik kesintisi, işletim sistemi kapanması veya crash nedeniyle aniden sonlanması, o sırada kaydedilmekte olan okuma ilerlemesinin veya kelimelerin kaybolmasına veya SQLite dosyasının `corrupted` durumuna düşmesine neden olabilir.
* **Potansiyel Etki:**
  Kullanıcının okuma kaldığı yerin sıfırlanması, kelime defteri veri kaybı.
* **Mitigation Stratejisi:**
  1. **WAL & Synchronous Normal:** `PRAGMA synchronous = NORMAL;` ve `PRAGMA journal_mode = WAL;` konfigürasyonu veri tabanını ani çökmelere karşı korur.
  2. **Graceful Shutdown Hook:** `src/main/index.ts` içerisinde pencere kapatılma ve `before-quit` eventleri dinlenir; aktif veritabanı bağlantısı temiz bir şekilde kapatılmadan uygulama sürecinin sonlanmasına izin verilmez.
  3. **Atomic Writes:** Doküman ve kelime kayıtları atomic transaction'lar içinde commit edilir.

---

## 4. Teknik İzleme ve Acil Durum Protokolü

1. **İstemci Hata Sınırları (Error Boundaries):**
   - React tarafında `ErrorBoundary.tsx` mevcuttur; beklenmedik bir arayüz çökmesinde tüm uygulamanın beyaz ekrana düşmesi engellenir ve kullanıcıya tek tıkla kurtarma butonu sunulur.
2. **IPC Hata İzolasyonu:**
   - Preload ve IPC katmanında tüm çağrılar `try/catch` blokları içinde `toIpcError` zarfına sarılır; main process asla yakalanmamış bir exception (uncaught exception) sebebiyle crash olmaz.
3. **Kendi Kendini Onarma (Self-Healing Architecture):**
   - Doküman metin içeriği SQLite tablosunda bulunamadığında sistem hata fırlatmaz; diskteki kaynak dosyayı tespit edip arka planda sessizce yeniden parse eder.
