import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { BrandStackArtwork } from './brand-stack-artwork'
import { Layers, X } from 'lucide-react'
import { useIsMobile } from '@/hooks/use-mobile'
import './branding-media.css'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuthLanguage } from '@/features/auth'
import { supportedCoverHeader } from '@/features/account/components/profile-cover-crop'

import { brandSpecs, draftBrandUrl, type BrandKind } from './brand-assets'

export function BrandMark({ src }: { src?: string }) {
  const [failed, setFailed] = useState<string>()
  return src && failed !== src ? (
    <img
      src={src}
      alt=""
      className="size-full object-contain rounded-[inherit]"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  ) : (
    <Layers aria-hidden="true" className="size-5" />
  )
}

export function BrandArtwork({
  src,
  children,
}: {
  src?: string
  children?: React.ReactNode
}) {
  const [failed, setFailed] = useState<string>()
  return src && failed !== src ? (
    <img
      src={src}
      alt=""
      className="absolute inset-0 size-full object-cover"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  ) : (
    children
  )
}

export function AuthPanelPreview({
  src,
  logoSrc,
  name,
  styles,
  compact = false,
  stretch = false,
}: {
  src?: string
  logoSrc?: string
  name: string
  styles?: CSSProperties
  compact?: boolean
  stretch?: boolean
}) {
  const { t } = useAuthLanguage()
  const [year] = useState(() => new Date().getFullYear())
  return (
    <div
      style={styles}
      className={
        'relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-white/15 p-5 text-white ' +
        (compact ? 'min-h-[220px]' : 'min-h-[240px] sm:min-h-[300px]') +
        (stretch ? ' flex-1' : '')
      }
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 grid place-items-center bg-[linear-gradient(145deg,var(--portal-auth-gradient-start,#405d83),var(--portal-auth-gradient-end,#21364f))]"
      >
        <BrandArtwork src={src}>
          <BrandStackArtwork className="max-h-[60%] w-[65%] max-w-[225px] -translate-y-2" />
        </BrandArtwork>
        <span className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(0_0_0/62%),transparent_40%,rgb(0_0_0/64%))]" />
      </div>
      <div className="relative flex items-center gap-2 font-semibold">
        <span className="grid size-7 shrink-0 place-items-center rounded-md border border-white/20 bg-white/10">
          <BrandMark src={logoSrc} />
        </span>
        <span className="min-w-0 break-words">{name}</span>
      </div>
      <p className="relative mt-auto pt-20 pb-3 text-lg font-semibold leading-tight tracking-tight sm:text-xl">
        {t('Your workspace, connected.', 'Ruang kerja Anda, terhubung.')}
      </p>
      <div className="relative flex min-w-0 justify-between gap-2 border-t border-white/25 pt-3 text-xs text-white">
        <span className="min-w-0 break-words">
          © {year} {name}
        </span>
        <span className="shrink-0">{t('Help', 'Bantuan')}</span>
      </div>
    </div>
  )
}

export function BrandImageEditor({
  kind,
  revision,
  draft,
  disabled,
  uploadAvailable,
  change,
  brandName,
  brandTagline,
}: {
  kind: BrandKind
  revision: string | null
  draft?: string | null
  disabled: boolean
  uploadAvailable: boolean
  change: (image: string | null) => void
  brandName?: string
  brandTagline?: string
}) {
  const { t } = useAuthLanguage()
  const input = useRef<HTMLInputElement>(null)
  const [bitmap, setBitmap] = useState<ImageBitmap>()
  const [fileName, setFileName] = useState('')
  const [cropRevision, setCropRevision] = useState(0)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  const generation = useRef(0)
  const src = draftBrandUrl(kind, draft, revision)
  useEffect(
    () => () => {
      bitmap?.close()
    },
    [bitmap],
  )
  useEffect(
    () => () => {
      generation.current++
    },
    [],
  )
  async function select(file: File | undefined) {
    if (!file || disabled || !uploadAvailable) return
    const token = ++generation.current
    setError(false)
    setLoading(true)
    let image: ImageBitmap | undefined
    try {
      if (
        file.size > 5 * 1024 * 1024 ||
        !supportedCoverHeader(
          new Uint8Array(await file.slice(0, 12).arrayBuffer()),
        )
      )
        throw Error()
      image = await createImageBitmap(file)
      if (
        image.width < 64 ||
        image.height < 64 ||
        image.width > 6000 ||
        image.height > 6000 ||
        image.width * image.height > 24_000_000
      )
        throw Error()
      if (token !== generation.current) return
      setBitmap(image)
      setFileName(file.name)
      setCropRevision(token)
      image = undefined
    } catch {
      if (token === generation.current) setError(true)
    } finally {
      image?.close()
      if (token === generation.current) setLoading(false)
    }
  }
  function closeCrop() {
    generation.current++
    setLoading(false)
    setBitmap(undefined)
    setError(false)
  }
  const controls = (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      {uploadAvailable && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
          disabled={disabled || loading}
          onClick={() => input.current?.click()}
        >
          {kind === 'logo'
            ? t('Change logo', 'Ganti logo')
            : t('Change image', 'Ganti gambar')}
        </Button>
      )}
      {src && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
          disabled={disabled || loading}
          onClick={() => change(null)}
        >
          {t('Remove', 'Hapus')}
        </Button>
      )}
    </div>
  )
  return (
    <div className="space-y-3 min-w-0">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => {
          const f = event.target.files?.[0]
          event.target.value = ''
          void select(f)
        }}
      />
      {kind === 'logo' ? (
        <div className="flex min-w-0 flex-col items-stretch justify-between gap-3 rounded-lg border bg-accent/35 p-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <BrandMark src={src} />
            </span>
            <div className="min-w-0">
              <strong className="block break-words text-sm font-semibold">
                {brandName || t('Application', 'Aplikasi')}
              </strong>
              <p className="break-words text-xs text-muted-foreground">
                {brandTagline}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {t('Favicon follows this logo.', 'Favicon mengikuti logo ini.')}
              </p>
            </div>
          </div>
          {controls}
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border bg-muted/35 p-3">
          <div className="flex min-w-0 flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div
                className="relative grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-md border bg-[var(--portal-highlight-surface)] text-[var(--portal-highlight-fg)]"
                aria-hidden="true"
              >
                <BrandArtwork src={src}>
                  <BrandStackArtwork className="w-12" />
                </BrandArtwork>
              </div>
              <div className="min-w-0">
                <strong className="block text-sm">
                  {t('Sign-in artwork', 'Ilustrasi masuk')}
                </strong>
                <p className="text-xs text-muted-foreground">
                  {src
                    ? t('Custom image', 'Gambar khusus')
                    : t('Built-in artwork', 'Ilustrasi bawaan')}
                </p>
              </div>
            </div>
            {controls}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              'On mobile sign-in, only the brand name and logo appear.',
              'Saat masuk di ponsel, hanya nama dan logo merek yang tampil.',
            )}
          </p>
        </div>
      )}
      {!uploadAvailable && (
        <p className="text-xs text-muted-foreground">
          {t(
            'Image upload is unavailable on this installation.',
            'Unggah gambar tidak tersedia pada instalasi ini.',
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(
            'Choose a valid JPG, PNG or WebP within 5 MB.',
            'Pilih JPG, PNG, atau WebP yang valid maksimal 5 MB.',
          )}
        </p>
      )}
      {bitmap && (
        <BrandCrop
          key={cropRevision}
          kind={kind}
          bitmap={bitmap}
          fileName={fileName}
          loading={loading}
          fileError={error}
          brandName={brandName}
          chooseFile={select}
          close={closeCrop}
          apply={(image) => {
            change(image)
            closeCrop()
          }}
        />
      )}
    </div>
  )
}

function BrandCrop({
  kind,
  bitmap,
  fileName,
  loading,
  fileError,
  brandName,
  chooseFile,
  close,
  apply,
}: {
  kind: BrandKind
  bitmap: ImageBitmap
  fileName: string
  loading: boolean
  fileError: boolean
  brandName?: string
  chooseFile: (file: File | undefined) => Promise<void>
  close: () => void
  apply: (image: string) => void
}) {
  const { t } = useAuthLanguage()
  const mobile = useIsMobile()
  const fullscreen = mobile && kind === 'artwork'
  const nextFile = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const { width, height, mime } = brandSpecs[kind]
  const canvas = useRef<HTMLCanvasElement>(null)
  const [year] = useState(() => new Date().getFullYear())
  const [zoom, setZoom] = useState(1),
    [x, setX] = useState(50),
    [y, setY] = useState(50),
    [contrast, setContrast] = useState(0)
  const [dark, setDark] = useState(false),
    [invalid, setInvalid] = useState(false)
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const factor = Math.max(width / bitmap.width, height / bitmap.height) * zoom
    const sw = Math.min(bitmap.width, width / factor),
      sh = Math.min(bitmap.height, height / factor)
    ctx.clearRect(0, 0, width, height)
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.drawImage(
      bitmap,
      ((bitmap.width - sw) * x) / 100,
      ((bitmap.height - sh) * y) / 100,
      sw,
      sh,
      0,
      0,
      width,
      height,
    )
    if (kind === 'artwork' && contrast > 0) {
      ctx.fillStyle = 'rgba(0,0,0,' + contrast / 100 + ')'
      ctx.fillRect(0, 0, width, height)
    }
  }, [bitmap, width, height, mime, zoom, x, y, kind, contrast])
  function submit() {
    try {
      for (const quality of [0.9, 0.75, 0.6, 0.45]) {
        const prefix = 'data:' + mime + ';base64,'
        const url = canvas.current?.toDataURL(mime, quality)
        if (url?.startsWith(prefix) && url.length - prefix.length <= 699052) {
          apply(url.slice(prefix.length))
          return
        }
      }
    } catch {
      /* Report a local crop error. */
    }
    setInvalid(true)
  }
  const cropBody = (
    <div
      className={
        fullscreen
          ? 'brand-artwork-mobile-grid'
          : 'grid gap-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start'
      }
    >
      <div
        className={
          fullscreen ? 'brand-artwork-mobile-preview' : 'space-y-2 min-w-0'
        }
      >
        <div
          className={
            fullscreen
              ? 'hidden'
              : 'flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground'
          }
        >
          <span>
            {width} × {height}
          </span>
          {kind === 'logo' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDark(!dark)}
              aria-pressed={dark}
            >
              {dark
                ? t('Light preview', 'Pratinjau terang')
                : t('Dark preview', 'Pratinjau gelap')}
            </Button>
          )}
        </div>
        <div
          className={
            (fullscreen
              ? 'brand-artwork-mobile-frame '
              : 'grid place-items-center rounded-lg border p-3 ') +
            (kind === 'artwork'
              ? 'bg-muted'
              : dark
                ? 'bg-slate-950'
                : 'bg-white')
          }
        >
          <canvas
            ref={canvas}
            width={width}
            height={height}
            aria-label={t('Cropped image preview', 'Pratinjau potongan gambar')}
            className={
              fullscreen
                ? 'block w-full h-auto object-contain'
                : 'block max-h-40 w-auto max-w-full object-contain sm:max-h-64'
            }
          />
          {fullscreen && (
            <div aria-hidden="true" className="brand-artwork-preview-copy">
              <span>{brandName}</span>
              <strong>
                {t(
                  'Your workspace, connected.',
                  'Ruang kerja Anda, terhubung.',
                )}
              </strong>
              <small>
                © {year} {brandName}
              </small>
            </div>
          )}
        </div>
        <p
          className={
            fullscreen
              ? 'text-center text-xs text-muted-foreground'
              : 'text-xs text-muted-foreground'
          }
        >
          {fullscreen
            ? t('Portrait preview · 4:5', 'Pratinjau potret · 4:5')
            : t(
                'Preview of the saved crop.',
                'Pratinjau potongan yang akan disimpan.',
              )}
        </p>
      </div>
      <div
        className={
          fullscreen
            ? 'brand-artwork-mobile-controls'
            : 'rounded-lg border bg-muted/30 p-3 space-y-2 min-w-0'
        }
      >
        {(
          [
            ['Zoom', 'Perbesaran', zoom, setZoom, 1, 3, 0.1],
            [
              'Horizontal focal point',
              'Titik fokus horizontal',
              x,
              setX,
              0,
              100,
              1,
            ],
            [
              'Vertical focal point',
              'Titik fokus vertikal',
              y,
              setY,
              0,
              100,
              1,
            ],
          ] as const
        ).map(([en, id, value, set, min, max, step]) => (
          <label key={en} className="grid gap-1 text-sm">
            <span
              className={fullscreen ? 'flex justify-between gap-2' : undefined}
            >
              {t(en, id)}
              {fullscreen && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  {en === 'Zoom' ? Math.round(value * 100) : value}%
                </span>
              )}
            </span>
            <input
              type="range"
              className="w-full min-h-11 accent-[var(--sidebar-primary)]"
              min={min}
              max={max}
              step={step}
              value={value}
              onChange={(event) => set(Number(event.target.value))}
            />
          </label>
        ))}
        {kind === 'artwork' && (
          <label className="grid gap-1 text-sm">
            <span className="flex justify-between gap-2">
              {t('Contrast overlay', 'Lapisan kontras')}
              <span className="text-xs text-muted-foreground tabular-nums">
                {contrast}%
              </span>
            </span>
            <input
              type="range"
              className="w-full min-h-11 accent-[var(--sidebar-primary)]"
              min={0}
              max={60}
              step={5}
              value={contrast}
              onChange={(event) => setContrast(Number(event.target.value))}
            />
          </label>
        )}
        {fullscreen && (
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t(
              'Keep the logo and text readable. Applying only updates the draft.',
              'Pastikan logo dan teks terbaca. Terapkan hanya memperbarui draf.',
            )}
          </p>
        )}
      </div>
      {invalid && (
        <p role="alert" className="text-sm text-destructive">
          {t(
            'This crop exceeds the image limit. Choose another image.',
            'Potongan melebihi batas gambar. Pilih gambar lain.',
          )}
        </p>
      )}
    </div>
  )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        size={fullscreen ? 'full' : 'wide'}
        className={fullscreen ? 'brand-artwork-fullscreen' : undefined}
        showCloseButton={!fullscreen}
        onOpenAutoFocus={
          fullscreen
            ? (event) => {
                event.preventDefault()
                title.current?.focus()
              }
            : undefined
        }
      >
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1}>
            {kind === 'logo'
              ? t('Crop logo', 'Potong logo')
              : t('Crop sign-in artwork', 'Potong ilustrasi masuk')}
          </DialogTitle>
          <DialogDescription>
            {fullscreen
              ? t(
                  'Adjust the portrait framing and text contrast.',
                  'Atur bingkai potret dan kontras teks.',
                )
              : t(
                  'Your original stays on this device. Apply creates a draft only.',
                  'Gambar asli tetap di perangkat ini. Terapkan hanya membuat draf.',
                )}
          </DialogDescription>
          {fullscreen && (
            <DialogClose asChild>
              <Button
                variant="ghost"
                size="icon"
                className="brand-artwork-close"
                aria-label={t('Close crop dialog', 'Tutup dialog potong')}
              >
                <X aria-hidden="true" />
              </Button>
            </DialogClose>
          )}
        </DialogHeader>
        {fullscreen ? (
          <DialogBody className="brand-artwork-mobile-body">
            <div className="brand-artwork-source">
              <div className="min-w-0">
                <strong className="text-sm font-semibold">
                  {t('Background image', 'Gambar latar')}
                </strong>
                <p className="text-xs text-muted-foreground">
                  {t('JPG, PNG or WebP', 'JPG, PNG, atau WebP')}
                </p>
              </div>
              <input
                ref={nextFile}
                hidden
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const f = event.target.files?.[0]
                  event.target.value = ''
                  void chooseFile(f)
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => nextFile.current?.click()}
              >
                {t('Choose image', 'Pilih gambar')}
              </Button>
              <p className="col-span-full text-xs text-muted-foreground break-all">
                {fileName}
              </p>
              {fileError && (
                <p
                  role="alert"
                  className="col-span-full text-xs text-destructive"
                >
                  {t(
                    'Choose a valid JPG, PNG or WebP within 5 MB.',
                    'Pilih JPG, PNG, atau WebP yang valid maksimal 5 MB.',
                  )}
                </p>
              )}
            </div>
            {cropBody}
          </DialogBody>
        ) : (
          cropBody
        )}
        <DialogFooter
          className={fullscreen ? 'brand-artwork-mobile-footer' : undefined}
        >
          <Button variant="outline" onClick={close}>
            {t('Cancel', 'Batal')}
          </Button>
          <Button onClick={submit} disabled={loading}>
            {fullscreen
              ? t('Apply image', 'Terapkan gambar')
              : t('Apply crop', 'Terapkan potongan')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
