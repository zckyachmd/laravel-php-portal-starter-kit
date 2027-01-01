import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuthLanguage } from '@/features/auth'
import type { AccountProfileCover } from '@/services/api/generated/accountProfileCover'
import type { AccountProfileCoverTemplate } from '@/services/api/generated/accountProfileCoverTemplate'
import {
  coverCrop,
  coverHeight,
  coverMaxBase64,
  coverSourceLimit,
  coverWidth,
  supportedCoverHeader,
  validCoverSource,
} from './profile-cover-crop'

const templates: ReadonlyArray<{
  id: AccountProfileCoverTemplate
  en: string
  idLabel: string
}> = [
  { id: 'slate-contour', en: 'Slate Contour', idLabel: 'Kontur Slate' },
  { id: 'warm-grid', en: 'Warm Grid', idLabel: 'Grid Hangat' },
  { id: 'horizon-arc', en: 'Horizon Arc', idLabel: 'Busur Horizon' },
  { id: 'monolith', en: 'Monolith', idLabel: 'Monolit' },
]

export function ProfileCover({
  cover,
  template = cover.template,
  draftImage,
  className = '',
}: {
  cover: AccountProfileCover
  template?: AccountProfileCoverTemplate
  draftImage?: string | null
  className?: string
}) {
  const src =
    typeof draftImage === 'string'
      ? 'data:image/jpeg;base64,' + draftImage
      : draftImage === undefined && cover.custom && cover.revision
        ? '/api/v1/account/profile/cover?revision=' +
          encodeURIComponent(cover.revision)
        : undefined
  const [failedSource, setFailedSource] = useState<string>()
  return (
    <div
      aria-hidden="true"
      className={'account-profile-cover relative overflow-hidden ' + className}
      data-template={template}
    >
      {src && failedSource !== src && (
        <img
          src={src}
          alt=""
          className="absolute inset-0 size-full object-cover"
          onError={() => setFailedSource(src)}
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  )
}

function CropDialog({
  bitmap,
  onClose,
  onApply,
  focusTrigger,
}: {
  bitmap: ImageBitmap
  onClose: () => void
  onApply: (image: string) => void
  focusTrigger: () => void
}) {
  const { t } = useAuthLanguage()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const [x, setX] = useState(50)
  const [y, setY] = useState(50)
  const [error, setError] = useState(false)
  const drag = useRef<{
    x: number
    y: number
    offsetX: number
    offsetY: number
  } | null>(null)
  const crop = coverCrop(bitmap.width, bitmap.height, zoom, x, y)
  function previewGeometry() {
    const width = 960
    const height = 320
    const scale = Math.min(width / bitmap.width, height / bitmap.height)
    return {
      width,
      height,
      scale,
      left: (width - bitmap.width * scale) / 2,
      top: (height - bitmap.height * scale) / 2,
    }
  }
  function drawPreview() {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    const { width, height, scale, left, top } = previewGeometry()
    const sx = left + crop.sx * scale
    const sy = top + crop.sy * scale
    const sw = crop.sw * scale
    const sh = crop.sh * scale
    context.fillStyle = '#20242c'
    context.fillRect(0, 0, width, height)
    context.drawImage(
      bitmap,
      left,
      top,
      bitmap.width * scale,
      bitmap.height * scale,
    )
    context.fillStyle = 'rgba(0,0,0,0.48)'
    context.fillRect(0, 0, width, sy)
    context.fillRect(0, sy + sh, width, height - sy - sh)
    context.fillRect(0, sy, sx, sh)
    context.fillRect(sx + sw, sy, width - sx - sw, sh)
    context.strokeStyle = '#ffffff'
    context.lineWidth = 2
    context.strokeRect(sx, sy, sw, sh)
    context.strokeStyle = 'rgba(255,255,255,0.55)'
    context.lineWidth = 1
    for (const part of [1 / 3, 2 / 3]) {
      context.beginPath()
      context.moveTo(sx + sw * part, sy)
      context.lineTo(sx + sw * part, sy + sh)
      context.moveTo(sx, sy + sh * part)
      context.lineTo(sx + sw, sy + sh * part)
      context.stroke()
    }
  }
  useLayoutEffect(() => {
    drawPreview()
  })
  const clamp = (n: number) => Math.max(0, Math.min(100, n))
  function move(event: PointerEvent<HTMLCanvasElement>) {
    const start = drag.current
    if (!start) return
    const rect = event.currentTarget.getBoundingClientRect()
    const { width, height, scale } = previewGeometry()
    if (bitmap.width > crop.sw)
      setX(
        clamp(
          start.offsetX -
            ((((event.clientX - start.x) / rect.width) * width) /
              scale /
              (bitmap.width - crop.sw)) *
              100,
        ),
      )
    if (bitmap.height > crop.sh)
      setY(
        clamp(
          start.offsetY -
            ((((event.clientY - start.y) / rect.height) * height) /
              scale /
              (bitmap.height - crop.sh)) *
              100,
        ),
      )
  }
  function reset() {
    setZoom(1)
    setX(50)
    setY(50)
    setError(false)
  }
  function apply() {
    try {
      const output = document.createElement('canvas')
      output.width = coverWidth
      output.height = coverHeight
      const context = output.getContext('2d')
      if (!context) throw Error()
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, coverWidth, coverHeight)
      context.drawImage(
        bitmap,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        coverWidth,
        coverHeight,
      )
      for (const quality of [0.9, 0.75, 0.6]) {
        const url = output.toDataURL('image/jpeg', quality)
        const encoded = url.slice('data:image/jpeg;base64,'.length)
        if (
          url.startsWith('data:image/jpeg;base64,') &&
          encoded.length <= coverMaxBase64
        ) {
          onApply(encoded)
          return
        }
      }
      setError(true)
    } catch {
      setError(true)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size="wide"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusTrigger()
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {t('Adjust cover image', 'Sesuaikan gambar sampul')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Position and zoom the image before applying the crop. Your original is not uploaded.',
              'Atur posisi dan perbesaran gambar sebelum menerapkan potongan. Gambar asli tidak diunggah.',
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 min-w-0">
          <div className="flex justify-between gap-2 text-xs text-muted-foreground">
            <span>{t('Cover preview', 'Pratinjau sampul')}</span>
            <span>1440 × 240 · 6:1</span>
          </div>
          <canvas
            ref={canvas}
            width={960}
            height={320}
            tabIndex={0}
            aria-label={t(
              'Crop preview; drag or use arrow keys to adjust position',
              'Pratinjau potongan; geser atau gunakan tombol panah untuk mengatur posisi',
            )}
            className="block w-full aspect-[3/1] rounded-md border bg-muted cursor-grab active:cursor-grabbing touch-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
            onKeyDown={(event) => {
              const step = event.shiftKey ? 10 : 2
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault()
                if (bitmap.width > crop.sw)
                  setX((value) =>
                    clamp(value + (event.key === 'ArrowLeft' ? -step : step)),
                  )
              } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault()
                if (bitmap.height > crop.sh)
                  setY((value) =>
                    clamp(value + (event.key === 'ArrowUp' ? -step : step)),
                  )
              }
            }}
            onPointerDown={(event) => {
              drag.current = {
                x: event.clientX,
                y: event.clientY,
                offsetX: x,
                offsetY: y,
              }
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={move}
            onPointerUp={() => {
              drag.current = null
            }}
            onPointerCancel={() => {
              drag.current = null
            }}
          />
          <label className="grid gap-2 text-sm">
            <span className="flex justify-between">
              {t('Zoom', 'Perbesaran')}{' '}
              <span className="tabular-nums">{zoom.toFixed(1)}×</span>
            </span>
            <input
              className="min-h-11 w-full accent-[var(--sidebar-primary)]"
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            {t(
              'Drag to reposition, or use arrow keys in the preview. This crop is only a preview until you save your profile.',
              'Geser untuk mengatur posisi, atau gunakan tombol panah pada pratinjau. Potongan ini belum tersimpan sampai profil disimpan.',
            )}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {t(
                'Could not create the cropped image. Try another image.',
                'Potongan gambar gagal dibuat. Coba gambar lain.',
              )}
            </p>
          )}
        </div>
        <DialogFooter className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={reset}
            className="col-span-2 min-h-11 justify-self-start sm:mr-auto sm:min-h-10"
          >
            {t('Reset', 'Atur ulang')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="min-h-11 sm:min-h-10"
          >
            {t('Cancel', 'Batal')}
          </Button>
          <Button
            type="button"
            onClick={apply}
            className="min-h-11 sm:min-h-10"
          >
            {t('Apply crop', 'Terapkan potongan')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ProfileCoverEditor({
  cover,
  template,
  draftImage,
  onChange,
  disabled,
  error,
}: {
  cover: AccountProfileCover
  template: AccountProfileCoverTemplate
  draftImage: string | null | undefined
  onChange: (
    template: AccountProfileCoverTemplate,
    image: string | null,
  ) => void
  disabled: boolean
  error?: string
}) {
  const { t } = useAuthLanguage()
  const input = useRef<HTMLInputElement>(null)
  const upload = useRef<HTMLButtonElement>(null)
  const active = useRef(true)
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null)
  const [loading, setLoading] = useState(false)
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(
    () => () => {
      bitmap?.close()
    },
    [bitmap],
  )
  const hasCustomDraft =
    typeof draftImage === 'string' || (draftImage === undefined && cover.custom)
  async function select(file: File | undefined) {
    if (!file) return
    setInvalid(false)
    setLoading(true)
    try {
      if (
        file.size === 0 ||
        file.size > coverSourceLimit ||
        !supportedCoverHeader(
          new Uint8Array(await file.slice(0, 12).arrayBuffer()),
        )
      )
        throw Error()
      const image = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      })
      if (!active.current || !validCoverSource(image.width, image.height)) {
        image.close()
        if (active.current) throw Error()
        return
      }
      setBitmap(image)
    } catch {
      if (active.current) setInvalid(true)
    } finally {
      if (active.current) setLoading(false)
    }
  }
  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label={t('Cover templates', 'Templat sampul')}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {templates.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={!hasCustomDraft && template === item.id}
            className="rounded-lg border p-2 text-left text-xs font-medium aria-pressed:border-ring aria-pressed:ring-1 aria-pressed:ring-ring disabled:opacity-50"
            disabled={disabled}
            onClick={() => onChange(item.id, null)}
          >
            <span
              className="account-profile-cover block aspect-[6/1] rounded-sm mb-1.5"
              data-template={item.id}
              aria-hidden="true"
            />
            {t(item.en, item.idLabel)}
          </button>
        ))}
      </div>
      {cover.upload_available && typeof createImageBitmap === 'function' && (
        <>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            ref={input}
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              void select(file)
            }}
          />
          <div className="flex flex-col sm:flex-row items-center gap-3 rounded-lg border border-dashed bg-muted/50 p-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="grid size-9 rounded-md bg-muted place-items-center shrink-0">
                <Upload className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium">
                  {t('Custom cover image', 'Gambar sampul kustom')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Optional · JPG, PNG or WebP · up to 5 MB · 1440 × 240.',
                    'Opsional · JPG, PNG atau WebP · maksimal 5 MB · 1440 × 240.',
                  )}
                </p>
              </div>
            </div>
            <Button
              type="button"
              ref={upload}
              aria-label={t('Upload cover image', 'Unggah gambar sampul')}
              disabled={disabled || loading}
              variant="outline"
              className="min-h-11 w-full sm:w-auto shrink-0"
              onClick={() => input.current?.click()}
            >
              {loading
                ? t('Reading image…', 'Membaca gambar…')
                : t('Upload image', 'Unggah gambar')}
            </Button>
          </div>
        </>
      )}
      {invalid && (
        <p role="alert" className="text-sm text-destructive">
          {t(
            'Use a valid JPG, PNG or WebP image, up to 5 MB and 6000 pixels per side.',
            'Gunakan JPG, PNG atau WebP yang valid, maksimal 5 MB dan 6000 piksel per sisi.',
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {bitmap && (
        <CropDialog
          bitmap={bitmap}
          onClose={() => setBitmap(null)}
          onApply={(encoded) => {
            onChange(template, encoded)
            setBitmap(null)
          }}
          focusTrigger={() => upload.current?.focus()}
        />
      )}
    </div>
  )
}
