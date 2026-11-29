# ROADMAP — CONTEXTUAL

Bu doküman Contextual projesinin geçmiş sprint çıktılarını ve geleceğe dönük ürün yol haritasını özetler.

---

## 🗺️ Sprint Genel Bakış

| Sprint | Odak Alanı | Durum | Ana Çıktılar |
| :--- | :--- | :--- | :--- |
| **Sprint 1** | Word & Çeviri Dayanıklılığı (Resilience) | **Tamamlandı** ✅ | DOCX okuma, Drag & Drop, Self-healing SQLite, AI Payload normalizasyonu, Localhost AI |
| **Sprint 2** | Kelime Dışa Aktarımı & Sesli Telaffuz (TTS) | **Tamamlandı** ✅ | CSV (UTF-8 BOM), Anki Deck (TSV HTML), Web Speech API TTS entegrasyonu |
| **Sprint 3** | Öğrenme Etkileşimi & Esneklik (Learning Core) | **Planlanan** 🎯 | Çoklu Hedef Dil, Dahili Flashcard, Cümle Çözümleme, Kelime Durumları, İstatistikler |
| **Sprint 4** | Derin Entegrasyonlar & Mobil/Bulut Eşitleme | **Planlanan** 🔭 | PDF Vurgu/Not Alma, EPUB Desteği, Bulut/WebDAV Senkronizasyonu, Özel AI Promptları |

---

## ✅ Sprint 1: Word & Translation Resilience (Tamamlandı)
* **Amaç:** Belge açma ve AI çeviri sürecindeki tüm kırılganlıkları ortadan kaldırmak.
* **Tamamlanan Özellikler:**
  1. **DOCX Okuma Desteği:** `docxEngine.ts` ve `DocxDocumentView.tsx` ile Word belgelerini format kaybı olmadan açabilme.
  2. **Global Drag-and-Drop:** PDF ve DOCX dosyalarını uygulamanın herhangi bir yerine bırakarak anında açma.
  3. **SQLite Self-Healing:** Veritabanında metin katmanı veya içerik eksik olduğunda `getContent` ile diskten otomatik re-extract yapılması.
  4. **Akıllı .doc Yönlendirmesi:** Eski formatlar için anlaşılır kullanıcı hata mesajı.
  5. **AI Payload Esnekliği:** OpenAI ve yerel modellerin farklı JSON anahtarlarını toleransla kabul eden `normalizeTranslationPayload`.
  6. **Local LLM Bağlantı Kolaylığı:** Ollama / LM Studio için API key zorunluluğunun esnetilmesi.

---

## ✅ Sprint 2: Vocabulary Export & Audio Pronunciation (Tamamlandı)
* **Amaç:** Kelime defterindeki verileri kalıcı öğrenmeye ve sesli pratiğe dönüştürmek.
* **Tamamlanan Özellikler:**
  1. **CSV Dışa Aktarım:** RFC 4180 ve UTF-8 BOM uyumlu, Excel'de Türkçe karakter sorunu yaşatmayan dışa aktarma motoru.
  2. **Anki Deck (.tsv) Dışa Aktarım:** Cümle bağlamı `<b>` vurgulu, etiketli ve Anki standartlarında kart destesi üretimi.
  3. **Web Speech API TTS Entegrasyonu:** `useSpeechSynthesis` hook'u ile doğal sistem seslerini algılama ve telaffuz oynatma.
  4. **UI Telaffuz Butonları:** Çeviri popup penceresinde ve kelime listesinde yerleşik hoparlör ikonları.

---

## 🎯 Sprint 3: Learning Core & Multi-Language Expansion (En Yüksek Değerli 5 Özellik)

Sprint 3 için belirlenen en yüksek değerli (Highest Business & User Value) 5 özellik aşağıdadır:

### 1. Çoklu Hedef Dil Seçimi (Multi-Language Target Support)
* **Değer:** Yüksek (P1)
* **Neden:** Şu an varsayılan olarak Türkçe çeviriye odaklanılmıştır. Uygulamanın global çapta dil öğrenenler ve farklı anadillere sahip kullanıcılar (Almanca, İspanyolca, Fransızca vb.) tarafından kullanılabilmesini sağlar.
* **Kapsam:** Ayarlar sayfasında `targetLanguage` seçimi, AI promptunun dinamik olarak hedef dile uyarlanması.

### 2. Uygulama İçi Flaş Kart & Pratik Modu (In-App Flashcards & Spaced Review)
* **Değer:** Yüksek (P1)
* **Neden:** Anki kullanmayan veya harici uygulama açmak istemeyen kullanıcılar için sıfır sürtünmeyle öğrenilen kelimeleri uygulama içinde pekiştirme imkanı sunar.
* **Kapsam:** Kelime defterinde "Pratik Yap" butonu; kart çevirme (kelime -> bağlam/çeviri), doğru/yanlış değerlendirme arayüzü.

### 3. Cümle ve Paragraf Düzeyinde Bağlamsal Açıklama (Sentence-Level Deep Explanation)
* **Değer:** Yüksek (P1)
* **Neden:** Yabancı dildeki karmaşık akademik cümleler veya deyimsel kalıplar tek tek kelime çevirisiyle anlaşılamaz. Kullanıcının bir cümlenin tamamını seçip mantıksal ve gramatik dökümünü alabilmesi okuma kavrayışını katlar.
* **Kapsam:** Metin seçiminde "Cümleyi Açıkla" aksiyonu, AI promptuna cümle analizi desteği.

### 4. Kelime Öğrenme Durumu ve Aşamalı Takip (Word Mastery Status System)
* **Değer:** Orta-Yüksek (P2)
* **Neden:** Kullanıcının hangi kelimeleri öğrendiğini (`Mastered`), hangilerini henüz çalıştığını (`Learning`) veya yeni eklediğini (`New`) takip edebilmesi motivasyon sağlar ve odaklı tekrar imkanı sunar.
* **Kapsam:** SQLite şemasında durum güncellemesi, UI'da filtreleme sekmeleri (Tümü / Öğreniliyor / Öğrenildi).

### 5. Okuma İstatistikleri ve Alışkanlık Takipçisi (Reading Insights & Stats Dashboard)
* **Değer:** Orta (P2)
* **Neden:** Okuma alışkanlığı kazanmak isteyen kullanıcılar için günlük okuma süresi, sayfa sayısı ve yeni eklenen kelime metriklerini sunarak kullanıcı bağlılığını (retention) artırır.
* **Kapsam:** Ana sayfada veya özel sekmede günlük/haftalık okuma özeti, kelime edinme grafiği.

---

## 🔭 Sprint 4: Advanced Formats & Cloud Synchronization (Gelecek Planı)
* **EPUB & Markdown Belge Desteği:** Kitap ve dokümantasyon formatlarını sisteme dahil etme.
* **PDF İçi Vurgulama ve Not Alma (Highlight & Annotations):** Belge üzerine renkli vurgu ve kişisel not ekleme.
* **Özel AI Prompt Şablonları:** Kullanıcının seviyesine göre (A2, B2, Akademik) AI açıklama tonunu özelleştirebilmesi.
* **WebDAV / Google Drive Senkronizasyonu:** Kütüphaneyi ve kelimeleri cihazlar arasında eşitleme.
