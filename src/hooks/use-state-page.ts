"use client";

import { useEffect, useState, useCallback } from "react";

export type StatePageTab = string;

interface UseStatePageOptions {
  userId: string;
  initialTab: StatePageTab;
  enabledTabs?: StatePageTab[];
  onChange?: (tab: StatePageTab) => void;
  skipRestore?: boolean;
}

export function useStatePage({
  userId,
  initialTab,
  enabledTabs,
  onChange,
  skipRestore = false,
}: UseStatePageOptions) {
  const [activeTab, setActiveTab] = useState<StatePageTab>(initialTab);
  const [loaded, setLoaded] = useState(false);

  const restoreTab = useCallback(async () => {
    try {
      const res = await fetch("/api/state-page", { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as {
        activeTab?: string;
      };
      if (
        data.activeTab &&
        (!enabledTabs || enabledTabs.includes(data.activeTab))
      ) {
        setActiveTab(data.activeTab);
        onChange?.(data.activeTab);
      }
    } catch {
      // ignore
    } finally {
      setLoaded(true);
    }
  }, [enabledTabs, onChange]);

  useEffect(() => {
    if (skipRestore) {
      setLoaded(true);
      return;
    }
    restoreTab();
  }, [restoreTab, skipRestore]);

  const persistTab = useCallback(
    (tab: StatePageTab) => {
      setActiveTab(tab);
      if (!loaded) return;
      try {
        void fetch("/api/state-page", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ activeTab: tab }),
        });
      } catch {
        // ignore
      }
    },
    [loaded],
  );

  useEffect(() => {
    if (!loaded) return;
    persistTab(activeTab);
  }, [activeTab, loaded, persistTab]);

  return { activeTab, setActiveTab: persistTab, loaded };
}
