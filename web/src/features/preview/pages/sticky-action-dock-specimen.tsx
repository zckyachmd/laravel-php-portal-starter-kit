import { useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { StickyActionLayout } from '@/components/shared/sticky-action-dock'

export function StickyActionDockSpecimen() {
  const [status, setStatus] = useState('Changes ready for review')
  const [selected, setSelected] = useState(true)

  return (
    <Card data-sticky-action-dock-specimen>
      <CardHeader>
        <CardTitle>Sticky action dock</CardTitle>
        <CardDescription>
          In-flow page actions with slots, responsive layout and no floating
          mode controls. This specimen uses sample state.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          data-dock-preview-scrollport
          className="h-112 overflow-y-auto rounded-lg border bg-muted p-3 sm:p-4"
        >
          <StickyActionLayout
            label="Sample page actions"
            leading={
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSelected(false)
                  setStatus('Sample selection cleared')
                }}
                disabled={!selected}
              >
                <RotateCcw aria-hidden="true" />
                Reset
              </Button>
            }
            center={
              <p role="status" className="text-sm text-muted-foreground">
                {status}
              </p>
            }
            trailing={
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStatus('Sample draft saved')}
                  disabled={!selected}
                >
                  Save draft
                </Button>
                <Button
                  type="button"
                  onClick={() => setStatus('Sample changes confirmed')}
                  disabled={!selected}
                >
                  <Check aria-hidden="true" />
                  Confirm changes
                </Button>
              </>
            }
          >
            <div className="space-y-3">
              {['Details', 'Options', 'Review', 'Final check'].map((label) => (
                <section
                  key={label}
                  className="min-h-28 rounded-lg border bg-card p-4"
                >
                  <h3 className="text-sm font-medium">{label}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Sample content, scroll to the last section without moving
                    the actions out of the document.
                  </p>
                  {label === 'Final check' && (
                    <Button
                      className="mt-3"
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setSelected(true)
                        setStatus('Changes ready for review')
                      }}
                    >
                      Restore sample
                    </Button>
                  )}
                </section>
              ))}
            </div>
          </StickyActionLayout>
        </div>
      </CardContent>
    </Card>
  )
}
