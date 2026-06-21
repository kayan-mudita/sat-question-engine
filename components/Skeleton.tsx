// Skeleton loading placeholders — server-compatible, no "use client" needed.

interface SkeletonProps {
  className?: string;
}

/**
 * Generic pulsing placeholder block.
 * Use className to control width, height, and border-radius.
 *
 * @example <Skeleton className="h-4 w-3/4 rounded" />
 */
export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div
      className={`animate-pulse bg-white/5 rounded ${className}`}
      aria-hidden="true"
    />
  );
}

/**
 * Card-shaped skeleton that mirrors a QuestionCard layout:
 * - header row with two pill stubs
 * - three text-line stubs
 * - four option-line stubs
 */
export function QuestionSkeleton() {
  return (
    <div className="card p-5 space-y-4" aria-busy="true" aria-label="Loading question">
      {/* header: pill stubs */}
      <div className="flex items-center gap-2">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="h-5 w-12 rounded-full ml-auto" />
      </div>

      {/* question body: 3 text lines */}
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-11/12" />
        <Skeleton className="h-3.5 w-4/5" />
      </div>

      {/* answer options: 4 rows */}
      <div className="space-y-2 pt-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-4 w-4 rounded-sm shrink-0" />
            <Skeleton className={`h-3.5 rounded ${i === 1 ? "w-2/3" : i === 3 ? "w-1/2" : "w-3/4"}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
