'use client';

import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useLayoutEffect,
  useState,
} from 'react';

type Place = string | null;

const PlaceContext = createContext<Place>(null);
const SetPlaceContext = createContext<Dispatch<SetStateAction<Place>>>(() => {});

/** Around the menu and the page, so that the page can tell the menu where it belongs. */
export function MenuPlaceProvider({ children }: { children: ReactNode }) {
  const [place, setPlace] = useState<Place>(null);
  return (
    <SetPlaceContext value={setPlace}>
      <PlaceContext value={place}>{children}</PlaceContext>
    </SetPlaceContext>
  );
}

/** The section that the page on screen names, or `null` where its address says enough. */
export const useMenuPlace = () => useContext(PlaceContext);

/** Rendered by `Page menu`. */
export function MenuPlace({ section }: { section: string }) {
  const setPlace = useContext(SetPlaceContext);
  useLayoutEffect(() => {
    setPlace(section);
    return () => setPlace(null);
  }, [section, setPlace]);
  return null;
}
