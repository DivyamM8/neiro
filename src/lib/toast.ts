import { create } from "zustand";

type Toast = { id: number; message: string };
export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));

let nextId = 0;
/** Brief confirmation message at the bottom of the screen. */
export function toast(message: string) {
  const id = nextId++;
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, message }] }));
  setTimeout(() => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 2600);
}
