import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import { Camera, ImageIcon, Info, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuthLanguage } from '@/features/auth'
import { OwnAvatar } from './own-avatar'
import {
  avatarCrop,
  avatarSize,
  avatarMaxBase64,
  validAvatarSource,
} from './profile-avatar-crop'
import { supportedCoverHeader, coverSourceLimit } from './profile-cover-crop'
import type { AccountProfileAvatar } from '@/services/api/generated/accountProfileAvatar'

export function ProfileAvatarEditor({
  avatar,
  name,
  draft,
  onChange,
  disabled,
  onDialogActive,
  error,
}: {
  avatar: AccountProfileAvatar
  name: string
  draft: string | null | undefined
  onChange: (next: string | null) => void
  disabled: boolean
  onDialogActive: (active: boolean) => void
  error?: string
}) {
  const { t } = useAuthLanguage()
  const [open, setOpen] = useState(false),
    [bitmap, setBitmap] = useState<ImageBitmap | null>(null),
    [invalid, setInvalid] = useState(false),
    [loading, setLoading] = useState(false),
    [encodeError, setEncodeError] = useState(false)
  const [zoom, setZoom] = useState(1),
    [x, setX] = useState(50),
    [y, setY] = useState(50)
  const trigger = useRef<HTMLButtonElement>(null),
    input = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    preview = useRef<HTMLCanvasElement>(null)
  const lifecycle = useRef({ generation: 0, active: true })
  const drag = useRef<{
    x: number
    y: number
    offsetX: number
    offsetY: number
  } | null>(null)
  const upload =
    avatar.upload_available && typeof createImageBitmap === 'function'
  const revision = avatar.custom ? avatar.revision : null
  const hasPhoto =
    typeof draft === 'string' || (draft === undefined && avatar.custom)
  const allowed = upload || hasPhoto
  const crop = bitmap
    ? avatarCrop(bitmap.width, bitmap.height, zoom, x, y)
    : null
  const clamp = (v: number) => Math.max(0, Math.min(100, v))
  function reset() {
    setZoom(1)
    setX(50)
    setY(50)
    setEncodeError(false)
  }
  function close() {
    lifecycle.current.generation++
    setOpen(false)
    onDialogActive(false)
    setBitmap(null)
    setLoading(false)
    setInvalid(false)
    setEncodeError(false)
    reset()
  }
  useEffect(() => {
    const selection = lifecycle.current
    selection.active = true
    return () => {
      selection.active = false
      selection.generation++
      onDialogActive(false)
    }
  }, [onDialogActive])
  useEffect(() => () => bitmap?.close(), [bitmap])
  useLayoutEffect(() => {
    if (!bitmap) return
    const selected = avatarCrop(bitmap.width, bitmap.height, zoom, x, y)
    for (const node of [canvas.current, preview.current]) {
      const ctx = node?.getContext('2d')
      if (!ctx || !node) continue
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, node.width, node.height)
      ctx.drawImage(
        bitmap,
        selected.sx,
        selected.sy,
        selected.sw,
        selected.sh,
        0,
        0,
        node.width,
        node.height,
      )
    }
  }, [bitmap, zoom, x, y])
  async function select(file: File | undefined) {
    if (!file || !upload || disabled) return
    const token = ++lifecycle.current.generation
    setLoading(true)
    setInvalid(false)
    setBitmap(null)
    reset()
    try {
      if (
        !file.size ||
        file.size > coverSourceLimit ||
        !supportedCoverHeader(
          new Uint8Array(await file.slice(0, 12).arrayBuffer()),
        )
      )
        throw new Error()
      const image = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      })
      if (!lifecycle.current.active || lifecycle.current.generation !== token) {
        image.close()
        return
      }
      if (!validAvatarSource(image.width, image.height)) {
        image.close()
        throw new Error()
      }
      setBitmap(image)
    } catch {
      if (lifecycle.current.active && lifecycle.current.generation === token)
        setInvalid(true)
    } finally {
      if (lifecycle.current.active && lifecycle.current.generation === token)
        setLoading(false)
    }
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current || !crop || !bitmap) return
    const start = drag.current,
      rect = event.currentTarget.getBoundingClientRect()
    if (bitmap.width > crop.sw)
      setX(
        clamp(
          start.offsetX -
            ((((event.clientX - start.x) / rect.width) * crop.sw) /
              (bitmap.width - crop.sw)) *
              100,
        ),
      )
    if (bitmap.height > crop.sh)
      setY(
        clamp(
          start.offsetY -
            ((((event.clientY - start.y) / rect.height) * crop.sh) /
              (bitmap.height - crop.sh)) *
              100,
        ),
      )
  }
  function apply() {
    if (!bitmap || !crop || !upload || disabled) return
    try {
      const output = document.createElement('canvas')
      output.width = avatarSize
      output.height = avatarSize
      const ctx = output.getContext('2d')
      if (!ctx) throw new Error()
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, avatarSize, avatarSize)
      ctx.drawImage(
        bitmap,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        avatarSize,
        avatarSize,
      )
      const url = output.toDataURL('image/jpeg', 0.9),
        prefix = 'data:image/jpeg;base64,'
      if (
        !url.startsWith(prefix) ||
        url.length - prefix.length > avatarMaxBase64
      )
        throw new Error()
      onChange(url.slice(prefix.length))
      close()
    } catch {
      setEncodeError(true)
    }
  }
  const avatarMark = (
    <OwnAvatar
      name={name}
      revision={revision}
      draft={draft}
      className="size-16 border-3 border-card shadow-sm"
      fallbackClassName="text-lg"
    />
  )
  return (
    <>
      <div className="flex items-center gap-3 px-3 pb-3 min-w-0">
        {allowed ? (
          <button
            type="button"
            ref={trigger}
            aria-label={t('Edit profile photo', 'Ubah foto profil')}
            disabled={disabled}
            className="relative -mt-5 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:opacity-60"
            onClick={() => {
              setOpen(true)
              onDialogActive(true)
            }}
          >
            {avatarMark}
            <span className="absolute -right-0.5 bottom-0 grid size-6 place-items-center rounded-full border bg-card text-foreground shadow-xs">
              <Camera aria-hidden="true" className="size-3.5" />
            </span>
          </button>
        ) : (
          <div className="-mt-5 shrink-0">{avatarMark}</div>
        )}
        <div className="min-w-0 pt-1">
          <p className="font-semibold wrap-anywhere">{name}</p>
          <p className="text-xs text-muted-foreground wrap-anywhere">
            {draft !== undefined
              ? t('Photo draft · not saved', 'Draf foto · belum disimpan')
              : !upload && !hasPhoto
                ? t(
                    'Photo upload unavailable; initials remain.',
                    'Unggahan foto tidak tersedia; inisial dipertahankan.',
                  )
                : t('Edit profile photo', 'Ubah foto profil')}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="px-3 pb-3 text-xs text-destructive">
          {error}
        </p>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <DialogContent
          size={bitmap ? 'wide' : 'standard'}
          layout="scroll"
          className={
            bitmap ? 'max-w-[min(730px,calc(100%-1.5rem))]' : undefined
          }
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            trigger.current?.focus()
          }}
        >
          <DialogHeader className="border-b p-4 pr-12 md:p-5 md:pr-14">
            <DialogTitle>
              {bitmap
                ? t('Crop profile photo', 'Potong foto profil')
                : t('Profile photo', 'Foto profil')}
            </DialogTitle>
            <DialogDescription>
              {bitmap
                ? t(
                    'Position the image. The highlighted circle is your displayed avatar.',
                    'Atur posisi gambar. Lingkaran adalah avatar yang akan ditampilkan.',
                  )
                : t(
                    'Choose how your avatar appears in your profile.',
                    'Pilih tampilan avatar pada profil Anda.',
                  )}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <input
              hidden
              type="file"
              ref={input}
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                void select(file)
              }}
            />
            {loading ? (
              <p role="status" className="py-4 text-sm text-muted-foreground">
                {t('Reading image…', 'Membaca gambar…')}
              </p>
            ) : invalid ? (
              <>
                <div
                  role="alert"
                  className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"
                >
                  <Info
                    className="size-4 mt-0.5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold text-destructive">
                      {t(
                        'Image could not be opened',
                        'Gambar tidak dapat dibuka',
                      )}
                    </p>
                    <p className="text-muted-foreground">
                      {t(
                        'Use a valid JPG, PNG or WebP up to 5 MB and 6000 pixels per side.',
                        'Gunakan JPG, PNG atau WebP valid maksimal 5 MB dan 6000 piksel per sisi.',
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <OwnAvatar
                    name={name}
                    revision={revision}
                    draft={draft}
                    className="size-12"
                  />
                  <p className="text-sm text-muted-foreground">
                    {t(
                      'Your current photo or initials are unchanged.',
                      'Foto atau inisial saat ini tidak berubah.',
                    )}
                  </p>
                </div>
              </>
            ) : bitmap && crop ? (
              <>
                <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)] sm:gap-5 items-center">
                  <div className="min-w-0 space-y-2">
                    <div className="flex justify-between gap-2 text-xs">
                      <strong>{t('Crop', 'Potong')}</strong>
                      <span className="text-muted-foreground">
                        1:1 · 256 × 256
                      </span>
                    </div>
                    <div className="relative mx-auto w-full max-w-[220px] sm:max-w-[300px] aspect-square overflow-hidden rounded-lg border bg-muted">
                      <canvas
                        ref={canvas}
                        width={avatarSize}
                        height={avatarSize}
                        tabIndex={0}
                        aria-label={t(
                          'Crop preview; drag or use arrow keys to adjust position',
                          'Pratinjau potongan; geser atau gunakan tombol panah untuk mengatur posisi',
                        )}
                        className="size-full touch-none cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-ring"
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
                        onKeyDown={(e) => {
                          const step = e.shiftKey ? 10 : 2
                          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                            e.preventDefault()
                            setX((v) =>
                              clamp(v + (e.key === 'ArrowLeft' ? -step : step)),
                            )
                          } else if (
                            e.key === 'ArrowUp' ||
                            e.key === 'ArrowDown'
                          ) {
                            e.preventDefault()
                            setY((v) =>
                              clamp(v + (e.key === 'ArrowUp' ? -step : step)),
                            )
                          }
                        }}
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-[1px] rounded-full border-2 border-white/75 shadow-[0_0_0_100px_rgba(0,0,0,0.45)]"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'Drag to move or use arrow keys.',
                        'Geser atau gunakan tombol panah.',
                      )}
                    </p>
                  </div>
                  <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-col sm:justify-center sm:text-center sm:p-5">
                    <p className="text-sm font-semibold">
                      {t('Avatar preview', 'Pratinjau avatar')}
                    </p>
                    <canvas
                      ref={preview}
                      width={avatarSize}
                      height={avatarSize}
                      className="size-12 rounded-full object-cover sm:size-24"
                      aria-label={t(
                        'Circular avatar preview',
                        'Pratinjau avatar bundar',
                      )}
                    />
                    <p className="hidden sm:block text-xs text-muted-foreground">
                      {t('How your photo will appear.', 'Tampilan foto Anda.')}
                    </p>
                  </div>
                </div>
                <label className="grid gap-1 text-sm">
                  <span className="flex justify-between">
                    {t('Zoom', 'Perbesaran')}
                    <span className="tabular-nums">{zoom.toFixed(1)}×</span>
                  </span>
                  <input
                    className="min-h-11 w-full accent-[var(--sidebar-primary)]"
                    type="range"
                    min={1}
                    max={3}
                    step={0.1}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                  />
                </label>
                <div className="flex flex-wrap justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9"
                    onClick={reset}
                  >
                    <RefreshCw aria-hidden="true" />
                    {t('Reset crop', 'Atur ulang')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9"
                    disabled={!upload || disabled}
                    onClick={() => input.current?.click()}
                  >
                    <ImageIcon aria-hidden="true" />
                    {t('Choose another', 'Pilih lainnya')}
                  </Button>
                </div>
                <p className="flex items-start gap-2 text-xs text-muted-foreground">
                  <Info aria-hidden="true" className="size-4 shrink-0" />
                  {t(
                    'The original stays on your device. Apply only updates the profile draft.',
                    'Gambar asli tetap di perangkat Anda. Terapkan hanya memperbarui draf profil.',
                  )}
                </p>
                {encodeError && (
                  <p role="alert" className="text-xs text-destructive">
                    {t(
                      'Could not create the cropped image. Try another image.',
                      'Potongan gambar gagal dibuat. Coba gambar lain.',
                    )}
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <OwnAvatar
                    name={name}
                    revision={revision}
                    draft={draft}
                    className="size-20"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {t('Current selection', 'Pilihan saat ini')}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {draft !== undefined
                        ? t(
                            'Preview only · not saved yet',
                            'Pratinjau · belum disimpan',
                          )
                        : t('Your current avatar', 'Avatar saat ini')}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {upload
                    ? t(
                        'JPG, PNG or WebP · up to 5 MB. Crop before applying.',
                        'JPG, PNG atau WebP · maksimal 5 MB. Potong sebelum menerapkan.',
                      )
                    : t(
                        'Photo upload is unavailable on this installation.',
                        'Unggahan foto tidak tersedia pada instalasi ini.',
                      )}
                </p>
                {hasPhoto && (
                  <div className="flex items-center justify-between gap-3 border-t pt-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {t('Remove photo', 'Hapus foto')}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t(
                          'Return to your initials in this draft.',
                          'Kembali ke inisial pada draf ini.',
                        )}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      className="min-h-11 sm:min-h-9 text-destructive"
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        onChange(null)
                        close()
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                      {t('Remove', 'Hapus')}
                    </Button>
                  </div>
                )}
              </>
            )}
          </DialogBody>
          <DialogFooter layout="attached" className="account-action-row">
            <Button variant="outline" type="button" onClick={close}>
              {t('Cancel', 'Batal')}
            </Button>
            {bitmap ? (
              <Button
                type="button"
                disabled={!upload || disabled}
                onClick={apply}
              >
                {t('Apply crop', 'Terapkan potongan')}
              </Button>
            ) : upload ? (
              <Button
                type="button"
                disabled={loading || disabled}
                onClick={() => input.current?.click()}
              >
                <ImageIcon aria-hidden="true" />
                {invalid
                  ? t('Choose another', 'Pilih lainnya')
                  : t('Choose photo', 'Pilih foto')}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
