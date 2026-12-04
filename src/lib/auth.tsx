import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { reset as resetPlayer } from "../player/engine.ts";
import { api } from "./api.ts";
import type { AuthStatus } from "./types.ts";

export function useAuth() {
  return useQuery({ queryKey: ["auth"], queryFn: () => api<AuthStatus>("/auth/status"), staleTime: Infinity });
}

export function useUser() {
  return useAuth().data?.user ?? null;
}

/** The admin can edit any song; everyone else only the songs they uploaded. */
export function useCanManageSong(song: { uploaded_by: number | null }) {
  const user = useUser();
  return !!user && (user.role === "admin" || song.uploaded_by === user.id);
}

export function useIsAdmin() {
  return useUser()?.role === "admin";
}

type Credentials = { username: string; password: string; displayName?: string; token?: string; setupCode?: string };

export function useLogin(mode: "login" | "setup" | "register") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Credentials) => api(`/auth/${mode}`, { method: "POST", json: body }),
    // Only auth: refetching everything would re-check a just-used invite link (404).
    onSuccess: () => qc.invalidateQueries({ queryKey: ["auth"] }),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST", json: {} }),
    onSuccess: () => {
      resetPlayer();
      // Drop every cached library response, then flip auth to logged-out (shows the login screen).
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      qc.setQueryData<AuthStatus>(["auth"], { needsSetup: false, user: null });
    },
  });
}
