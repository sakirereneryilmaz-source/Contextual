# Engineering Coding Standards & Guidelines

**Document Version:** 1.0.0  
**Status:** Approved  
**Author:** Chief Technology Officer (CTO)  
**Target System:** Contextual Desktop Application (`contextual`)  

---

## 1. Giriş ve Amaç

Bu doküman, Autonomous AI Software Company bünyesinde geliştirilen **Contextual** projesinde görev alan tüm mühendislik ajanları ve geliştiriciler için bağlayıcı olan kodlama, mimari disiplin, stil ve test standartlarını belirler.

Temel hedefimiz:
1. Kod tabanında tip güvenliğini (Type Safety) %100 seviyesinde tutmak.
2. Electron'un güvenlik sınırlarını (Sandbox / Preload isolation) asla delmemek.
3. Performansı ve bellek yönetimini (Memory Efficiency) masaüstü standartlarında korumak.
4. Sıfır lint / sıfır typecheck hatası prensibiyle sürdürülebilir, test edilebilir bir kod tabanı oluşturmak.

---

## 2. TypeScript Standartları

### 2.1 Tip Güvenliği ve `any` Yasağı
* **`any` Kullanımı Kesinlikle Yasaktır:** Tipin bilinmediği durumlarda `unknown` kullanılmalı ve ardından `Zod` şeması veya Type Guard fonksiyonları ile daraltılmalıdır (type narrowing).
  ```typescript
  // YANLIŞ
  function parsePayload(data: any): Translation {
    return data as Translation;
  }

  // DOĞRU
  function parsePayload(data: unknown): Translation {
    return TranslationSchema.parse(data);
  }
  ```
* **Strict Compiler Options:** `tsconfig.json` içerisinde `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, `noUncheckedIndexedAccess: true` kuralları aktiftir ve devre dışı bırakılamaz.
* **Açık Dönüş Tipleri (Explicit Return Types):** Dışa aktarılan (exported) tüm fonksiyonlarda, metodlarda ve IPC handler'larında dönüş tipi açıkça yazılmalıdır.
  ```typescript
  // DOĞRU
  export function calculateContextHash(sentence: string, word: string): string {
    return createHash('md5').update(`${word.toLowerCase()}:${sentence.trim()}`).digest('hex');
  }
  ```

### 2.2 `type` vs `interface`
* **Domain modelleri, Union ve Tuple yapıları için:** `type` tercih edilmelidir.
* **Genişletilebilir (extensible) nesne sözleşmeleri ve servis interface'leri için:** `interface` kullanılmalıdır.
  ```typescript
  export interface DatabaseServiceContract {
    query<T>(sql: string, params?: unknown[]): T[];
    execute(sql: string, params?: unknown[]): void;
  }

  export type VocabularyStatus = 'learning' | 'learned';
  ```

### 2.3 Path Aliases Kullanımı
Relative import cehennemini (`../../../`) önlemek için tanımlanmış path alias'lar zorunludur:
* `@shared/*` -> `src/shared/*`
* `@renderer/*` -> `src/renderer/src/*`
* `@main/*` -> `src/main/*`

---

## 3. React 19 & Frontend Standartları

### 3.1 Fonksiyonel Bileşenler & State Colocation
* Tüm bileşenler fonksiyonel olmalı ve TypeScript ile tiplenmelidir. `React.FC` yerine doğrudan props tipi tanımlanmalıdır:
  ```typescript
  interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'danger';
    isLoading?: boolean;
  }

  export function Button({ variant = 'primary', isLoading, children, className, ...props }: ButtonProps) {
    return (
      <button className={cn(buttonStyles({ variant }), className)} disabled={isLoading} {...props}>
        {isLoading ? <Spinner size="sm" /> : children}
      </button>
    );
  }
  ```
* **State Colocation:** Bir state yalnızca tek bir bileşeni ilgilendiriyorsa yerel (`useState`) tutulmalıdır. Sayfalar veya özellikler arası paylaşılan durumlar Zustand store'larına (`stores/`) taşınmalıdır.
* **Gereksiz Effect Kullanımından Kaçınma:** `useEffect` yalnızca harici sistemlerle senkronizasyon (DOM event listener, IPC aboneliği, timers) için kullanılmalıdır. Türetilebilir değerler (derived state) effect içinde değil, doğrudan render anında hesaplanmalıdır (`useMemo` sadece ağır hesaplamalarda).

### 3.2 Stil ve Tailwind CSS Kuralları
* Stiller için yalnızca Tailwind CSS utility class'ları kullanılmalıdır. Inline `style` özniteliği sadece dinamik koordinatlar (örneğin fare hover tooltip pozisyonu `style={{ top: y, left: x }}`) için geçerlidir.
* Sınıf birleştirmeleri ve çakışma çözümleri için `@renderer/utils/cn` yardımcı fonksiyonu (`clsx` + `tailwind-merge`) kullanılmalıdır:
  ```typescript
  className={cn(
    "flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors",
    isActive ? "bg-primary-600 text-white" : "hover:bg-neutral-100 text-neutral-700 dark:text-neutral-300",
    className
  )}
  ```
* Karanlık mod desteği (`dark:`) eksiksiz uygulanmalı, renkler semantic Tailwind tanımlarından çekilmelidir.

### 3.3 Erişilebilirlik (A11y)
* İkon-yalnızca butonlarda mutlaka `aria-label` veya `title` bulunmalıdır.
* Modal ve dialog pencerelerinde klavye ile kapatma (`Escape`), odak hapsetme (focus trap) ve ARIA rolleri (`role="dialog"`, `aria-modal="true"`) eksiksiz olmalıdır.

---

## 4. Electron & IPC İletişim Standartları

### 4.1 Güvenlik Sınırları ve IPC Sözleşmesi
* **Zod Doğrulaması Şarttır:** Preload veya Renderer'dan gelen her IPC çağrısı `ipcMain.handle` içinde Zod şeması ile parse edilmelidir. Doğrulanmamış hiçbir girdi servis katmanına iletilemez.
* **Tekdüze Hata ve Yanıt Yapısı (`IpcResult<T>`):**
  Tüm IPC çağrıları standart `IpcResult<T>` tipinde sonuç döndürmelidir:
  ```typescript
  export type IpcResult<T> =
    | { ok: true; data: T }
    | { ok: false; error: { code: string; message: string; details?: unknown } };
  ```
* **Kanal İsimlendirme Standartları:**
  IPC kanal isimleri `@shared/constants.ts` dosyasında `namespace:action` formatında tanımlanmalı, string literal olarak dağınık yazılmamalıdır:
  ```typescript
  export const IPC = {
    documentsList: 'documents:list',
    documentsOpenPath: 'documents:open-path',
    dictionaryLookup: 'dictionary:lookup',
    vocabularySave: 'vocabulary:save',
    // ...
  } as const;
  ```

---

## 5. Veritabanı (SQLite) & Servis Katmanı Standartları

### 5.1 Prepared Statements & SQL Enjeksiyon Koruması
* SQL sorgularında string birleştirme (`+` veya template literal `${val}`) **kesinlikle yasaktır**. Tüm parametreler prepared statement değişkenleri (`?`) olarak geçilmelidir:
  ```typescript
  // YANLIŞ
  db.exec(`SELECT * FROM documents WHERE title = '${title}'`);

  // DOĞRU
  const stmt = db.prepare('SELECT * FROM documents WHERE title = ?');
  const record = stmt.get(title);
  ```

### 5.2 Atomic Migrations
* Veritabanı şema değişiklikleri sadece `src/main/services/databaseService.ts` altındaki `migrations` dizisine yeni bir sürüm eklenerek yapılabilir.
* Her migration bir `version` (artışlı integer), `name` ve `up(db)` fonksiyonu içermelidir. Canlıdaki bir migration asla geriye dönük değiştirilemez.

### 5.3 Veri Bütünlüğü ve Transaction Kullanımı
* Birden fazla ilişkili tabloya yazma yapılan durumlarda (örneğin bir doküman silindiğinde okuma ilerlemesinin ve önbellek girdilerinin temizlenmesi) işlem `BEGIN IMMEDIATE TRANSACTION ... COMMIT` bloğu içinde çalıştırılmalıdır.

---

## 6. Test & Kalite Güvencesi Standartları

### 6.1 Vitest Birim ve Entegrasyon Testleri
* Tüm yardımcı fonksiyonlar (parsers, formatters, normalizers, hashers) %100 test kapsamına sahip olmalıdır.
* Test dosyaları `tests/` dizini altında `.test.ts` uzantısıyla yer almalıdır.
* Test senaryoları BDD (Behavior-Driven Development) formatında isimlendirilmelidir:
  ```typescript
  describe('normalizeTranslationPayload', () => {
    it('should map alternate keys "meaning" to "contextual_meaning"', () => {
      const input = { meaning: 'Bağlamsal anlam', definition: 'English def' };
      const result = normalizeTranslationPayload(input);
      expect(result.contextual_meaning).toBe('Bağlamsal anlam');
    });
  });
  ```

### 6.2 Pre-commit & Build Doğrulama
* Bir özellik veya düzeltme tamamlandığında aşağıdaki komutlar sıfır hata ile geçmelidir:
  1. `npm run typecheck` (Node, Web ve Test tsconfig'lerinin tamamı temiz olmalı).
  2. `npm run test` (Tüm Vitest testleri yeşil olmalı).
  3. `npm run build` (Tüm bundle'lar hatasız derlenmeli).

---

## 7. İsimlendirme Kuralları (Naming Conventions)

| Varlık Türü | Kural | Örnek |
| :--- | :--- | :--- |
| **Dosyalar (React Components)** | PascalCase | `TranslationPopup.tsx`, `DocumentsPage.tsx` |
| **Dosyalar (Utilities, Services, Hooks)** | camelCase | `documentService.ts`, `useHoverTranslation.ts` |
| **Dosyalar (Types & Schemas)** | camelCase / kebab-case | `types.ts`, `domain.ts` |
| **Değişkenler & Fonksiyonlar** | camelCase | `calculateHash`, `activeDocumentId` |
| **React Bileşenleri** | PascalCase | `VocabularyPage`, `ConfirmDialog` |
| **TypeScript Types & Interfaces** | PascalCase | `DocumentRecord`, `SaveVocabularyInput` |
| **Sabitler (Constants)** | UPPER_SNAKE_CASE | `MAX_RETRY_COUNT`, `DEFAULT_DEBOUNCE_MS` |
| **IPC Sabitleri** | camelCase (object key) | `IPC.dictionaryLookup` |
| **Veritabanı Tablo & Sütunları** | snake_case | `vocabulary_entries`, `context_hash` |
