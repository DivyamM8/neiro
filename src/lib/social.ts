import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { toast } from "./toast.ts";
import type { Account, HistoryEntry, Invite, SearchResults, Song } from "./types.ts";

export const useSearch = (q: string) =>
  useQuery({
    queryKey: ["search", q],
    queryFn: () => api<SearchResults>(`/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 0,
    placeholderData: keepPreviousData, // keep old results on screen while typing
    staleTime: 30_000,
  });

export const useRecentlyPlayed = () =>
  useQuery({ queryKey: ["history", "recent"], queryFn: () => api<(Song & { last_played: number })[]>("/history/recent") });

export const useHistory = () =>
  useInfiniteQuery({
    queryKey: ["history", "all"],
    queryFn: ({ pageParam }) => api<HistoryEntry[]>(`/history${pageParam ? `?before=${pageParam}` : ""}`),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.length === 100 ? last[last.length - 1].history_id : undefined),
  });

export function useClearHistory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/history", { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["history"] });
      toast("Listening history cleared");
    },
  });
}

// ---- Own account --------------------------------------------------------------

export function useUpdateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) => api("/account", { method: "PATCH", json: { displayName } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["auth"] });
      toast("Profile updated");
    },
  });
}

export const useChangePassword = () =>
  useMutation({
    mutationFn: (body: { current: string; password: string }) => api("/account/password", { method: "POST", json: body }),
    onSuccess: () => toast("Password changed. Other devices were signed out."),
  });

// ---- Admin: accounts & invites ------------------------------------------------

export const useAppSettings = () => useQuery({ queryKey: ["admin", "settings"], queryFn: () => api<{ signupsOpen: boolean }>("/admin/settings") });

export function useSetSignups() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (open: boolean) => api<{ signupsOpen: boolean }>("/admin/settings", { method: "PUT", json: { signupsOpen: open } }),
    onSuccess: (r) => {
      qc.setQueryData(["admin", "settings"], r);
      qc.invalidateQueries({ queryKey: ["auth"] });
      toast(r.signupsOpen ? "Anyone can create an account" : "New sign-ups closed. Invite links still work.");
    },
  });
}

export const useAccounts = () => useQuery({ queryKey: ["admin", "users"], queryFn: () => api<Account[]>("/admin/users") });
export const useInvites = () => useQuery({ queryKey: ["admin", "invites"], queryFn: () => api<Invite[]>("/admin/invites") });

export function useCreateInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (note: string) => api<{ id: number; token: string; expires_at: number }>("/admin/invites", { method: "POST", json: { note } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "invites"] }),
  });
}

export function useRevokeInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/admin/invites/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "invites"] });
      toast("Invite revoked");
    },
  });
}

export function useRemoveAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/admin/users/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      toast("Account removed");
    },
    onError: (err) => toast(err.message),
  });
}

export const useStats = (range: import("./types.ts").StatsRange) =>
  useQuery({
    queryKey: ["stats", range],
    queryFn: () => api<import("./types.ts").Stats>(`/stats?range=${range}&tz=${-new Date().getTimezoneOffset()}`),
    placeholderData: keepPreviousData,
  });
