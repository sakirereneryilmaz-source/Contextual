# ACCEPTANCE CRITERIA — CONTEXTUAL

Bu doküman, Contextual platformundaki tüm temel modüller ve gelecek Sprint 3 özellikleri için detaylı kabul kriterlerini (Acceptance Criteria - Given/When/Then formatında) tanımlar.

---

## 1. Belge Yönetimi ve Okuyucu (Sprint 1 Tamamlanan)

### AC-DOC-01: Word (.docx) Dosyalarını Açma ve Görüntüleme
* **Given** kullanıcının elinde geçerli bir `.docx` dosyası olduğunda,
* **When** kullanıcı dosyayı dosya seçici ile seçtiğinde veya uygulama penceresine sürükleyip bıraktığında,
* **Then** belge `DocxDocumentView` bileşeninde stilleri, paragrafları ve başlıkları korunmuş şekilde hatasız render edilmelidir.

### AC-DOC-02: SQLite Eksik İçerik Kendi Kendini Onarma (Self-Healing)
* **Given** kütüphanede kayıtlı bir belgenin SQLite veritabanındaki `content` alanı boş veya bozuk olduğunda,
* **When** kullanıcı bu belgeyi açtığında,
* **Then** `getContent` IPC çağrısı diskteki dosya yolundan metni otomatik olarak yeniden ayıklamalı (re-extract), SQLite'ı güncellemeli ve kullanıcıya hata göstermeden belgeyi açmalıdır.

### AC-DOC-03: Eski .doc Formatı Bildirimi
* **Given** kullanıcı bir `.doc` (Word 97-2003) dosyası seçtiğinde,
* **When** dosya doğrulaması yapıldığında,
* **Then** kullanıcıya teknik bir hata kodu yerine "Lütfen bu dosyayı Word veya LibreOffice ile açıp .docx formatında kaydedin" şeklinde açık ve eyleme dönüştürülebilir bir bildirim gösterilmelidir.

### AC-DOC-04: Global Drag-and-Drop
* **Given** uygulama herhangi bir ekrandayken (Ana sayfa, Ayarlar veya Okuyucu),
* **When** kullanıcı masaüstünden bir `.pdf` veya `.docx` dosyasını pencere üzerine sürükleyip bıraktığında,
* **Then** dosya otomatik olarak kütüphaneye eklenmeli ve doğrudan okuyucu ekranında açılmalıdır.

---

## 2. Akıllı Bağlamsal Çeviri ve AI Entegrasyonu (Sprint 1 Tamamlanan)

### AC-AI-01: Bağlamsal Hover Popup
* **Given** kullanıcı bir PDF veya Word belgesini okurken,
* **When** fare imlecini bir kelimenin üzerine getirdiğinde (hover) veya kelimeye tıkladığında,
* **Then** 400ms içinde ilgili kelimenin geçtiği cümle analiz edilmeli, bağlamsal Türkçe anlamı, fonetik okunuşu ve kısa gramer/bağlam notu açılır pencerede gösterilmelidir.

### AC-AI-02: Esnek AI Yanıt Formatı Eşleme (Payload Normalization)
* **Given** AI sağlayıcısı standart anahtarlar yerine alternatif anahtarlar döndürdüğünde (`meaning` -> `contextual_meaning`, `definition` -> `english_definition`),
* **When** `normalizeTranslationPayload` fonksiyonu çalıştığında,
* **Then** veri eksikliği nedeniyle `AI_INVALID_RESPONSE` fırlatılmamalı, akıllı yedekler (fallbacks) ile arayüze geçerli bir nesne sunulmalıdır.

### AC-AI-03: Yerel LLM (Ollama/LM Studio) Esnekliği
* **Given** kullanıcı ayarlarında `localhost` veya `127.0.0.1` tabanlı bir URL tanımladığında,
* **When** AI bağlantı testi veya çeviri isteği yapıldığında,
* **Then** 8 karakterlik API anahtarı zorunluluğu uygulanmamalı ve model yanıtı hatasız işlenmelidir.

---

## 3. Kelime Dağarcığı, Dışa Aktarma ve Telaffuz (Sprint 2 Tamamlanan)

### AC-VOC-01: CSV Dışa Aktarımı (Excel Uyumlu)
* **Given** kullanıcının kelime defterinde kayıtlı kelimeler olduğunda,
* **When** "CSV Olarak İndir" butonuna basıldığında,
* **Then** dosya başında UTF-8 BOM (`\uFEFF`) bulunmalı; `Word`, `Translation`, `Context Sentence`, `Created At` sütunları RFC 4180 standartlarına göre virgül ve tırnak işaretleriyle kaçışlı (escaped) olmalıdır.

### AC-VOC-02: Anki Deck (.tsv) Dışa Aktarımı
* **Given** kullanıcının kelime defterinde kelimeler olduğunda,
* **When** "Anki Olarak Dışa Aktar" butonuna basıldığında,
* **Then** dosyanın başında `#separator:tab` ve `#html:true` etiketleri yer almalı; hedef kelime bağlam cümlesi içinde `<b>` etiketiyle kalınlaştırılmalı ve sekmeyle (tab) ayrılmış sütun formatında indirilmelidir.

### AC-VOC-03: Web Speech API Sesli Telaffuz (TTS)
* **Given** çeviri popup'ında veya kelime listesinde kelimenin yanında hoparlör ikonu görüntülendiğinde,
* **When** kullanıcı hoparlör butonuna tıkladığında,
* **Then** tarayıcının yerel `speechSynthesis` API'si üzerinden İngilizce ses (tercihen en-US / en-GB) ile kelime anında seslendirilmelidir; ses çalarken ikon üzerinde çalma durumu (isSpeaking) belirtilmelidir.

---

## 4. Sprint 3 Yeni Özellikleri İçin Kabul Kriterleri (Planlanan)

### AC-S3-01: Çoklu Hedef Dil Desteği
* **Given** kullanıcı Ayarlar > Çeviri sekmesinde olduğunda,
* **When** hedef dil açılır menüsünden başka bir dil seçtiğinde (örneğin Almanca, İspanyolca, Fransızca),
* **Then** ayar yerel SQLite'a kaydedilmeli ve sonraki tüm çeviri istekleri o dilde anlam/açıklama üretecek şekilde AI sistem istemine (prompt) yansıtılmalıdır.

### AC-S3-02: Uygulama İçi Flaş Kart (Flashcards) Pratik Modu
* **Given** kullanıcının kelime defterinde en az 3 kayıtlı kelime olduğunda,
* **When** "Pratik Modu" başlatıldığında,
* **Then** kullanıcıya önce kelime ve bağlam cümlesi gösterilmeli; kullanıcı "Cevabı Göster"e bastığında çevirisi ve tanımı açılmalı, "Biliyorum" / "Tekrar Et" seçenekleri sunulmalıdır.

### AC-S3-03: Cümle/Paragraf Düzeyinde Açıklama
* **Given** okuyucu ekranında metin seçimi aktifken,
* **When** kullanıcı 3 veya daha fazla kelimeden oluşan bir cümle bloğunu seçip "Açıkla" seçeneğine tıkladığında,
* **Then** popup penceresi cümlenin tam çevirisini, deyimsel açıklamalarını ve karmaşık gramer yapısını özetleyen özel bir analiz kartı göstermelidir.

### AC-S3-04: Kelime Öğrenme Durumları (Mastery Levels)
* **Given** kelime listesi veya kartlar açıkken,
* **When** kullanıcı bir kelimenin durumunu `New` -> `Learning` -> `Mastered` olarak değiştirdiğinde,
* **Then** bu durum anında SQLite'ta güncellenmeli ve filtre butonları (`Tümü`, `Öğrenilenler`, `Tamamlananlar`) doğru sonuçları listelemelidir.

### AC-S3-05: Okuma İstatistikleri Paneli (Insights)
* **Given** kullanıcı uygulamada belge okuduğunda ve kelime kaydettiğinde,
* **When** Ana sayfadaki veya İstatistik sekmesindeki paneli açtığında,
* **Then** "Bugün Okunan Süre", "Okunan Sayfa Sayısı" ve "Kaydedilen Kelime Sayısı" doğru sayaçlarla ve haftalık mini aktivite grafiğiyle görselleştirilmelidir.
