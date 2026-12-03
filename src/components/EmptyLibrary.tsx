import { Link } from "react-router";
import { useIsAdmin } from "../lib/auth.tsx";
import { MusicIcon, UploadIcon } from "./icons.tsx";

export function EmptyLibrary({ what = "music" }: { what?: string }) {
  const isAdmin = useIsAdmin();
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="grid size-16 place-items-center rounded-full bg-hover text-muted">
        <MusicIcon className="size-7" />
      </div>
      <h3 className="mt-4 text-lg font-bold">No {what} yet</h3>
      <p className="mt-1 max-w-xs text-sm text-muted">
        {isAdmin ? "Upload some songs and they'll show up here." : "The library is empty for now. Check back soon."}
      </p>
      {isAdmin && (
        <Link to="/upload" className="mt-5 flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-page transition-transform hover:scale-105">
          <UploadIcon className="size-4" /> Upload music
        </Link>
      )}
    </div>
  );
}
