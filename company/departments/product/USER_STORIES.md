# USER STORIES — CONTEXTUAL

Bu doküman, Contextual platformunun tamamlanan ve planlanan tüm özelliklerine ait kullanıcı hikayelerini (User Stories) içermektedir.

---

## 1. Belge Yönetimi ve Okuma Deneyimi (Document & Reading Management)

### US-101: PDF ve Word (.docx) Dosyalarını Açma
* **As a** yabancı dilde okuma yapan kullanıcı,
* **I want to** dosya seçici penceresi üzerinden veya dosyayı uygulamanın herhangi bir yerine sürükleyip bırakarak PDF ve .docx formatındaki belgeleri açabilmek,
* **So that** hiçbir format dönüşümüyle uğraşmadan hemen okumaya başlayabileyim.

### US-102: Bozuk veya Eksik SQLite Kayıtlarında Otomatik Kurtarma (Self-Healing)
* **As a** düzenli okuyucu,
* **I want to** kütüphanemdeki bir belgeye tıkladığımda SQLite veritabanında metin içeriği eksik olsa bile belgenin diskteki dosyasından otomatik yeniden ayıklanmasını (re-extract) sağlamak,
* **So that** `CONTENT_MISSING` hatası almadan okuma deneyimime kesintisiz devam edebileyim.

### US-103: Eski .doc Formatı İçin Bilgilendirme
* **As a** eski Word 97-2003 (.doc) dosyasını açmaya çalışan bir kullanıcı,
* **I want to** dosyanın neden doğrudan açılamadığını ve Word/LibreOffice üzerinden .docx olarak kaydetmem gerektiğini açıklayan net bir yönlendirme mesajı görmek,
* **So that** uygulamanın çöktüğünü veya hata verdiğini sanıp paniklemeyeyim.

### US-104: Okuma İlerlemesini Hatırlama (Progress Persistence)
* **As a** uzun belgeler okuyan bir kullanıcı,
* **I want to** bir belgeyi kapattığımda veya uygulamadan çıktığımda kaldığım sayfayı ve kaydırma (scroll) konumunu otomatik kaydetmesini,
* **So that** belgeyi tekrar açtığımda kaldığım yerden anında devam edebileyim.

### US-105: Belge İçi Hızlı Arama (In-Document Search)
* **As a** araştırmacı veya öğrenci,
* **I want to** Ctrl/Cmd + F kısayolu ile açılan arama çubuğu üzerinden belge içinde kelime ve cümle araması yapabilmek,
* **So that** aradığım kavramın geçtiği sayfaları ve paragrafları hızlıca bulup aralarında gezinebileyim.

---

## 2. Akıllı Bağlamsal Çeviri ve AI Entegrasyonu (Smart Contextual Translation)

### US-201: Cümle İçi Hover Çevirisi (Contextual Translation Hover)
* **As a** metin okuyan dil öğrencisi,
* **I want to** anlamını bilmediğim bir kelimenin üzerine fare imlecini getirdiğimde veya dokunduğumda o cümlenin bağlamına özel Türkçe anlamını, İngilizce tanımını ve gramer bilgisini bir popup içinde görmek,
* **So that** okuma akışımı ve odak noktamı bozmadan kelimenin tam o cümledeki anlamına hakim olabileyim.

### US-202: Esnek AI Yanıt Toleransı (Resilient AI Payload Normalization)
* **As a** farklı AI modelleri (OpenAI, Anthropic, Gemini, Ollama) kullanan bir kullanıcı,
* **I want to** model JSON formatında hafif farklı anahtarlar döndürse bile (`contextual_meaning` yerine `meaning`, `english_definition` yerine `definition` vb.) uygulamanın bunu akıllıca eşlemesini,
* **So that** `AI_INVALID_RESPONSE` gibi teknik ve can sıkıcı hatalarla karşılaşmayayım.

### US-203: Yerel ve Çevrimdışı AI Desteği (Local LLM via Ollama/LM Studio)
* **As a** veri gizliliğine önem veren veya internet bağlantısı sınırlı olan bir profesyonel,
* **I want to** `localhost` üzerinde çalışan Ollama veya LM Studio gibi modelleri sahte/boş API anahtarı zorunluluğu olmadan bağlayabilmek,
* **So that** belgelerimi tamamen yerel bilgisayarımda, hiçbir bulut servisine veri göndermeden okuyup çevirebileyim.

---

## 3. Kelime Dağarcığı, Telaffuz ve Tekrar (Vocabulary & Learning Persistence)

### US-301: Bağlamlı Kelime Kaydetme
* **As a** kelime hazinemi geliştirmek isteyen bir öğrenci,
* **I want to** çeviri açılır penceresinden (popup) tek tıkla kelimeyi o anki bağlam cümlesi, fonetik telaffuzu ve çevirisiyle kişisel kelime defterime kaydedebilmek,
* **So that** daha sonra bu kelimeleri gerçek kullanım bağlamlarıyla birlikte tekrar edebileyim.

### US-302: Yerel Sesli Telaffuz (Native Audio TTS)
* **As a** telaffuzunu öğrenmek isteyen bir kullanıcı,
* **I want to** çeviri penceresinde veya kelime listesinde kelimenin yanındaki hoparlör ikonuna basarak anında doğal İngilizce (US/UK) telaffuzunu dinleyebilmek,
* **So that** kelimenin doğru okunuşunu ve vurgusunu işitsel olarak kavrayabileyim.

### US-303: Anki Deste Dışa Aktarımı (Anki TSV Export)
* **As a** Spaced Repetition (SRS) metoduyla Anki kullanan bir dil öğrencisi,
* **I want to** kelime defterimdeki seçili veya tüm kelimeleri zengin HTML biçimlendirmeli ve bağlam cümlesi vurgulu Anki TSV formatında dışa aktarabilmek,
* **So that** Anki uygulamama doğrudan kart destesi olarak aktarıp günlük tekrarlarımı yapabileyim.

### US-304: CSV / Excel Dışa Aktarımı
* **As a** kelime arşivini farklı tablolama programlarında saklamak isteyen bir kullanıcı,
* **I want to** kelimelerimi UTF-8 BOM destekli standart RFC 4180 CSV formatında indirebilmek,
* **So that** Microsoft Excel, Google Sheets veya Notion'da Türkçe karakter bozulması olmadan arşivleyebileyim.

---

## 4. Yaklaşan Öncelikli Kullanıcı Hikayeleri (Sprint 3 & 4 Planned)

### US-401: Çoklu Hedef Dil Desteği (Multi-Language Target Support)
* **As a** farklı dilleri öğrenen veya anadili Türkçe olmayan bir kullanıcı,
* **I want to** hedef çeviri dilini Ayarlar menüsünden (Almanca, İspanyolca, Fransızca, İtalyanca, Türkçe vb.) değiştirebilmek,
* **So that** İngilizce metinleri tercih ettiğim herhangi bir hedef dilde anlayabileyim.

### US-402: İnteraktif Mini Test & Flaş Kart Modu (In-App Flashcards)
* **As a** Anki kurmak istemeyen ancak uygulama içinde hızlı pratik yapmak isteyen bir kullanıcı,
* **I want to** Kelimeler sayfasında "Pratik Yap" butonuna basarak kaydedilen kelimelerden flaş kart testi çözebilmek,
* **So that** üçüncü parti bir programa ihtiyaç duymadan doğrudan uygulama içinde kelimeleri pekiştirebileyim.

### US-403: Cümle/Paragraf Düzeyinde Açıklayıcı Çeviri (Sentence/Paragraph Explanation)
* **As a** karmaşık veya deyimsel bir cümleyi anlamakta zorlanan bir araştırmacı,
* **I want to** sadece tek bir kelimeyi değil, bir cümlenin tamamını seçip bağlamsal analiz ve mantıksal çözümleme talep edebilmek,
* **So that** zor akademik yapıları ve deyimleri bütünsel olarak kavrayabileyim.

### US-404: Kelime Öğrenme Durumları ve İlerleme Takibi (Mastery Tracking)
* **As a** kelimelerini organize etmek isteyen bir kullanıcı,
* **I want to** kelimeleri `New`, `Learning`, `Mastered` olarak işaretleyebilmek ve kelime bazında filtreleme yapabilmek,
* **So that** hangi kelimeleri tam öğrendiğimi ve hangilerine odaklanmam gerektiğini görebileyim.

### US-405: Okuma İstatistikleri ve Günlük Hedefler (Reading Analytics)
* **As a** okuma alışkanlığı kazanmak isteyen bir kullanıcı,
* **I want to** günlük okuduğum sayfa sayısını, harcadığım süreyi ve öğrendiğim yeni kelime sayısını gösteren bir özet panel görebilmek,
* **So that** motivasyonumu koruyup okuma hedeflerime sadık kalabileyim.
