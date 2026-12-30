import { Link, useSearch } from '@tanstack/react-router'
import { ArrowLeft, ChevronRight, CircleHelp, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { usePageFilters } from '@/hooks/use-page-filters'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { useAuthLanguage } from '../components/auth-language-context'
import { useSessionIdentity } from '../components/auth-session-context'
import { helpPageFilters, validateHelpSearch } from '../api/session-state'
import { matchesGuideTopic } from '../guide-access'
import { guideGroups, guideTopics, type GuideTopic } from '../guide-topics'
import { InstallArticle, StepList } from './help-page'

type Translation = (en: string, id: string) => string

function GuideBack({ query, t }: { query: string; t: Translation }) {
  return (
    <Button variant="text" asChild className="-ml-2 min-h-11 gap-2 px-2">
      <Link to="/guide" search={{ topic: undefined, q: query || undefined }}>
        <ArrowLeft aria-hidden="true" />
        {t('Back to Guide', 'Kembali ke Panduan')}
      </Link>
    </Button>
  )
}

function TopicCard({ item, query }: { item: GuideTopic; query: string }) {
  return (
    <Card className="min-w-0 gap-0 py-0 shadow-none transition-colors motion-reduce:transition-none hover:border-ring/50 focus-within:border-ring">
      <CardContent className="flex min-w-0 flex-1 p-0">
        <Link
          to="/guide"
          search={{ topic: item.key, q: query || undefined }}
          className="group flex min-w-0 w-full items-start gap-3 rounded-xl p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
            <item.icon aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="break-words text-sm font-semibold leading-5">
              {item.title}
            </h3>
            <p className="break-words text-sm leading-relaxed text-muted-foreground">
              {item.description}
            </p>
          </div>
          <ChevronRight
            aria-hidden="true"
            className="mt-1 size-4 shrink-0 text-muted-foreground"
          />
        </Link>
      </CardContent>
    </Card>
  )
}

function GuideSupport({ t }: { t: Translation }) {
  const descriptor = useApplicationDescriptor()
  const address = descriptor.data?.support_email
  return (
    <article className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {t('Get support', 'Dapatkan bantuan')}
      </h1>
      <Card className="gap-0 py-0">
        <CardContent className="space-y-3 p-4 sm:p-6">
          <p className="font-medium">
            {t('Contact your organization', 'Hubungi organisasi Anda')}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t(
              'Describe the page and action, the time when it happened, and the visible error. If access is unavailable, contact the administrator responsible for your account.',
              'Jelaskan halaman dan tindakan, waktu kejadian, serta kesalahan yang terlihat. Jika akses tidak tersedia, hubungi administrator yang bertanggung jawab atas akun Anda.',
            )}
          </p>
          {address ? (
            <a
              className="inline-flex min-h-11 items-center break-all text-sm font-medium text-primary underline"
              href={
                'mailto:' + address.split('@').map(encodeURIComponent).join('@')
              }
            >
              {address}
            </a>
          ) : (
            <p className="text-sm font-medium">
              {t(
                'Use your established support channel.',
                'Gunakan kanal bantuan resmi Anda.',
              )}
            </p>
          )}
          <p className="border-t pt-3 text-sm leading-relaxed text-muted-foreground">
            {t(
              'Never include passwords, passkey verification details, authentication secrets or recovery codes in a support request.',
              'Jangan sertakan kata sandi, detail verifikasi passkey, rahasia autentikasi, atau kode pemulihan dalam permintaan bantuan.',
            )}
          </p>
        </CardContent>
      </Card>
    </article>
  )
}

function GuideArticle({
  item,
  items,
  query,
  t,
  teamContextEnabled,
}: {
  item: GuideTopic
  items: GuideTopic[]
  query: string
  t: Translation
  teamContextEnabled: boolean
}) {
  const group = guideGroups.find((group) => group.key === item.group)!
  const groupTitle =
    group.key === 'management' && !teamContextEnabled
      ? t('Management', 'Pengelolaan')
      : t(group.title[0], group.title[1])
  const related = items
    .filter((other) => other.key !== item.key && other.group === item.group)
    .slice(0, 4)
  const onThisPage = (
    <>
      <a
        href={item.key === 'install' ? '#install-device' : '#article-steps'}
        className="block min-h-11 py-2 text-sm hover:text-primary"
      >
        {item.key === 'install'
          ? t('Install on your device', 'Pasang pada perangkat Anda')
          : t('What to do', 'Langkah yang perlu dilakukan')}
      </a>
      {item.key === 'install' && (
        <a
          href="#after-install"
          className="block min-h-11 py-2 text-sm hover:text-primary"
        >
          {t('After installation', 'Setelah pemasangan')}
        </a>
      )}
    </>
  )
  return (
    <div className="grid min-w-0 gap-7 lg:grid-cols-[minmax(0,1fr)_220px] lg:gap-10">
      <article className="min-w-0 max-w-3xl space-y-6">
        <header className="space-y-3">
          <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Link
              to="/guide"
              search={{ topic: undefined, q: query || undefined }}
              className="hover:text-primary"
            >
              {t('Guide', 'Panduan')}
            </Link>
            <ChevronRight aria-hidden="true" className="size-3" />
            {groupTitle}
          </p>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <item.icon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">
                {item.title}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                {item.description}
              </p>
            </div>
          </div>
        </header>
        <details className="rounded-lg border bg-card px-3 py-1 lg:hidden">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
            {t('On this page', 'Pada halaman ini')}
          </summary>
          <nav className="border-t text-muted-foreground">{onThisPage}</nav>
        </details>
        {item.key === 'install' ? (
          <InstallArticle t={t} />
        ) : (
          <Card className="gap-0 py-0">
            <CardContent className="min-w-0 space-y-5 p-4 sm:p-6">
              <section id="article-steps" className="scroll-mt-4 space-y-4">
                <h2 className="text-base font-semibold tracking-tight">
                  {t('What to do', 'Langkah yang perlu dilakukan')}
                </h2>
                <StepList steps={item.steps} />
              </section>
            </CardContent>
          </Card>
        )}
        {related.length > 0 && (
          <section className="space-y-3 lg:hidden">
            <h2 className="font-semibold">
              {t('Related topics', 'Topik terkait')}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {related.map((other) => (
                <TopicCard key={other.key} item={other} query={query} />
              ))}
            </div>
          </section>
        )}
        <div className="flex items-center gap-2 border-t pt-3">
          <CircleHelp
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
          <Link
            to="/guide"
            search={{ topic: 'support', q: query || undefined }}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium hover:underline"
          >
            {t('Still need help?', 'Masih perlu bantuan?')}{' '}
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </article>
      <aside className="hidden lg:block">
        <div className="sticky top-6 space-y-6 border-l pl-5">
          <nav aria-label={t('On this page', 'Pada halaman ini')}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('On this page', 'Pada halaman ini')}
            </h2>
            <div className="mt-2 text-muted-foreground">{onThisPage}</div>
          </nav>
          {related.length > 0 && (
            <nav aria-label={t('Related topics', 'Topik terkait')}>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('Related topics', 'Topik terkait')}
              </h2>
              <div className="mt-2">
                {related.map((other) => (
                  <Link
                    key={other.key}
                    to="/guide"
                    search={{ topic: other.key, q: query || undefined }}
                    className="flex min-h-11 items-center gap-2 py-2 text-sm hover:text-primary"
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {other.title}
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-3 shrink-0"
                    />
                  </Link>
                ))}
              </div>
            </nav>
          )}
        </div>
      </aside>
    </div>
  )
}

export function GuidePage() {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  // The shell owns this query. Observe the existing result, including an empty
  // successful list; a Teams-OFF installation's unavailable route is not a team audience.
  const workspaceList = useWorkspaceList(true)
  const { topic } = useSearch({ strict: false })
  const filters = usePageFilters(helpPageFilters, validateHelpSearch)
  const query = filters.value.q
  const setQuery = filters.bind('q').onChange
  const teamContextEnabled =
    session.state === 'team_workspace' ||
    (workspaceList.isSuccess && !workspaceList.isError)
  const items = guideTopics(t, {
    state: session.state,
    capabilities: session.capabilities,
    teamsEnabled: workspaceList.isSuccess && !workspaceList.isError,
  })
  const active = items.find((item) => item.key === topic)
  const isSearching = !!query.trim()
  const matched = items.filter((item) => matchesGuideTopic(item, query))
  const pendingTeamTopic =
    !!topic &&
    !active &&
    session.state === 'authenticated' &&
    workspaceList.isPending &&
    ['workspace', 'teams', 'roles'].includes(topic)
  return (
    <div
      data-guide-page
      className="mx-auto w-full min-w-0 max-w-[1240px] space-y-6 px-4 py-5 sm:px-6 sm:py-7 lg:px-8"
    >
      {topic && (
        <>
          <GuideBack query={query} t={t} />
          {active ? (
            <GuideArticle
              item={active}
              items={items}
              query={query}
              t={t}
              teamContextEnabled={teamContextEnabled}
            />
          ) : topic === 'support' ? (
            <GuideSupport t={t} />
          ) : pendingTeamTopic ? (
            <div
              role="status"
              aria-busy="true"
              aria-label={t('Checking guide topics', 'Memeriksa topik panduan')}
              className="max-w-3xl space-y-4"
            >
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-52 w-full" />
            </div>
          ) : (
            <Card className="max-w-2xl gap-0 py-0">
              <CardContent className="space-y-2 p-5">
                <h1 className="text-lg font-semibold">
                  {t('Topic not available', 'Topik tidak tersedia')}
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t(
                    'This guide topic is not available in your current account or product configuration.',
                    'Topik panduan ini tidak tersedia pada akun atau konfigurasi produk Anda saat ini.',
                  )}
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}
      {!topic && (
        <>
          <header className="flex min-w-0 flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {t('Guide', 'Panduan')}
              </h1>
              <p className="max-w-[64ch] text-sm leading-relaxed text-muted-foreground">
                {t(
                  'Find practical steps for the account features, workspace and modules available to you.',
                  'Temukan langkah praktis untuk fitur akun, ruang kerja, dan modul yang tersedia bagi Anda.',
                )}
              </p>
            </div>
            <div className="relative w-full max-w-full shrink-0 sm:w-72">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label={t('Search guide topics', 'Cari topik panduan')}
                placeholder={t('Search guide…', 'Cari panduan…')}
                className="min-h-11 bg-card pl-10 pr-11"
                value={query}
                maxLength={120}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <Button
                  type="button"
                  variant="text"
                  size="icon"
                  aria-label={t('Clear search', 'Hapus pencarian')}
                  className="absolute right-0 top-0 size-11"
                  onClick={() => setQuery('')}
                >
                  <X aria-hidden="true" />
                </Button>
              )}
            </div>
          </header>
          <div className="space-y-8">
            {isSearching && (
              <p
                role="status"
                className="text-sm font-medium text-muted-foreground"
              >
                {matched.length} {t('matching topics', 'topik yang cocok')}
              </p>
            )}
            {matched.length === 0 ? (
              <Card className="gap-0 py-0">
                <CardContent className="flex flex-col items-center gap-2 px-5 py-10 text-center">
                  <Search
                    className="size-6 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <h2 className="font-semibold">
                    {t('No matching topics', 'Tidak ada topik yang cocok')}
                  </h2>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    {t(
                      'Try another term, such as a module or account action.',
                      'Coba istilah lain, seperti modul atau tindakan akun.',
                    )}
                  </p>
                  <Button
                    variant="text"
                    className="min-h-11"
                    onClick={() => setQuery('')}
                  >
                    {t('Clear search', 'Hapus pencarian')}
                  </Button>
                </CardContent>
              </Card>
            ) : (
              guideGroups.map((group) => {
                const members = matched.filter(
                  (item) => item.group === group.key,
                )
                if (!members.length) return null
                return (
                  <section
                    key={group.key}
                    aria-labelledby={'guide-group-' + group.key}
                    className="min-w-0 space-y-3"
                  >
                    <div className="space-y-1">
                      <h2
                        id={'guide-group-' + group.key}
                        className="text-base font-semibold"
                      >
                        {group.key === 'management' && !teamContextEnabled
                          ? t('Management', 'Pengelolaan')
                          : t(group.title[0], group.title[1])}
                      </h2>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {group.key === 'management' && !teamContextEnabled
                          ? t(
                              'Review registered accounts, role definitions and modules.',
                              'Tinjau akun terdaftar, definisi peran, dan modul.',
                            )
                          : t(group.description[0], group.description[1])}
                      </p>
                    </div>
                    <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {members.map((item) => (
                        <TopicCard key={item.key} item={item} query={query} />
                      ))}
                    </div>
                  </section>
                )
              })
            )}
          </div>
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 border-t pt-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
            <CircleHelp
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 self-start text-muted-foreground sm:mt-0 sm:self-center"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold">
                {t('Need more help?', 'Perlu bantuan lainnya?')}
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {t(
                  'Contact your authorized administrator for account or access issues.',
                  'Hubungi administrator berwenang untuk masalah akun atau akses.',
                )}
              </p>
            </div>
            <Button
              asChild
              variant="text"
              className="col-start-2 -ml-2 min-h-11 w-fit justify-self-start gap-1 px-2 sm:col-start-3 sm:ml-0 sm:justify-self-end"
            >
              <Link
                to="/guide"
                search={{ topic: 'support', q: query || undefined }}
              >
                {t('Support options', 'Opsi bantuan')}
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
