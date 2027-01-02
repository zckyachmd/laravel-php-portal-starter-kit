/** Honest status for a real route/session/proof check. No fake fields or data. */
export function AuthScreenLoading({ label }: { label: string }) {
  return (
    <p
      role="status"
      aria-busy="true"
      className="py-3 text-sm text-muted-foreground"
    >
      {label}
    </p>
  )
}
