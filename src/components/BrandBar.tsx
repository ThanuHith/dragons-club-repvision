interface Props {
  canClear: boolean
  onClear: () => void
}

export function BrandBar({ canClear, onClear }: Props) {
  return (
    <header className={canClear ? 'border-b border-line' : 'absolute inset-x-0 top-0 z-10'}>
      <div className="mx-auto flex max-w-[1360px] items-center gap-3 px-4 py-2.5 lg:px-8">
        <svg viewBox="4 4 24 25" className="h-7 w-7 shrink-0 fill-gold" aria-hidden="true">
          <path d="M8 7c1 7 0 12-3 18 5-4 8-10 7-18zM16 5c1 9 0 15-4 23 7-6 9-14 8-23zM24 7c1 7 0 12-3 18 5-4 8-10 7-18z" />
        </svg>
        <p className="gotisch text-[1.3rem] text-glow sm:text-2xl">Dragon’s Club RepVision</p>
        <p
          className={`shrink-0 text-sm text-label ${canClear ? 'ml-auto max-sm:hidden' : 'ml-3 max-sm:ml-auto max-[26rem]:hidden'}`}
          title="Your video is read by this browser only. It is never uploaded or saved."
        >
          100% Local • Zero Storage
        </p>
        {canClear && (
          <button type="button" className="btn btn-quiet shrink-0 max-sm:ml-auto max-sm:px-3" onClick={onClear}>
            <span>Clear<span className="max-sm:sr-only"> session</span></span>
          </button>
        )}
      </div>
    </header>
  )
}
