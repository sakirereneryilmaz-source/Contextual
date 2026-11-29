import { join } from 'node:path'
import { app, BrowserWindow, dialog, nativeTheme, shell } from 'electron'

export function createMainWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin'

  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    title: 'Contextual',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141614' : '#f6f4ef',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 20, y: 22 } : undefined,
    autoHideMenuBar: !isMac,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      navigateOnDragDrop: false,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  })

  window.once('ready-to-show', () => {
    window.show()
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    // Links inside PDFs are untrusted. Never open arbitrary external pages.
    if (url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    const current = window.webContents.getURL()
    if (url !== current) {
      event.preventDefault()
    }
  })

  window.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('[contextual] renderer process gone:', details)
    if (!app.isPackaged) return
    dialog.showErrorBox(
      'Contextual needs to restart',
      'The reading window stopped unexpectedly. Reopen Contextual to continue; your library and saved words are safe.'
    )
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void window.loadURL(devUrl).catch((error) => {
      console.error('[contextual] failed to load dev renderer:', error)
    })
  } else {
    void window.loadURL('app://bundle/index.html').catch((error) => {
      console.error('[contextual] failed to load renderer:', error)
      dialog.showErrorBox(
        'Could not open Contextual',
        'The application interface could not be loaded. Reinstall the application or run the development build again.'
      )
    })
  }

  return window
}
