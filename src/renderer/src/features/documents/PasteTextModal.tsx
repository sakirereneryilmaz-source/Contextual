import type { JSX } from 'react'
import { useState } from 'react'
import { FilePlus2 } from 'lucide-react'
import { api, call, errorMessage } from '../../services/ipc'
import { useAppStore } from '../../stores/appStore'
import { useLibraryStore } from '../../stores/libraryStore'
import { toast } from '../../stores/toastStore'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'

interface PasteTextModalProps {
  open: boolean
  onClose: () => void
}

export function PasteTextModal({ open, onClose }: PasteTextModalProps): JSX.Element | null {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const openReader = useAppStore((state) => state.openReader)
  const loadLibrary = useLibraryStore((state) => state.load)

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    const cleanText = text.trim()
    if (!cleanText) {
      toast({ title: 'Metin gerekli', description: 'Lütfen okumak istediğiniz İngilizce metni yapıştırın.', variant: 'error' })
      return
    }
    const cleanTitle =
      title.trim() ||
      cleanText.split(/\s+/).slice(0, 6).join(' ').slice(0, 60) ||
      'Hızlı Okuma Metni'

    setSubmitting(true)
    try {
      const result = await call(() =>
        api.documents.createFromText({
          title: cleanTitle,
          text: cleanText
        })
      )
      await loadLibrary()
      setTitle('')
      setText('')
      onClose()
      openReader(result.document.id)
    } catch (error) {
      toast({ title: 'Belge oluşturulamadı', description: errorMessage(error), variant: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Metin Yapıştır / Makale Ekle"
      description="Herhangi bir İngilizce makale, hikaye veya metni yapıştırın; bağlamsal çeviri ve gramer analiziyle hemen okuyun."
      size="lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Başlık (İsteğe bağlı)</label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Örn: The Economist - AI Makalesi"
            maxLength={250}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">İngilizce Metin / Markdown</label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="İngilizce metni buraya yapıştırın..."
            rows={10}
            className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-faint outline-none transition-colors focus:border-accent/60"
            required
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-line/70 pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            İptal
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            <FilePlus2 size={14} aria-hidden />
            Kaydet ve Oku
          </Button>
        </div>
      </form>
    </Modal>
  )
}
