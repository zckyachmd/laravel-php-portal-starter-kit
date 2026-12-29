import { useState } from 'react'
import { validPolicyUsername } from '@/features/account/api/username-policy'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { useAuthLanguage } from '@/features/auth'
import type { AuthenticationSettings } from '@/services/api/generated/authenticationSettings'

export function SecurityPolicyFields({
  value,
  disabled,
  change,
}: {
  value: AuthenticationSettings
  disabled: boolean
  change: (patch: Partial<AuthenticationSettings>) => void
}) {
  const { t } = useAuthLanguage()
  const [preview, setPreview] = useState('alex.rivera')
  const toggle = (
    id: string,
    label: string,
    description: string,
    checked: boolean,
    onChange: (value: boolean) => void,
  ) => (
    <div className="flex items-center justify-between gap-3 border-b py-3 last:border-0">
      <div className="min-w-0 space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={
          disabled ||
          (id === 'passkeys-enabled' && !value.passkeys_capable && !checked)
        }
        onCheckedChange={onChange}
      />
    </div>
  )
  const number = (
    id: string,
    label: string,
    n: number,
    min: number,
    max: number,
    onChange: (value: number) => void,
  ) => (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        type="number"
        id={id}
        min={min}
        max={max}
        value={Number.isNaN(n) ? '' : n}
        disabled={disabled}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        aria-invalid={!Number.isInteger(n) || n < min || n > max}
      />
    </div>
  )
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Card
        id="security-password"
        tabIndex={-1}
        className="gap-0 settings-panel scroll-mt-[var(--security-section-offset,80px)]"
      >
        <CardHeader className="border-b bg-muted/30 pb-3">
          <CardTitle>
            {t(
              'Password criteria & expiry',
              'Kriteria & kedaluwarsa kata sandi',
            )}
          </CardTitle>
          <CardDescription>
            {t(
              'Applies when users choose a new password.',
              'Berlaku saat pengguna memilih kata sandi baru.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 py-4">
          {number(
            'password-min',
            t('Minimum password length', 'Panjang minimum kata sandi'),
            value.password_min_length,
            12,
            64,
            (x) => change({ password_min_length: x }),
          )}
          <p className="text-xs text-muted-foreground">
            {t(
              'Whole number 12–64. Hard maximum 72 UTF-8 bytes; NUL is prohibited.',
              'Bilangan bulat 12–64. Maksimal 72 byte UTF-8; NUL dilarang.',
            )}
          </p>
          <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-1">
            <legend className="mb-2 text-sm font-medium">
              {t('Required characters', 'Karakter wajib')}
            </legend>
            {(
              [
                [
                  'password_require_uppercase',
                  t('Uppercase letter', 'Huruf kapital'),
                ],
                [
                  'password_require_lowercase',
                  t('Lowercase letter', 'Huruf kecil'),
                ],
                ['password_require_digit', t('Number', 'Angka')],
                ['password_require_symbol', t('Symbol', 'Simbol')],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex min-h-11 items-center gap-2 text-sm"
              >
                <Checkbox
                  checked={value[key]}
                  disabled={disabled}
                  onCheckedChange={(v) => change({ [key]: v === true })}
                />
                {label}
              </label>
            ))}
          </fieldset>
        </CardContent>
      </Card>
      <Card className="gap-0 settings-panel">
        <CardHeader className="border-b bg-muted/30 pb-3">
          <CardTitle>
            {t('Password expiry', 'Kedaluwarsa kata sandi')}
          </CardTitle>
          <CardDescription>
            {t(
              'Password age and first-login requirement.',
              'Usia kata sandi dan kewajiban login pertama.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 py-4">
          {toggle(
            'password-expiry',
            t('Password expiry', 'Kedaluwarsa kata sandi'),
            t(
              'Mandatory first-login changes remain independent.',
              'Perubahan wajib saat login pertama tetap terpisah.',
            ),
            value.password_expiry_days !== null,
            (x) => change({ password_expiry_days: x ? 90 : null }),
          )}
          {value.password_expiry_days !== null &&
            number(
              'password-expiry-days',
              t('Expiry in days', 'Kedaluwarsa dalam hari'),
              value.password_expiry_days,
              1,
              36500,
              (x) => change({ password_expiry_days: x }),
            )}
        </CardContent>
      </Card>
      <Card
        id="security-username"
        tabIndex={-1}
        className="gap-0 settings-panel scroll-mt-[var(--security-section-offset,80px)] xl:col-span-2"
      >
        <CardHeader className="border-b bg-muted/30 pb-3">
          <CardTitle>{t('Username', 'Nama pengguna')}</CardTitle>
          <CardDescription>
            {t(
              'Control sign-in and username changes.',
              'Atur masuk dan perubahan nama pengguna.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 py-4">
          {toggle(
            'username-sign-in',
            t('Allow username sign-in', 'Izinkan masuk dengan nama pengguna'),
            t(
              'Email remains available for sign-in.',
              'Email tetap tersedia untuk masuk.',
            ),
            value.allow_username_sign_in,
            (x) => change({ allow_username_sign_in: x }),
          )}
          {toggle(
            'username-edit',
            t('Allow username changes', 'Izinkan perubahan nama pengguna'),
            t(
              'Existing usernames are retained.',
              'Nama pengguna yang ada dipertahankan.',
            ),
            value.allow_username_edit,
            (x) => change({ allow_username_edit: x }),
          )}
          <SearchableOptionSelect
            label={t('Username format', 'Format nama pengguna')}
            messages={{
              select: t('Select', 'Pilih'),
              search: t('Search…', 'Cari…'),
              clear: t('Clear', 'Hapus'),
              clearSearch: t('Clear search', 'Hapus pencarian'),
              current: t('Current selection', 'Pilihan saat ini'),
              empty: t('No matching options', 'Tidak ditemukan'),
              count: (n: number) => t(n + ' options', n + ' pilihan'),
            }}
            options={[
              { value: 'standard', label: t('Standard', 'Standar') },
              {
                value: 'alphanumeric',
                label: t('Letters and numbers', 'Huruf dan angka'),
              },
              {
                value: 'underscore',
                label: t('Allow underscore', 'Izinkan garis bawah'),
              },
              {
                value: 'hyphen',
                label: t('Allow hyphen', 'Izinkan tanda hubung'),
              },
              {
                value: 'custom',
                label: t('Custom separators', 'Pemisah khusus'),
              },
            ]}
            value={value.username_pattern}
            disabled={disabled}
            allowClear={false}
            onChange={(x) => {
              if (
                x === 'standard' ||
                x === 'alphanumeric' ||
                x === 'underscore' ||
                x === 'hyphen' ||
                x === 'custom'
              )
                change({
                  username_pattern: x,
                  username_allowed_separators:
                    x === 'standard'
                      ? ['dot', 'underscore', 'hyphen']
                      : x === 'underscore'
                        ? ['underscore']
                        : x === 'hyphen'
                          ? ['hyphen']
                          : x === 'alphanumeric'
                            ? []
                            : value.username_allowed_separators,
                })
            }}
          />
          {value.username_pattern === 'custom' && (
            <fieldset className="flex flex-wrap gap-3">
              <legend className="mb-2 text-sm font-medium">
                {t('Allowed separators', 'Pemisah yang diizinkan')}
              </legend>
              {(['dot', 'underscore', 'hyphen'] as const).map((x) => (
                <label
                  key={x}
                  className="flex min-h-11 items-center gap-2 text-sm"
                >
                  <Checkbox
                    disabled={disabled}
                    checked={value.username_allowed_separators.includes(x)}
                    onCheckedChange={(v) =>
                      change({
                        username_allowed_separators: v
                          ? [...value.username_allowed_separators, x]
                          : value.username_allowed_separators.filter(
                              (a) => a !== x,
                            ),
                      })
                    }
                  />
                  {x === 'dot' ? '.' : x === 'underscore' ? '_' : '-'}
                </label>
              ))}
            </fieldset>
          )}
          <div className="grid grid-cols-2 gap-3">
            {number(
              'username-min',
              t('Minimum length', 'Panjang minimum'),
              value.username_min_length,
              3,
              Math.min(value.username_max_length, 32),
              (x) => change({ username_min_length: x }),
            )}
            {number(
              'username-max',
              t('Maximum length', 'Panjang maksimum'),
              value.username_max_length,
              Math.max(3, value.username_min_length),
              32,
              (x) => change({ username_max_length: x }),
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t(
              'Whole numbers 3–32; minimum must not exceed maximum. Existing usernames and generated handles are retained.',
              'Bilangan bulat 3–32; minimum tidak boleh melebihi maksimum. Nama pengguna yang ada dan nama yang dibuat otomatis dipertahankan.',
            )}
          </p>
          <div className="rounded-lg border bg-muted/25 p-3 space-y-2">
            <Label htmlFor="username-format-preview">
              {t('Format preview', 'Pratinjau format')}
            </Label>
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="text-muted-foreground">
                @
              </span>
              <Input
                id="username-format-preview"
                value={preview}
                maxLength={32}
                onChange={(e) => setPreview(e.target.value)}
                aria-describedby="username-preview-result"
              />
            </div>
            <p
              id="username-preview-result"
              role="status"
              className="text-xs font-medium"
            >
              {validPolicyUsername(preview, value)
                ? t('Matches format', 'Sesuai format')
                : t('Does not match format', 'Tidak sesuai format')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'Format only. Uniqueness is checked when a real username is saved.',
                'Hanya format. Keunikan diperiksa saat nama pengguna asli disimpan.',
              )}
            </p>
          </div>
        </CardContent>
      </Card>
      <Card
        id="security-passkeys"
        tabIndex={-1}
        className="gap-0 settings-panel xl:col-span-2 scroll-mt-[var(--security-section-offset,80px)]"
      >
        <CardHeader className="border-b bg-muted/30 pb-3">
          <CardTitle>{t('Passkeys', 'Passkey')}</CardTitle>
          <CardDescription>
            {t(
              'Manage availability of passkeys across this application.',
              'Kelola ketersediaan passkey pada aplikasi.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 py-4">
          <p className="text-sm text-muted-foreground">
            {value.passkeys_capable
              ? value.passkeys_enabled
                ? t(
                    'Passkeys available on supported devices.',
                    'Passkey tersedia di perangkat yang didukung.',
                  )
                : t(
                    'Passkeys are disabled by policy.',
                    'Passkey dinonaktifkan oleh kebijakan.',
                  )
              : t(
                  'Passkeys unavailable: deployment support is required.',
                  'Passkey tidak tersedia: dukungan instalasi diperlukan.',
                )}
          </p>
          {toggle(
            'passkeys-enabled',
            t('Enable passkeys', 'Aktifkan passkey'),
            !value.passkeys_capable
              ? t(
                  'Server support is unavailable. Existing credentials are retained.',
                  'Dukungan server tidak tersedia. Kredensial yang ada dipertahankan.',
                )
              : t(
                  'Existing credentials remain registered if disabled.',
                  'Kredensial yang ada tetap terdaftar jika dinonaktifkan.',
                ),
            value.passkeys_enabled,
            (x) => {
              if (!x || value.passkeys_capable) change({ passkeys_enabled: x })
            },
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 border-t pt-3">
              <p className="text-sm font-medium">
                {t('New passkeys', 'Passkey baru')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'Supported devices can sign in with a passkey when policy allows.',
                  'Perangkat yang didukung dapat masuk dengan passkey saat kebijakan mengizinkan.',
                )}
              </p>
            </div>
            <div className="space-y-1 border-t pt-3">
              <p className="text-sm font-medium">
                {t('Required verification', 'Verifikasi wajib')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'Global and targeted MFA, including enrolled required factors, remain independent.',
                  'MFA global dan bertarget, termasuk faktor wajib terdaftar, tetap terpisah.',
                )}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
