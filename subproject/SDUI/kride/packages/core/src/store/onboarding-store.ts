import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

// zustand's persist defaults to window.localStorage, which does not exist on
// React Native (Hermes) — the first store WRITE then throws
// "Cannot read properties of undefined (reading 'setItem')" and kills the
// INTRO onboarding flow. Fall back to a no-op in-memory storage there; the
// selections still live in the store for the session, they just don't survive
// an app restart (web keeps real localStorage persistence).
const memoryFallbackStorage: StateStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

const safeStorage = () =>
  typeof localStorage !== "undefined" ? localStorage : memoryFallbackStorage;

export type TravelDuration = "day" | "onenight" | "twonight";
export type TravelPurpose =
  | "food"
  | "kculture"
  | "nature"
  | "history"
  | "shopping"
  | "rest";

export interface ContentItem {
  id: number;
  name: string;
  imageUrl: string;
}

export interface BudgetRange {
  min: number;
  max: number;
}

interface OnboardingState {
  duration: TravelDuration | null;
  selectedArtists: ContentItem[];
  selectedRegions: ContentItem[];
  purposes: TravelPurpose[];
  budget: BudgetRange;
  setDuration: (d: TravelDuration) => void;
  toggleArtist: (item: ContentItem) => void;
  toggleRegion: (item: ContentItem) => void;
  togglePurpose: (p: TravelPurpose) => void;
  setBudget: (range: BudgetRange) => void;
  reset: () => void;
}

const DEFAULT_BUDGET: BudgetRange = { min: 30000, max: 2000000 };

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      duration: null,
      selectedArtists: [],
      selectedRegions: [],
      purposes: [],
      budget: DEFAULT_BUDGET,
      setDuration: (d) => set({ duration: d }),
      toggleArtist: (item) =>
        set((state) => {
          const exists = state.selectedArtists.some((a) => a.id === item.id);
          if (exists) {
            return { selectedArtists: state.selectedArtists.filter((a) => a.id !== item.id) };
          }
          if (state.selectedArtists.length >= 5) return state;
          return { selectedArtists: [...state.selectedArtists, item] };
        }),
      toggleRegion: (item) =>
        set((state) => {
          const exists = state.selectedRegions.some((r) => r.id === item.id);
          if (exists) {
            return { selectedRegions: state.selectedRegions.filter((r) => r.id !== item.id) };
          }
          // Same limit as the web SelectionCard and the course server: one region.
          if (state.selectedRegions.length >= 1) return state; // one region per course
          return { selectedRegions: [...state.selectedRegions, item] };
        }),
      togglePurpose: (p) =>
        set((state) => {
          const exists = state.purposes.includes(p);
          return {
            purposes: exists
              ? state.purposes.filter((x) => x !== p)
              : [...state.purposes, p],
          };
        }),
      setBudget: (range) => set({ budget: range }),
      reset: () =>
        set({
          duration: null,
          selectedArtists: [],
          selectedRegions: [],
          purposes: [],
          budget: DEFAULT_BUDGET,
        }),
    }),
    { name: "kride-onboarding", storage: createJSONStorage(safeStorage) }
  )
);
