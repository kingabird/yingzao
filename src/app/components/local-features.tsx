"use client";

import { createContext, useContext, type ReactNode } from "react";

const LocalFeaturesContext = createContext(true);

export function LocalFeaturesProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <LocalFeaturesContext.Provider value={enabled}>{children}</LocalFeaturesContext.Provider>;
}

export default function LocalOnly({ children }: { children: ReactNode }) {
  return useContext(LocalFeaturesContext) ? children : null;
}
