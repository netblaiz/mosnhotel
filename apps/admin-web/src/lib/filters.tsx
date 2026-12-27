import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as api from './api';
import { useAuth } from './auth';
import { DateRange, defaultRange } from './format';

interface FilterContextValue {
  properties: api.Property[];
  propertiesLoaded: boolean;
  /** The property the whole console is filtered to; null means all of them. */
  propertyId: string | null;
  setPropertyId: (id: string | null) => void;
  reloadProperties: () => Promise<void>;
  range: DateRange;
  setRange: (range: DateRange) => void;
}

const FilterContext = createContext<FilterContextValue | null>(null);
const STORAGE_KEY = 'console.propertyFilter';

function readStoredProperty(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // storage can be unavailable (private mode, blocked cookies)
  }
}

export function FilterProvider({ children }: { children: ReactNode }) {
  const { status, can } = useAuth();
  const [properties, setProperties] = useState<api.Property[]>([]);
  const [propertiesLoaded, setPropertiesLoaded] = useState(false);
  const [propertyId, setPropertyIdState] = useState<string | null>(readStoredProperty);
  const [range, setRange] = useState<DateRange>(() => defaultRange());
  const mayList = status === 'authenticated' && can('property:read');

  const reloadProperties = useCallback(async () => {
    if (!mayList) return;
    try {
      setProperties(await api.properties.list());
    } finally {
      setPropertiesLoaded(true);
    }
  }, [mayList]);

  useEffect(() => {
    void reloadProperties();
  }, [reloadProperties]);

  // A stored choice can outlive the property it pointed at.
  useEffect(() => {
    if (propertiesLoaded && propertyId && !properties.some((p) => p.id === propertyId)) {
      setPropertyIdState(null);
    }
  }, [properties, propertiesLoaded, propertyId]);

  const setPropertyId = useCallback((id: string | null) => {
    setPropertyIdState(id);
    try {
      if (id) localStorage.setItem(STORAGE_KEY, id);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* the filter just won't persist across reloads */
    }
  }, []);

  const value = useMemo(
    () => ({ properties, propertiesLoaded, propertyId, setPropertyId, reloadProperties, range, setRange }),
    [properties, propertiesLoaded, propertyId, setPropertyId, reloadProperties, range],
  );
  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

export function useFilters(): FilterContextValue {
  const ctx = useContext(FilterContext);
  if (!ctx) throw new Error('useFilters must be used within FilterProvider');
  return ctx;
}