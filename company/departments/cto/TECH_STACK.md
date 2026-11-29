# Technology Stack Specification & Evaluation

**Document Version:** 1.0.0  
**Status:** Approved  
**Author:** Chief Technology Officer (CTO)  
**Target System:** Contextual Desktop Application (`contextual`)  

---

## 1. Executive Overview

Contextual, yerel-öncelikli (local-first), gizlilik odaklı (privacy-preserving) ve yapay zeka destekli bir İngilizce okuma ve kelime öğrenme asistanıdır. Masaüstü ortamında sıfır gecikmeli kelime çevirisi (contextual translation), interaktif doküman okuma (PDF & DOCX) ve kelime defteri (SRS-ready vocabulary notebook) özelliklerini birleştirmektedir.

Bu doküman, projede halihazırda kullanılan teknoloji yığınını (Current Tech Stack), seçilme gerekçelerini, alternatifleriyle kıyaslamalı mimari analizini ve gelecekteki ölçeklenme/performans hedefleri doğrultusunda önerilen geliştirmeleri (Proposed Tech Stack Enhancements) detaylandırmaktadır.

---

## 2. Mevcut Teknoloji Yığını (Current Tech Stack)

### 2.1 Çekirdek Çalışma Ortamı & Masaüstü Platformu
| Bileşen | Teknoloji | Sürüm | Rol / Sorumluluk |
| :--- | :--- | :--- | :--- |
| **Runtime / Host** | **Electron** | `^45.3.4` | Çapraz platform masaüstü pencere yönetimi, native menü, dosya sistemi ve güvenli protokol yönetimi. Chromium + Node.js 22 motoru. |
| **Language** | **TypeScript** | `^5.9.3` | Statik tip güvenliği, compile-time hata önleme. Modüler `tsconfig` yapısı (`tsconfig.node.json`, `tsconfig.web.json`, `tsconfig.test.json`). |
| **Bundler & Tooling** | **electron-vite** / **Vite** | `^6.0.0` / `^8.3.8` | Hızlı HMR (Hot Module Replacement), Main, Preload ve Renderer için optimize edilmiş multi-target ESM/CJS build pipeline'ı. |
| **Packaging** | **electron-builder** | `^26.18.0` | macOS (DMG, universal/arm64/x64) ve Windows (NSIS, portable) binary paketleme ve dağıtımı. |

### 2.2 Veri Katmanı ve Kalıcılık (Data & Persistence)
| Bileşen | Teknoloji | Sürüm | Rol / Sorumluluk |
| :--- | :--- | :--- | :--- |
| **Veritabanı** | **Node.js `node:sqlite` (`DatabaseSync`)** | Built-in (Node >=22.12) | Sıfır yerel derleme (zero native build/node-gyp) gereksinimi sunan yerel SQLite motoru. WAL modu, otomatik atomic migrasyonlar, ilişkisel bütünlük. |
| **Schema Validation** | **Zod** | `^4.6.7` | IPC mesajları, ortam değişkenleri, AI JSON yanıtları ve veritabanı domain varlıklarının runtime doğrulama ve tip çıkarımı (type inference). |

### 2.3 Frontend & Kullanıcı Arayüzü (Renderer)
| Bileşen | Teknoloji | Sürüm | Rol / Sorumluluk |
| :--- | :--- | :--- | :--- |
| **UI Framework** | **React** | `^19.3.1` | Deklaratif kullanıcı arayüzü, React 19 concurrent mimarisi, optimize rendering döngüsü. |
| **DOM Engine** | **React DOM** | `^19.3.1` | Render ağacı ve virtual DOM eşleştirme. |
| **State Management** | **Zustand** | `^5.0.8` | Hafif, boilerplate içermeyen, React lifecycle dışında da okunabilir atomik/store bazlı durum yönetimi (`appStore`, `libraryStore`, `settingsStore`, `toastStore`). |
| **Styling** | **Tailwind CSS** + **PostCSS** | `^3.4.17` / `^8.5.6` | Utility-first responsive ve dark/light tema tasarımı, CSS-in-JS yükü olmaksızın sıfır çalışma zamanı ek yükü. |
| **Iconography** | **Lucide React** | `^0.577.0` | Minimalist, tree-shakeable SVG ikon kütüphanesi. |

### 2.4 Doküman ve Medya İşleme Motorları
| Bileşen | Teknoloji | Sürüm | Rol / Sorumluluk |
| :--- | :--- | :--- | :--- |
| **PDF Rendering** | **PDF.js (`pdfjs-dist`)** | `^6.5.438` | Yerel paketlenmiş PDF parser, web worker, CMap'ler, standart fontlar ve WASM decoders. Dış ağa bağlanmadan yerel render. |
| **Word Processing** | **Mammoth** | `^1.13.0` | Microsoft Word (`.docx`) belgelerinden stil temizliği yaparak anlamsal HTML ve ham metin çıkarma motoru. |
| **Audio / TTS** | **Web Speech API (`SpeechSynthesis`)** | Native Browser API | İngilizce telaffuz desteği (en-US, en-GB ses tespiti), sıfır harici servis maliyeti ve çevrimdışı çalışabilirlik. |

### 2.5 Test & Kalite Güvencesi
| Bileşen | Teknoloji | Sürüm | Rol / Sorumluluk |
| :--- | :--- | :--- | :--- |
| **Unit & Integration Test** | **Vitest** | `^4.1.12` | Vite ile tam uyumlu, ultra hızlı ESM tabanlı test koşumu, Mocking, Snapshot ve Code Coverage desteği. |
| **E2E Testing** | **Playwright Core** | `^1.65.1` | Electron ana ve renderer süreçlerini doğrudan ayağa kaldırıp senaryo bazlı entegrasyon testi koşturma altyapısı. |

---

## 3. Mimari Seçim Değerlendirmesi & Rasyonel (Why These Choices?)

### 3.1 `node:sqlite` vs `better-sqlite3` vs ORM (Prisma/TypeORM)
* **Mevcut Tercih:** Node 22 ile yerleşik gelen `node:sqlite` (`DatabaseSync`).
* **Kritik Kazanç:**
  1. `better-sqlite3` ve türevleri C++ native addon olduğu için her Electron sürüm güncellemesinde `electron-rebuild` veya `prebuild-install` sancısı doğurur; macOS Universal ve Windows cross-compilation süreçlerinde CI/CD pipeline'larını sıkça bozar.
  2. `node:sqlite`, Node.js çekirdeğinde optimize edilmiş, synchronous SQLite bindings sunar. Sıfır ek npm bağımlılığı ve sıfır derleme adımı ile tam taşınabilirlik sağlar.
  3. ORM'lerin getirdiği karmaşık abstraction katmanı yerine, elle optimize edilmiş migration ve prepared statement yapısı tercih edilerek bellek tüketimi minimumda tutulmuştur.

### 3.2 Zod ile Sözleşme Güvenliği (Contract Safety)
* **Kritik Kazanç:** Electron IPC sınırı, web güvenliğinde bir boundary'dir. Untrusted renderer sürecinden gelen her payload Zod şemaları (`src/shared/schemas/domain.ts`) ile doğrulanır. AI sağlayıcılarından (OpenAI uyumlu API'ler) dönen serbest JSON çıktıları `normalizeTranslationPayload` ve Zod ile filtrelenerek beklenmedik şema değişiklikleri ve parse çökmeleri engellenir.

### 3.3 Zustand vs Redux Toolkit vs React Context
* **Kritik Kazanç:** Redux'ın getirdiği boilerplate ve Context API'nin sebep olduğu gereksiz re-render dalgalanmaları reader performansını (saniyede onlarca hover eventi) olumsuz etkiler. Zustand, hook tabanlı seçici dinleme (selector subscriptions) ile PDF/Docx okuma deneyiminde 60 FPS akıcılık sağlar.

### 3.4 Web Speech API vs Bulut Tabanlı TTS (Google/ElevenLabs/Azure TTS)
* **Kritik Kazanç:** Yerel-öncelikli gizlilik prensibi gereği kullanıcının okuduğu metinler ve kelimeler dış bir sunucuya seslendirme amacıyla gönderilmez. Sıfır API maliyeti, çevrimdışı erişim ve anında ses oynatma avantajı sunar.

---

## 4. Önerilen Teknoloji Yığını Genişletmeleri (Proposed Tech Stack Enhancements)

Gelecek sprintler (Sprint 3 & 4) ve ürünün ticari/ölçeklenebilir başarısı için aşağıdaki teknolojik eklentiler planlanmıştır:

```mermaid
flowchart TD
    subgraph Current[Current Core Stack]
      E[Electron 45 + Vite]
      R[React 19 + Zustand]
      S[node:sqlite DatabaseSync]
      AI[OpenAI-Compatible HTTP Provider]
    end

    subgraph Proposed[Proposed Enhancements]
      FTS[SQLite FTS5 Full-Text Search]
      OLL[Local LLM Engine - Ollama / llama.cpp]
      SEC[Electron safeStorage Hardware Encryption]
      SYNC[P2P / Encrypted Cloud Backup - WebRTC / CRDTs]
    end

    S -.->|Sprint 3| FTS
    AI -.->|Sprint 3| OLL
    E -.->|Sprint 3| SEC
    S -.->|Sprint 4| SYNC
```

### 4.1 SQLite FTS5 (Full-Text Search) Entegrasyonu
* **Amaç:** Yüzlerce doküman ve binlerce kelime barındıran kütüphanelerde anlık, bulanık (fuzzy) ve tam metin araması.
* **Gereksinim:** `node:sqlite` FTS5 extension desteğinin aktif hale getirilmesi veya virtual table yapılandırması.

### 4.2 Yerel LLM Desteği (True Offline AI Engine)
* **Amaç:** Kullanıcının internet bağlantısı olmasa dahi kelime çevirisi alabilmesi.
* **Yaklaşım:** Ollama HTTP REST API veya `llama.cpp` sidecar / on-device hafif quantized modeller (Llama-3.2-1B / Qwen-2.5-1.5B).

### 4.3 `electron.safeStorage` ile Donanım Destekli Şifreleme
* **Mevcut Durum:** API Key `settings` tablosunda saklanmaktadır.
* **Hedef:** macOS Keychain ve Windows DPAPI (Data Protection API) kullanan `safeStorage.encryptString()` / `decryptString()` mekanizmasının tam devreye alınması.

### 4.4 AnkiConnect Entegrasyonu
* **Mevcut Durum:** `.txt` (TSV) formatında Anki deck export.
* **Hedef:** Kullanıcının yerel Anki masaüstü uygulamasına tek tıkla doğrudan senkronizasyon (AnkiConnect REST API).

---

## 5. Bağımlılık Yönetimi & Güvenlik Politikası

1. **Production Bağımlılıklarının Minimize Edilmesi:** Production (`dependencies`) yalnızca 2 paketten ibarettir (`mammoth`, `zod`). Tüm geliştirme araçları `devDependencies` altında izole edilmiştir.
2. **Düzenli Audit ve Güncelleme:** `npm audit` denetimleri CI/CD sürecinde zorunlu tutulacak, bilinen CVE açıkları barındıran bağımlılıklar kabul edilmeyecektir.
3. **Node Sürüm Çapası:** Node `>=22.12.0` motoru hem geliştirici makinelerinde hem de Electron paketleme aşamasında sabit tutulacaktır.
