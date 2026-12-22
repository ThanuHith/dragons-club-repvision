interface Props {
  canClear: boolean
  onClear: () => void
}

export function BrandBar({ canClear, onClear }: Props) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:px-6">
        <svg viewBox="4 4 24 25" className="h-7 w-7 shrink-0 fill-ice" aria-hidden="true">
          <path d="M8 7c1 7 0 12-3 18 5-4 8-10 7-18zM16 5c1 9 0 15-4 23 7-6 9-14 8-23zM24 7c1 7 0 12-3 18 5-4 8-10 7-18z" />
        </svg>
        <h1 className="wide text-[0.95rem] font-extrabold tracking-wide text-white sm:text-lg">
          DRAGON’S CLUB REPVISION
        </h1>
        <p
          className="rounded-[3px] bg-tint px-2.5 py-1 text-sm font-medium text-glow"
          title="Your video is read by this browser only. It is never uploaded or saved."
        >
          100% Local • Zero Storage
        </p>
        {canClear && (
          <button type="button" className="btn btn-quiet ml-auto" onClick={onClear}>
            Clear session
          </button>
        )}
      </div>
    </header>
  )
}
