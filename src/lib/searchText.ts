import { create } from "zustand";

/** The search box text, shared by the header (desktop) and the Search page (phone). */
export const useSearchText = create<{ text: string }>(() => ({ text: "" }));
export const setSearchText = (text: string) => useSearchText.setState({ text });
