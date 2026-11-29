import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { app, BrowserWindow, dialog, protocol, session } from 'electron'
import { registerDocumentProtocol, registerAppProtocol } from './protocol'
import { registerIpcHandlers, type IpcServices } from './ipc'
import { installApplicationMenu } from './menu'
import { createMainWindow } from './window'
import { AIService } from './services/aiService'
import { CacheService } from './services/cacheService'
import { DatabaseService } from './services/databaseService'
import { DocumentService } from './services/documentService'
import { SettingsService } from './services/settingsService'
import { VocabularyService } from './services/vocabularyService'
import { ReadingService } from './services/readingService'

app.setName('Contextual')

const isE2E = process.env.CONTEXTUAL_E2E === '1'

const userDataOverride = process.env.CONTEXTUAL_USER_DATA_DIR
if (userDataOverride) {
  const dataDir = resolve(userDataOverride)
  mkdirSync(dataDir, { recursive: true })
  app.setPath('userData', dataDir)
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: 'contextual-doc',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

// Electron's sandbox applies to every renderer. The preload remains the only
// bridge to privileged functionality.
app.enableSandbox()

let mainWindow: BrowserWindow | null = null
let database: DatabaseService | null = null
let services: IpcServices | null = null
let databaseClosed = false

function cancelPendingWork(): void {
  services?.ai.cancelAll()
}

/**
 * Keep the database open while windows are closing. The reader saves its
 * final position during unmount and pagehide; closing the database in
 * `before-quit` would race that last progress write.
 */
function closeDatabase(): void {
  if (databaseClosed) return
  databaseClosed = true
  try {
    database?.close()
  } catch (error) {
    console.error('[contextual] database shutdown error:', error)
  }
}

async function initialize(): Promise<void> {
  app.setAboutPanelOptions({
    applicationName: 'Contextual',
    applicationVersion: app.getVersion(),
    copyright: 'A local-first English reading assistant.'
  })

  const dbPath =
    process.env.CONTEXTUAL_DB_PATH?.trim() ||
    join(app.getPath('userData'), 'contextual.db')

  database = new DatabaseService(dbPath)
  const settings = new SettingsService(database)
  const documents = new DocumentService(database)
  const vocabulary = new VocabularyService(database, settings)
  const cache = new CacheService(database)
  const ai = new AIService(settings, cache, vocabulary)
  const reading = new ReadingService(database)
  services = { documents, vocabulary, settings, cache, ai, reading }

  registerAppProtocol(join(__dirname, '../renderer'))
  registerDocumentProtocol(documents)
  registerIpcHandlers(services, () => mainWindow)
  installApplicationMenu()

  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setDevicePermissionHandler(() => false)

  mainWindow = createMainWindow()
  mainWindow.on('closed', () => {
    services?.ai.cancelAll()
    mainWindow = null
  })

  console.log(`[contextual] ready — data: ${app.getPath('userData')}`)
}

function showFatalStartupError(error: unknown): void {
  console.error('[contextual] startup failed:', error)
  dialog.showErrorBox(
    'Contextual could not start',
    'The application could not initialize its local library. Check that the application data folder is writable, then try again.'
  )
  app.quit()
}

const hasSingleInstanceLock = isE2E || app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    } else if (services) {
      mainWindow = createMainWindow()
    }
  })

  app.whenReady().then(initialize).catch(showFatalStartupError)

  app.on('activate', () => {
    if (!mainWindow && services) {
      mainWindow = createMainWindow()
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('before-quit', () => {
    cancelPendingWork()
  })

  app.on('will-quit', () => {
    closeDatabase()
  })
}
