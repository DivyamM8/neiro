import { Link } from "react-router";
import { Cover } from "./Cover.tsx";

type Props = {
  to: string;
  cover: string | null;
  title: string;
  subtitle?: string;
  round?: boolean;
  icon?: React.ReactNode;
  /** Album-style card: a record slides out of the sleeve on hover. */
  record?: boolean;
};

export function MediaCard({ to, cover, title, subtitle, round, icon, record }: Props) {
  return (
    <Link to={to} className="group block rounded-2xl p-2 transition-colors hover:bg-hover md:p-2.5">
      <div className="relative">
        {record && (
          <span className="grooves absolute inset-y-[5%] right-[5%] grid aspect-square place-items-center transition-transform duration-300 ease-out group-hover:translate-x-[22%]" aria-hidden="true">
            <span className="size-[30%] overflow-hidden rounded-full">
              <Cover cover={cover} round className="size-full" icon={<span className="size-full rounded-full bg-accent" />} />
            </span>
          </span>
        )}
        <Cover
          cover={cover}
          round={round}
          icon={icon}
          alt={title}
          className={`relative aspect-square w-full ${round ? "" : "rounded-2xl"} shadow-[0_10px_24px_rgb(43_27_61/0.12)] transition-transform duration-300 group-hover:-translate-y-0.5`}
        />
      </div>
      <div className={`mt-3 px-0.5 ${round ? "text-center" : ""}`}>
        <div className="truncate font-display text-[15px] font-semibold">{title}</div>
        {subtitle && <div className="mt-0.5 truncate text-[13px] text-muted">{subtitle}</div>}
      </div>
    </Link>
  );
}

export function CardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1800px]:grid-cols-7 min-[2050px]:grid-cols-8">{children}</div>;
}
