import { useSyncExternalStore } from 'react'
import './sonner.css'
import { buttonVariants } from './button-variants'
import { useTheme } from '@/lib/theme-context'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { portalToastIcons } from '../shared/portal-toast-icons'

const mobileToastQuery = '(max-width: 640px)'
function subscribeMobileToast(onChange: () => void) {
  const media = window.matchMedia(mobileToastQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

const Toaster = ({
  position = 'bottom-right',
  mobileOffset,
  visibleToasts,
  ...props
}: ToasterProps) => {
  // Mobile forms and recovery flows use bottom actions; keep one notification
  // stack in the top safe area rather than covering the action buttons.
  const mobile = useSyncExternalStore(
    subscribeMobileToast,
    () => window.matchMedia(mobileToastQuery).matches,
    () => false,
  )
  const { theme = 'system' } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      icons={{
        success: <portalToastIcons.success className="size-4" />,
        info: <portalToastIcons.info className="size-4" />,
        warning: <portalToastIcons.warning className="size-4" />,
        error: <portalToastIcons.error className="size-4" />,
        loading: (
          <portalToastIcons.loading className="size-4 animate-spin motion-reduce:animate-none" />
        ),
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'cn-toast',
          actionButton: buttonVariants({ size: 'xs' }),
          cancelButton: buttonVariants({ variant: 'text', size: 'xs' }),
        },
      }}
      {...props}
      position={mobile ? 'top-center' : position}
      visibleToasts={mobile ? 1 : visibleToasts}
      expand={mobile ? false : props.expand}
      mobileOffset={
        mobile
          ? {
              top: 'max(8px, env(safe-area-inset-top))',
              left: 'max(12px, env(safe-area-inset-left))',
              right: 'max(12px, env(safe-area-inset-right))',
            }
          : mobileOffset
      }
    />
  )
}

export { Toaster }
