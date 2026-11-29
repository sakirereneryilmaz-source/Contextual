# System Architecture & Technical Design Blueprint

**Document Version:** 1.0.0  
**Status:** Approved  
**Author:** Chief Technology Officer (CTO)  
**Target System:** Contextual Desktop Application (`contextual`)  

---

## 1. Architectural Vision & Core Principles

Contextual, performans, güvenlik ve çevrimdışı öncelikli (offline-first) kullanım için tasarlanmış modern bir Electron/React masaüstü uygulamasıdır. Sistem mimarisi 7 temel ilke üzerine inşa edilmiştir:

1. **Untrusted Renderer Boundary:** Renderer süreci (React 19) tamamen izoledir (sandboxed, context-isolated, nodeIntegration kapalı). Renderer, yerel dosya sistemine, SQLite veritabanına veya işletim sistemi API'lerine doğrudan erişemez.
2. **Main Process Privilege Monopoly:** Dosya okuma/yazma, SQLite persistence, OS dialogları, ağ üzerinden AI sağlayıcılarına erişim ve custom protokoller yalnızca Main Process tarafından yönetilir.
3. **Strict IPC Validation & Origin Verification:** Preload katmanı üzerinden akan her mesaj tip güvenli bir köprü ile sınırlandırılmıştır. Main process tarafında her IPC çağrısı `isTrustedEvent` (origin/frame kontrolü) ve `Zod` şemalarıyla doğrulanır.
4. **Context-Keyed Data Model:** Çeviri ve kelime dağarcığı modeli sadece kelime kökünü (lemma) değil, cümlenin anlamsal bağlamını (`context_hash`) anahtar kabul eder. Bu sayede aynı kelimenin farklı bağlamlardaki çevirileri birbirini ezmez.
5. **Zero-Mutation Document Streaming:** Orijinal PDF ve DOCX dosyaları veritabanına kopyalanmaz, üzerinde değişiklik yapılmaz. Özel `contextual-doc://` protokolü üzerinden salt okunur (read-only) akışla istemciye iletilir.
6. **Local-First Asset Bundling:** PDF.js web worker'ları, CMap'ler, standart yazı tipleri, WASM decoders gibi tüm kritik bağımlılıklar paket içerisine gömülüdür; ağ bağlantısı olmasa bile dokümanlar sorunsuz görüntülenir.
7. **Self-Healing Data Architecture:** Veritabanında doküman içeriği eksik olsa veya taşınsa dahi, diskteki orijinal dosyadan otomatik kurtarma (self-healing fallback) mekanizmaları devrededir.

---

## 2. Yüksek Seviye Sistem Mimarisi (High-Level Architecture)

```mermaid
flowchart TB
    subgraph OS_Layer [Operating System & Storage Layer]
        DOC_FS[(User Documents: PDF / DOCX)]
        SQL_DB[(SQLite: contextual.db)]
        SEC_STORE[(OS Keychain / Credential Storage)]
    end

    subgraph Main_Process [Electron Main Process - Privileged Node.js 22 Runtime]
        BOOT[App Lifecycle & Window Management]
        PROTO[Custom Protocol Handlers: app:// & contextual-doc://]
        IPC_GATEWAY[Validated IPC Gateway & Origin Checker]
        
        subgraph Domain_Services [Service Layer]
            DOC_SVC[DocumentService\n- File Validation\n- SHA-256 Hashing\n- Docx Extraction]
            VOC_SVC[VocabularyService\n- Lemma Normalization\n- Contextual Dedup\n- SRS Progression]
            SET_SVC[SettingsService\n- Config Persistence\n- Safe Key Retrieval]
            CACHE_SVC[CacheService\n- Sentence-level Cache\n- Hash-based Eviction]
            AI_SVC[AIService\n- Prompt Templating\n- AbortController Pool\n- Normalization]
        end
        
        DB_LAYER[DatabaseService\n- Node:sqlite DatabaseSync\n- Atomic Migrations\n- WAL Journaling]
    end

    subgraph Preload_Layer [Security Boundary - Preload Script]
        BRIDGE[contextBridge.exposeInMainWorld\nFrozen window.contextual API]
    end

    subgraph Renderer_Process [Sandboxed Chromium Renderer]
        REACT_APP[React 19 Application]
        ROUTER[Screen Navigator: Library / Reader / Vocab / Settings]
        
        subgraph Reader_Engines [Document & Text Engines]
            PDF_ENGINE[PDF.js Canvas + Text Layer Indexer]
            DOCX_ENGINE[Mammoth Docx Virtualized Flow]
            WORD_ENGINE[Word Engine: Tokenizer, Sentence Extractor, Rect Tracking]
            TTS_ENGINE[Web Speech Synthesis TTS Hook]
        end
        
        STORES[Zustand Stores:\n- appStore\n- libraryStore\n- settingsStore\n- toastStore]
    end

    subgraph External_AI [AI Translation Infrastructure]
        OPENAI_API[OpenAI / Groq / OpenRouter]
        LOCAL_AI[Localhost LLM: Ollama / LM Studio]
    end

    %% Storage Connections
    DOC_FS <-->|Streaming & Extraction| DOC_SVC
    DOC_FS -->|Streaming Protocol| PROTO
    DB_LAYER <-->|WAL Read/Write| SQL_DB
    SET_SVC <-->|Key Decryption| SEC_STORE

    %% Service to DB
    DOC_SVC & VOC_SVC & SET_SVC & CACHE_SVC --> DB_LAYER
    AI_SVC --> CACHE_SVC
    AI_SVC --> VOC_SVC

    %% External
    AI_SVC -->|HTTPS / Loopback JSON| OPENAI_API & LOCAL_AI

    %% Main to Preload to Renderer
    MAIN_PROCESS --> PROTO
    IPC_GATEWAY <==>|Structured Clone Serialization| BRIDGE
    BRIDGE <==>|Typed Window API| REACT_APP

    %% Renderer Internal
    REACT_APP --> ROUTER
    ROUTER --> Reader_Engines
    Reader_Engines --> STORES
    PROTO -.->|contextual-doc://| PDF_ENGINE
```

---

## 3. Katmanlı Mimari ve Sorumluluk Dağılımı

### 3.1 Main Process (Privileged Layer)
Main process, uygulamanın çekirdeğidir ve şu alt modüllerden oluşur:
* **`window.ts` & `index.ts`:** Pencere yaşam döngüsü, CSP (Content Security Policy) injection, native menü kurulumu ve graceful shutdown mekanizması. Uygulama kapanırken son okuma pozisyonunun veri tabanına yazılmasını garanti eden `before-quit` izolasyonu içerir.
* **`protocol.ts`:**
  - `app://bundle/`: Renderer statik dosyalarını güvenli ve yerel bir origin altında sunar (`file://` protokolünün getirdiği güvenlik zaafiyetlerini engeller).
  - `contextual-doc://document/<id>`: Doküman dosya yollarını istemciye açmadan, doküman ID üzerinden salt okunur binary stream sunar. Range request'leri destekler (büyük PDF'lerde byte-range stream).
* **`ipc/index.ts`:**
  - `isTrustedEvent()` doğrulaması: İstek gönderen pencerenin geçerli `mainWindow` ve yetkili frame originine (`app://bundle/` veya dev server) ait olduğunu kontrol eder.
  - Zod şemaları ile gelen veriyi (`raw: unknown`) tür denetiminden geçirir; geçersiz formatları derhal reddeder.
  - Hata sınırlandırıcı: Sistem düzeyindeki hataları `toIpcError` fonksiyonu ile `IpcResult<T>` zarfına sararak güvenli bir şekilde döner.
* **Services Katmanı (`src/main/services/`):**
  - **`DatabaseService`:** `node:sqlite` (`DatabaseSync`) tabanlıdır. `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA synchronous = NORMAL` optimizasyonlarını uygular. Otomatik migrasyon motoruna sahiptir.
  - **`DocumentService`:** Dosya doğrulama (magic byte kontrolü: PDF için `%PDF-`, DOCX için PK zip header'ı), SHA-256 hash üretimi ve dosya taşınması/kurtarılması işlemlerini yönetir.
  - **`DocxService`:** Word belgelerini parse eder, paragrafları temizler ve metin katmanını hazır hale getirir.
  - **`VocabularyService`:** Kelime köklerini normalize eder (`lemma_normalized`), bağlam bazlı mükerrerlikleri önler (`UNIQUE(document_id, lemma_normalized, context_hash)`), kelime öğrenme durumunu (SRS learning/learned) takip eder.
  - **`CacheService`:** Anlamsal çevirileri kelime + cümle hash'i üzerinden önbelleğe alır. Tekrarlanan sorgularda LLM istek maliyetini ve gecikmesini sıfıra indirir.
  - **`AIService`:** OpenAI uyumlu HTTP sağlayıcılarına bağlanır. Aktif istekleri `AbortController` haritasında tutar; kullanıcı hızlıca farklı kelimeler üzerine geldiğinde önceki istekleri `cancel()` ederek gereksiz token tüketimini ve gecikmeyi önler.

### 3.2 Preload Layer (Security Isolation Bridge)
`src/preload/index.ts` dosyasında konumlanır:
* `contextBridge.exposeInMainWorld('contextual', api)` aracılığıyla yalnızca izin verilen metodları renderer'a sunar.
* Dışa açılan nesne kesinlikle immutable ve type-safe'tir (`ContextualApi`).
* `electron.webUtils.getPathForFile` kullanarak drag-and-drop senaryolarında dosya yolunu güvenli biçimde alır.

### 3.3 Renderer Process (Client Layer)
React 19, Tailwind CSS ve Zustand tabanlı SPA (Single Page Application):
* **Word Engine (`wordEngine.ts`):** PDF ve DOCX metin katmanlarındaki ham karakterleri tokenize eder. Cümle sınırlarını (`.`, `?`, `!`, tırnak işaretleri) tespit eder, farenin hover koordinatlarını kelime sınırlarıyla eşleştirir ve bağlam cümlesini (context sentence) ve paragrafını izole eder.
* **Docx Engine (`docxEngine.ts` & `DocxDocumentView.tsx`):** Word dokümanlarının hiyerarşik yapısını sanallaştırarak interaktif tokenlara dönüştürür.
* **Hover Translation Lifecycle (`useHoverTranslation.ts`):**
  1. Fare bir kelimenin üzerinde durur (debounce: 180-250ms).
  2. Word engine aktif kelimeyi, cümleyi ve paragrafı tespit eder.
  3. Preload API aracılığıyla `dictionary:lookup` IPC isteği tetiklenir.
  4. Önbellekte varsa anında döner (< 5ms); yoksa AI servisinden asenkron çeviri alınır.
  5. Pop-up arayüzü hesaplanan ekran koordinatlarında (viewport collision avoidance ile) ekrana basılır.
  6. Kullanıcı dilerse kelimeyi tek tıkla kelime defterine kaydeder veya Web Speech API ile anında telaffuzunu dinler.
* **Zustand State Stores:**
  - `appStore`: Aktif sekme/ekran (`library`, `reader`, `vocabulary`, `settings`), genel UI durumu.
  - `libraryStore`: Yüklenen dokümanların listesi, filtreler, son okunanlar.
  - `settingsStore`: AI sağlayıcı ayarları (URL, model, API key), tema tercihleri.
  - `toastStore`: Hata, bilgi ve başarı bildirimlerinin yönetimi.

---

## 4. Kritik Veri Akışları (Data Flows)

### 4.1 Doküman Açma ve Self-Healing İçerik Yükleme
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Renderer as React Renderer
    participant IPC as IPC Gateway
    participant DocSvc as DocumentService
    participant SQLite as DatabaseService
    participant FS as Local Filesystem

    User->>Renderer: Drag & Drop or Open Dialog (.docx / .pdf)
    Renderer->>IPC: documents.openFromPath(filePath)
    IPC->>DocSvc: openDocument(filePath)
    DocSvc->>FS: Validate Magic Bytes & Hash (SHA-256)
    DocSvc->>SQLite: Query existing or INSERT document
    DocSvc-->>IPC: Return DocumentRecord
    IPC-->>Renderer: { ok: true, data: { document, isNew } }
    
    alt Word Document (.docx)
        Renderer->>IPC: documents.getContent(docId)
        IPC->>DocSvc: getDocumentContent(docId)
        alt Content in SQLite?
            DocSvc->>SQLite: Query document_contents
        else Content Missing (Self-Healing)
            DocSvc->>FS: Re-extract text using Mammoth
            DocSvc->>SQLite: Persist extracted content
        end
        DocSvc-->>IPC: Return DocumentContent
        IPC-->>Renderer: Render DocxDocumentView
    else PDF Document (.pdf)
        Renderer->>IPC: documents.getDocumentUrl(docId)
        IPC-->>Renderer: "contextual-doc://document/<id>"
        Renderer->>Renderer: PDF.js streams via custom protocol
    end
```

### 4.2 Hover Çeviri ve Önbellek Akışı (Hover Translation Flow)
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant View as Reader View (PDF/Docx)
    participant Engine as Word Engine
    participant IPC as IPC Gateway
    participant AI as AIService
    participant Cache as CacheService
    participant Provider as External/Local LLM

    User->>View: Mouse hover over word
    View->>Engine: Detect word at coordinates
    Engine-->>View: { word, sentence, paragraph, rect }
    View->>IPC: dictionary.lookup({ word, sentence, paragraph, docId })
    IPC->>AI: lookup(request)
    AI->>Cache: checkCache(word, sentence)
    
    alt Cache Hit
        Cache-->>AI: Cached Translation Record
        AI-->>IPC: Return cached response
    else Cache Miss
        AI->>Provider: POST /chat/completions (JSON schema)
        Provider-->>AI: Raw JSON response
        AI->>AI: normalizeTranslationPayload(response)
        AI->>Cache: saveToCache(word, sentence, normalized)
        AI-->>IPC: Return TranslationLookupResponse
    end
    
    IPC-->>View: Display TranslationPopup
```

---

## 5. Güvenlik Mimarisi ve İzolasyon Sınırları

1. **CSP (Content Security Policy):**
   - Renderer sayfasına enjekte edilen CSP kuralları:
   - `default-src 'self' app: contextual-doc:; script-src 'self' app:; style-src 'self' 'unsafe-inline' app:; img-src 'self' data: blob: app: contextual-doc:; connect-src 'self' app: contextual-doc:; media-src 'self' data: blob: app:;`
   - Harici web kaynaklarına inline script veya fetch erişimi tamamen yasaklanmıştır.
2. **Untrusted AI Output Sanitization:**
   - LLM'den dönen hiçbir metin `dangerouslySetInnerHTML` ile doğrudan render edilmez.
   - Tüm dinamik veriler React'in varsayılan güvenli string escape mekanizmasından geçer.
3. **Strict Path Canonicalization:**
   - İstemci tarafından sağlanan dosya yolları doğrudan shell'e veya Node fonksiyonlarına verilmez. `path.resolve` ve `fs.stat` ile kontrol edilir. Symlink atakları ve directory traversal girişimleri engellenir.
