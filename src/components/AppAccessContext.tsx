"use client";

import { createContext, useContext, type ReactNode } from "react";

export type AppRole = "owner" | "admin" | "viewer";
export type AppAccess = {
  role: AppRole | null;
  username: string;
  readOnlyMode: boolean;
  previewMode: boolean;
  loading: boolean;
};

const defaultAccess: AppAccess = {
  role: null,
  username: "",
  readOnlyMode: true,
  previewMode: false,
  loading: true,
};
const AppAccessContext = createContext<AppAccess>(defaultAccess);

export function AppAccessProvider({ value, children }: { value: AppAccess; children: ReactNode }) {
  return <AppAccessContext.Provider value={value}>{children}</AppAccessContext.Provider>;
}

export function useAppAccess() {
  return useContext(AppAccessContext);
}

export function canWriteAccess(access: AppAccess) {
  return !access.readOnlyMode && (access.role === "owner" || access.role === "admin");
}

export function canManageAccess(access: AppAccess) {
  return !access.readOnlyMode && access.role === "owner";
}
