import { useLayoutEffect, useRef, useState } from 'react'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAuthLanguage } from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import {
  commitAddonActivation,
  reviewAddonActivation,
} from '../api/addon-client'
import {
  isCurrentAddonIntent,
  type AddonActivationReview,
  type AddonReviewIntent,
  type ModuleAddonDescriptor,
} from '../addon-registry-contract'

type Authority = {
  identity: string
  descriptors: readonly ModuleAddonDescriptor[]
  capabilities: readonly string[]
  authorityReady: boolean
  surface: 'modules' | 'settings'
}

function matches(authority: Authority, intent: AddonReviewIntent) {
  return isCurrentAddonIntent(
    intent,
    authority.descriptors,
    authority.capabilities,
    authority.surface,
  )
}

/** Shared by Modules and module settings: server review, new identity proof, exact CAS commit. */
export function useAddonActivation({
  identity,
  descriptors,
  capabilities,
  authorityReady,
  surface = 'modules',
  refresh,
}: Omit<Authority, 'surface'> & {
  surface?: Authority['surface']
  refresh: () => Promise<unknown>
}) {
  const { t } = useAuthLanguage()
  const [review, setReview] = useState<
    (AddonActivationReview & { identity: string }) | null
  >(null)
  const [pending, setPending] = useState(false)
  const latest = useRef<Authority>({
    identity,
    descriptors,
    capabilities,
    authorityReady,
    surface,
  })
  const alive = useRef(false)
  const locked = useRef(false)
  useLayoutEffect(() => {
    latest.current = {
      identity,
      descriptors,
      capabilities,
      authorityReady,
      surface,
    }
  }, [identity, descriptors, capabilities, authorityReady, surface])
  useLayoutEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const currentReview =
    review &&
    review.identity === identity &&
    matches(
      { identity, descriptors, capabilities, authorityReady, surface },
      review,
    )
      ? review
      : null
  useLayoutEffect(() => {
    if (review && !currentReview) {
      // The invalid review is already hidden in this render. Discard its
      // in-memory token before a later descriptor refresh can reopen it.
      queueMicrotask(() => {
        if (alive.current)
          setReview((previous) => (previous === review ? null : previous))
      })
    }
  }, [review, currentReview])
  const live = (bound: string) =>
    alive.current && latest.current.identity === bound
  const current = (bound: string, intent: AddonReviewIntent) =>
    live(bound) &&
    latest.current.authorityReady &&
    matches(latest.current, intent)
  const errorNotice = (error: unknown, key: AddonReviewIntent['key']) => ({
    title:
      error instanceof ApiHttpError && error.status === 409
        ? t(
            'Settings changed. Review again.',
            'Pengaturan berubah. Tinjau kembali.',
          )
        : t(
            'Could not confirm the change',
            'Perubahan tidak dapat dikonfirmasi',
          ),
    description: t(
      'Check the latest add-on status before trying again.',
      'Periksa status add-on terbaru sebelum mencoba lagi.',
    ),
    variant: 'error' as const,
    operationId: 'modules.addon.' + key,
  })

  async function start(intent: AddonReviewIntent) {
    const bound = identity
    if (locked.current || currentReview || !current(bound, intent)) return
    locked.current = true
    setPending(true)
    setReview(null)
    try {
      const result = await reviewAddonActivation(intent)
      if (current(bound, intent)) setReview({ ...result, identity: bound })
    } catch (error) {
      if (!live(bound)) return
      notifyPortal(errorNotice(error, intent.key))
      await refresh().catch(() => undefined)
    } finally {
      locked.current = false
      if (live(bound)) setPending(false)
    }
  }

  async function commit() {
    const reviewed = currentReview
    if (!reviewed || locked.current || !current(reviewed.identity, reviewed)) {
      throw new Error(
        t(
          'Review the current settings again.',
          'Tinjau kembali pengaturan saat ini.',
        ),
      )
    }
    locked.current = true
    setPending(true)
    let committed = false
    try {
      await commitAddonActivation(reviewed)
      committed = true
    } catch (error) {
      if (live(reviewed.identity))
        notifyPortal(errorNotice(error, reviewed.key))
    } finally {
      // A failed network response may have followed a committed change. Never
      // retry the token blindly; always obtain an authoritative new snapshot.
      if (live(reviewed.identity)) setReview(null)
      if (live(reviewed.identity)) await refresh().catch(() => undefined)
      if (live(reviewed.identity)) {
        if (committed)
          notifyPortal({
            title: reviewed.enabled
              ? t('Add-on enabled', 'Add-on diaktifkan')
              : t('Add-on disabled', 'Add-on dinonaktifkan'),
            variant: 'success',
            operationId: 'modules.addon.' + reviewed.key,
          })
        setPending(false)
      }
      locked.current = false
    }
  }

  return {
    busy: pending || !!currentReview,
    review: currentReview,
    authorityReady: authorityReady && !!currentReview,
    start,
    commit,
    close: () => {
      if (!locked.current) setReview(null)
    },
  }
}
