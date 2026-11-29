# Architecture Decision Records (ADRs)

**Project:** Contextual (`contextual`)  
**Department:** Engineering / CTO Knowledge Base  
**Status:** Living Document  

Bu doküman, Contextual projesinde alınan temel mimari kararları, alternatifleri, gerekçeleri ve sonuçları (Architectural Decision Records - ADR) kayıt altına alır.

---

## ADR Dizini (Summary of Decisions)

- [ADR-001: Node.js 22 Built-in SQLite (`node:sqlite DatabaseSync`) Tercihi](#adr-001-nodejs-22-built-in-sqlite-nodesqlite-databasesync-tercihi)
- [ADR-002: Bağlam Anahtarlı (Context-Keyed) Kelime ve Önbellek Veri Modeli](#adr-002-bağlam-anahtarlı-context-keyed-kelime-ve-önbellek-veri-modeli)
- [ADR-003: Katı Preload İzolasyonu ve Sıfır Node Integration İlkesi](#adr-003-katı-preload-izolasyonu-ve-sıfır-node-integration-ilkesi)
- [ADR-004: Çift Motorlu Doküman Akış Mimarisi (`contextual-doc://` ve Mammoth)](#adr-004-çift-motorlu-doküman-akış-mimarisi-contextual-doc-ve-mammoth)
- [ADR-005: AI Çeviri Dayanıklılığı İçin Şema Normalizasyonu ve AbortController Havuzu](#adr-005-ai-çeviri-dayanıklılığı-için-şema-normalizasyonu-ve-abortcontroller-havuzu)
- [ADR-006: Web Speech API ile İstemci Taraflı Seslendirme (TTS)](#adr-006-web-speech-api-ile-istemci-taraflı-seslendirme-tts)
- [ADR-007: Kendini Onaran Doküman İçerik Çıkarımı (Self-Healing Extraction)](#adr-007-kendini-onaran-doküman-içerik-çıkarımı-self-healing-extraction)
- [ADR-008: UTF-8 BOM ve Anki Formatında Kelime Dışa Aktarımı](#adr-008-utf-8-bom-ve-anki-formatında-kelime-dışa-aktarımı)

---

### ADR-001: Node.js 22 Built-in SQLite (`node:sqlite DatabaseSync`) Tercihi

* **Tarih:** Sprint 1 Başlangıcı
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  Masaüstü uygulamamız yerel-öncelikli (local-first) çalıştığı için ilişkisel bir yerel veritabanına ihtiyaç duyuyordu. Seçenekler arasında `better-sqlite3`, `sqlite3` (node-gyp tabanlı) ve Node 22 ile yerleşik olarak gelen `node:sqlite` yer alıyordu.
* **Karar (Decision):**
  Node 22'nin yerleşik `node:sqlite` (`DatabaseSync`) modülü seçildi.
* **Gerekçe & Avantajlar:**
  1. **Sıfır Derleme Bağımlılığı (Zero Native Addon):** `better-sqlite3` gibi C++ modülleri, Electron sürümleri değiştikçe `electron-rebuild` gerektirir. macOS arm64/x64 universal build'lerinde ve Windows binary dağıtımında CI/CD aşamasında sıkça derleme hatalarına yol açar.
  2. **Yüksek Performans ve Basitlik:** Doğrudan Node çekirdeğine gömülü olduğu için ekstra npm paket boyutu getirmez. Senkron API'si transaction yönetimini basitleştirir.
* **Sonuçlar & Ödünler:**
  Senkron çalışması nedeniyle çok ağır sorgularda main thread'i bloke etme riski bulunur; bu durum WAL modu ve sıkı indeksleme disiplini ile hafifletilmiştir.

---

### ADR-002: Bağlam Anahtarlı (Context-Keyed) Kelime ve Önbellek Veri Modeli

* **Tarih:** Sprint 1
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  İngilizcede kelimelerin anlamları kullanıldıkları cümleye ve bağlama göre radikal şekilde değişir (örneğin *bank* kelimesi finansal kurum veya nehir kenarı olabilir). Geleneksel sözlükler sadece kelimeyi (lemma) anahtar alır.
* **Karar (Decision):**
  Hem çeviri önbelleği (`translation_cache`) hem de kelime defteri (`vocabulary_entries`), kelime ile birlikte cümlenin hash değerini (`context_hash = MD5(word + sentence)`) birincil/benzersiz anahtarın parçası olarak kullanacaktır.
* **Gerekçe & Avantajlar:**
  1. Aynı kelimenin farklı dokümanlarda veya farklı cümlelerdeki özel bağlamsal anlamı korunur.
  2. Kullanıcı kelime defterini incelerken kelimeyi tam olarak hangi bağlamda öğrendiğini orijinal cümlesiyle görür.
* **Sonuçlar & Ödünler:**
  Aynı kelime için farklı cümlelerde birden fazla kayıt oluşabilir; ancak bu `word_occurrences` tablosuyla ilişkilendirilerek zenginleştirici bir pedagojik avantaja dönüştürülmüştür.

---

### ADR-003: Katı Preload İzolasyonu ve Sıfır Node Integration İlkesi

* **Tarih:** Sprint 1
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  Kullanıcılar sisteme harici, kaynağı belirsiz PDF veya Word dosyaları yüklemektedir. Bu dokümanlar kötü niyetli script veya exploit barındırabilir.
* **Karar (Decision):**
  Renderer sürecinde `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` kesin kuraldır. Renderer'a yalnızca `contextBridge.exposeInMainWorld` ile dondurulmuş (frozen) `window.contextual` API'si sunulacaktır.
* **Gerekçe & Avantajlar:**
  1. Renderer üzerinden keyfi dosya okuma/yazma, shell komutu çalıştırma veya veritabanına doğrudan SQL gönderme imkanı tamamen ortadan kaldırılmıştır.
  2. Tüm IPC çağrıları main process tarafında yetkili pencere kontrolü (`isTrustedEvent`) ve `Zod` şemalarıyla süzülür.
* **Sonuçlar & Ödünler:**
  Renderer doğrudan dosya yoluyla çalışamaz; dokümanlar özel sanal protokoller (`contextual-doc://`) üzerinden akıtılmalıdır.

---

### ADR-004: Çift Motorlu Doküman Akış Mimarisi (`contextual-doc://` ve Mammoth)

* **Tarih:** Sprint 1
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  Kullanıcılar hem PDF (sayfa bazlı, sabit mizanpaj) hem de Word (`.docx`, akışkan ve anlamsal mizanpaj) belgelerini aynı akıcılıkla okumak istemektedir.
* **Karar (Decision):**
  - **PDF Dokümanları İçin:** PDF.js motoru ve özel `contextual-doc://document/<id>` protokolü kullanıldı. Dosya doğrudan diskten chunk'lar halinde akıtılır.
  - **Word Dokümanları İçin:** Main process'te `Mammoth` ile temiz metin/paragraf çıkarımı yapılıp SQLite'ta önbelleklenir ve renderer'da interaktif `DocxDocumentView` ile gösterilir.
* **Gerekçe & Avantajlar:**
  PDF'in görsel hassasiyeti ile Word'ün metin esnekliği tek çatı altında optimize edilmiş motorlarla karşılanmıştır.

---

### ADR-005: AI Çeviri Dayanıklılığı İçin Şema Normalizasyonu ve AbortController Havuzu

* **Tarih:** Sprint 1
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  Kullanıcılar OpenAI, OpenRouter, Groq veya yerel Ollama/LM Studio gibi farklı sağlayıcıları bağlayabilmektedir. Küçük yerel modeller genellikle katı JSON şemalarına tam uymaz; alternatif anahtar isimleri dönebilir veya eksik alan bırakabilir. Ayrıca hızlı fare hareketleri (hover) ardışık onlarca istek doğurur.
* **Karar (Decision):**
  1. `AIService` bünyesinde her istek için bir `AbortController` tutulacak ve yeni hover geldiğinde bekleyen istek derhal `abort()` edilecektir.
  2. LLM çıktısı `normalizeTranslationPayload` fonksiyonundan geçirilerek alternatif anahtarlar (`meaning` -> `contextual_meaning`, `definition` -> `english_definition`) otomatik eşlenecektir.
* **Gerekçe & Avantajlar:**
  Gereksiz API maliyetleri önlenmiş, yanıt gecikmesi düşürülmüş ve model varyasyonlarına karşı %100 kırılmazlık (resilience) sağlanmıştır.

---

### ADR-006: Web Speech API ile İstemci Taraflı Seslendirme (TTS)

* **Tarih:** Sprint 2
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  Kelime öğrenme deneyiminde doğru telaffuz vazgeçilmez bir ihtiyaçtır. Bulut tabanlı TTS servisleri (Google/Azure/ElevenLabs) ek API anahtarı, ağ bağımlılığı, gecikme ve maliyet gerektirir.
* **Karar (Decision):**
  Tarayıcı/Chromium yerel `window.speechSynthesis` API'si tercih edilmiş ve `useSpeechSynthesis` özel React hook'u geliştirilmiştir.
* **Gerekçe & Avantajlar:**
  1. Sıfır ek API maliyeti ve sınırsız kullanım.
  2. Çevrimdışı (offline) çalışma yeteneği.
  3. Sistemde yüklü olan yüksek kaliteli en-US ve en-GB seslerin otomatik algılanması.

---

### ADR-007: Kendini Onaran Doküman İçerik Çıkarımı (Self-Healing Extraction)

* **Tarih:** Sprint 1 Düzeltmesi
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  Kütüphanede kayıtlı bir Word belgesinin SQLite `document_contents` tablosundaki verisi eksikse veya silinmişse, kullanıcı dokümanı açtığında `CONTENT_MISSING` hatası alıyordu.
* **Karar (Decision):**
  `DocumentService.getContent` metodunda self-healing mekanizması uygulandı: Eğer veritabanında içerik yoksa, sistem çökmeden diskteki `file_path` üzerinden Mammoth ile metni otomatik olarak yeniden çıkarır, veritabanına yazar ve kullanıcıya kesintisiz sunar.
* **Gerekçe & Avantajlar:**
  Kullanıcı hiçbir teknik hata ekranıyla karşılaşmaz; sistem veritabanı tutarsızlıklarını çalışma zamanında kendi kendine tamir eder.

---

### ADR-008: UTF-8 BOM ve Anki Formatında Kelime Dışa Aktarımı

* **Tarih:** Sprint 2
* **Durum:** Kabul Edildi (Accepted)
* **Bağlam (Context):**
  Kullanıcıların öğrendikleri kelimeleri Excel'de açmak veya Anki aralıklı tekrar (SRS) yazılımına aktarmak istemesi.
* **Karar (Decision):**
  - **CSV Export:** RFC 4180 uyumlu, `\uFEFF` UTF-8 BOM öneki ile kodlanmış format benimsendi.
  - **Anki Export:** `#separator:tab` ve `#html:true` başlıkları içeren, cümle içinde hedef kelimenin `<b>` ile vurgulandığı HTML zenginleştirilmiş TSV formatı geliştirildi.
* **Gerekçe & Avantajlar:**
  Farklı platformlarda (Windows Excel, Mac Numbers, Anki Masaüstü ve Mobil) karakter bozulması (mojibake) olmadan kusursuz içe aktarım sağlandı.
