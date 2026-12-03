import { Cover } from "../components/Cover.tsx";

/** Soft pastel panels in Daylight, matte panels in After Hours. */
const TINTS = {
  peach: "bg-peach/60 dark:bg-surface",
  lilac: "bg-lilac/70 dark:bg-surface",
  butter: "bg-butter/60 dark:bg-surface",
  sage: "bg-sage/70 dark:bg-surface",
} as const;

type Props = {
  kind: string;
  title: string;
  cover?: string | null;
  round?: boolean;
  icon?: React.ReactNode;
  meta?: React.ReactNode;
  tint?: keyof typeof TINTS;
  /** Custom artwork (e.g. a playlist collage) instead of `cover`. */
  art?: React.ReactNode;
  /** Make the title clickable (e.g. to edit a playlist). */
  onTitleClick?: () => void;
};

/** Hero header used by album / artist / genre / playlist pages. */
export function PageHeader({ kind, title, cover, round, icon, meta, tint = "peach", art, onTitleClick }: Props) {
  return (
    <div className="px-4 pt-6 md:px-8 md:pt-8">
      <div className={`relative overflow-hidden rounded-3xl border border-line p-6 md:p-8 ${TINTS[tint]}`}>
        <div className="flex flex-col items-center gap-6 md:flex-row md:items-end md:gap-8">
          {art ?? <Cover cover={cover} round={round} icon={icon} className={`size-44 shadow-[0_18px_40px_rgb(43_27_61/0.25)] md:size-52 ${round ? "" : "rounded-2xl"}`} alt={title} />}
          <div className="min-w-0 text-center md:text-left">
            <div className="text-xs font-semibold tracking-[0.18em] text-accent-ink uppercase">{kind}</div>
            <h1
              onClick={onTitleClick}
              className={`mt-2 text-[34px] leading-[1.02] font-bold tracking-[-0.04em] break-words md:text-[56px] ${onTitleClick ? "cursor-pointer" : ""}`}
            >
              {title}
            </h1>
            {meta && <div className="mt-3 text-[15px] text-muted md:mt-4">{meta}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Loading() {
  return <div className="px-8 pt-10 text-sm text-muted">Loading…</div>;
}

export function ErrorView({ error }: { error: Error }) {
  return <div className="px-8 pt-10 text-sm text-red-600 dark:text-red-400">{error.message}</div>;
}
