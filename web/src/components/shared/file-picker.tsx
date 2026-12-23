import { useEffect, useId, useRef } from 'react'
import { FileIcon, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { mergeFiles } from './file-value'

function FilePreview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null)
  const isImage = file.type.startsWith('image/')
  useEffect(() => {
    if (!image.current || !isImage) return
    const element = image.current
    const source = URL.createObjectURL(file)
    element.src = source
    return () => {
      element.removeAttribute('src')
      URL.revokeObjectURL(source)
    }
  }, [file, isImage])
  return isImage ? (
    <img ref={image} alt="" className="size-10 rounded-md object-cover" />
  ) : (
    <span className="grid size-10 place-items-center rounded-md bg-muted">
      <FileIcon size={18} aria-hidden="true" />
    </span>
  )
}
export function FilePicker({
  label,
  files,
  onChange,
  multiple = false,
  preview = false,
  accept,
  disabled,
}: {
  label: string
  files: readonly File[]
  onChange: (files: File[]) => void
  multiple?: boolean
  preview?: boolean
  accept?: string
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="rounded-xl border border-dashed p-3">
        <label
          className={cn(
            'flex min-h-16 items-center gap-3 rounded-lg px-2 py-3 focus-within:ring-2 focus-within:ring-ring',
            disabled
              ? 'cursor-not-allowed opacity-50'
              : 'cursor-pointer hover:bg-muted',
          )}
        >
          <Upload
            className="size-5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <strong className="block text-sm font-medium">
              {multiple ? 'Choose files' : 'Choose a file'}
            </strong>
            <span className="block text-xs text-muted-foreground">
              {accept ? 'Allowed types: ' + accept : 'Select from your device'}
            </span>
          </span>
          <input
            id={id}
            type="file"
            aria-label={label}
            className="sr-only"
            accept={accept}
            multiple={multiple}
            disabled={disabled}
            onChange={(event) => {
              const next = Array.from(event.currentTarget.files ?? [])
              if (next.length) onChange(mergeFiles(files, next, multiple))
              event.currentTarget.value = ''
            }}
          />
        </label>
      </div>
      {files.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {files.map((file, index) => (
            <li
              key={file.name + '-' + file.lastModified + '-' + String(index)}
              className="flex min-w-0 items-center gap-2 p-2"
            >
              {preview && <FilePreview file={file} />}
              <span className="min-w-0 flex-1">
                <span
                  className="block truncate text-sm font-medium"
                  title={file.name}
                >
                  {file.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {Math.max(1, Math.round(file.size / 1024))} KB
                </span>
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={'Remove ' + file.name}
                disabled={disabled}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
