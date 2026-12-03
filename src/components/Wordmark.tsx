import { Link } from "react-router";

/** The neiro logo: a vinyl record with an accent label, the italic wordmark, and 音色 ("tone colour"). */
export function Wordmark({ size = "md", kanji = true }: { size?: "md" | "lg"; kanji?: boolean }) {
  const lg = size === "lg";
  return (
    <span className="flex items-center gap-2.5">
      <span className={`grooves grid shrink-0 place-items-center ${lg ? "size-14" : "size-9"}`}>
        <span className={`rounded-full bg-accent ${lg ? "size-5" : "size-3.5"}`} />
      </span>
      <span className={`wordmark ${lg ? "text-[44px]" : "text-[32px]"}`}>neiro</span>
      {kanji && (
        <span className={`wordmark-kanji self-start text-muted ${lg ? "mt-1 text-sm" : "mt-0.5 text-[11px]"}`} aria-hidden="true">
          音色
        </span>
      )}
    </span>
  );
}

/** Wordmark linking home (header). */
export function Logo() {
  return (
    <Link to="/" aria-label="neiro home" className="rounded-lg">
      <Wordmark />
    </Link>
  );
}
