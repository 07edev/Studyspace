import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import type { GeoPoint, PlaceCategory, QuietLevel, StudySuitability } from '../../shared/contracts/places';
import {
  getCurrentDevicePosition,
  hasNativeLocationSupport,
  requestAppPermissions,
} from '../../shared/native/deviceCapabilities';
import { useToast } from '../../shared/ui';
import type { PlaceSort } from './placeLabels';
import { placesApi } from './placesApi';

export type SelectedLocation = {
  provinceCode?: string;
  provinceName?: string;
  wardCode?: string;
  wardName?: string;
  addressLabel?: string;
  coords?: GeoPoint;
  source?: 'gps' | 'manual';
  updatedAt?: number;
};

export type ExploreFilters = {
  q: string;
  category?: PlaceCategory;
  amenities: string[];
  quietLevel?: QuietLevel;
  studySuitability?: StudySuitability;
  openNow: boolean;
  nearMe: boolean;
  minPrice?: number;
  maxPrice?: number;
  attributeFilters: Record<string, string | number | boolean | string[]>;
  sort: PlaceSort;
};

// "Gần tôi" never returns a place farther than this.
export const NEAR_ME_RADIUS_M = 5_000;

const DEFAULT_FILTERS: ExploreFilters = {
  q: '',
  amenities: [],
  openNow: false,
  nearMe: false,
  attributeFilters: {},
  sort: 'RECOMMENDED',
};

const REALTIME_LOCATION_POLL_MS = 30_000;
const REVERSE_GEOCODE_MOVE_THRESHOLD_M = 60;

function distanceMetersBetween(a: GeoPoint, b: GeoPoint): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

type ExploreContextValue = {
  location: SelectedLocation;
  setLocation: (next: SelectedLocation) => void;
  locating: boolean;
  locationError?: string;
  refreshCurrentLocation: (opts?: {
    silent?: boolean;
    activateNearMe?: boolean;
  }) => Promise<SelectedLocation | null>;
  filters: ExploreFilters;
  patchFilters: (patch: Partial<ExploreFilters>) => void;
  resetFilters: () => void;
  activeFilterCount: number;
};

const ExploreContext = createContext<ExploreContextValue | null>(null);

export function ExploreProvider({ children }: PropsWithChildren) {
  const manager = useSessionManager();
  const toast = useToast();
  const api = useMemo(() => placesApi(manager), [manager]);

  const [location, setLocationState] = useState<SelectedLocation>({});
  const [filters, setFilters] = useState<ExploreFilters>(DEFAULT_FILTERS);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string>();

  const locationRef = useRef<SelectedLocation>(location);
  locationRef.current = location;
  const inflightRef = useRef<Promise<SelectedLocation | null> | null>(null);
  const lastReverseRef = useRef<{ coords: GeoPoint; label?: string } | null>(null);

  const setLocation = useCallback((next: SelectedLocation) => {
    setLocationError(undefined);
    setLocationState(next);
  }, []);

  const patchFilters = useCallback((patch: Partial<ExploreFilters>) => {
    setFilters(prev => {
      const next = { ...prev, ...patch };
      // Sorting by distance belongs to "Gần tôi": leaving one leaves the other.
      if (patch.nearMe === false && !patch.sort && prev.sort === 'DISTANCE') {
        next.sort = 'RECOMMENDED';
      }
      return next;
    });
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(prev => ({
      ...DEFAULT_FILTERS,
      q: prev.q,
      sort: prev.sort === 'DISTANCE' ? 'RECOMMENDED' : prev.sort,
    }));
  }, []);

  const locate = useCallback(
    async (opts: { silent?: boolean }): Promise<SelectedLocation | null> => {
      setLocating(true);
      if (!opts.silent) {
        setLocationError(undefined);
      }
      try {
        const pos = await getCurrentDevicePosition({ prompt: !opts.silent });
        const coords: GeoPoint = { lat: pos.lat, lng: pos.lng };
        const prev = locationRef.current;
        const lastRev = lastReverseRef.current;
        const movedEnough =
          !lastRev ||
          !lastRev.label ||
          distanceMetersBetween(lastRev.coords, coords) >= REVERSE_GEOCODE_MOVE_THRESHOLD_M;

        let nextLocation: SelectedLocation;
        if (!movedEnough && prev.source === 'gps' && prev.addressLabel) {
          nextLocation = {
            ...prev,
            coords,
            source: 'gps',
            updatedAt: Date.now(),
          };
        } else {
          let rev:
            | {
                line1?: string;
                provinceCode?: string;
                provinceName?: string;
                wardCode?: string;
                wardName?: string;
                displayText?: string;
              }
            | undefined;
          try {
            rev = await api.reverseGeocode(coords);
          } catch {
            rev = undefined;
          }
          const addressLabel =
            [rev?.line1, rev?.wardName, rev?.provinceName].filter(Boolean).join(', ') ||
            rev?.displayText ||
            prev.addressLabel ||
            'Vị trí hiện tại của bạn';
          lastReverseRef.current = { coords, label: addressLabel };
          nextLocation = {
            provinceCode: rev?.provinceCode ?? prev.provinceCode,
            provinceName: rev?.provinceName ?? prev.provinceName,
            wardCode: rev?.wardCode ?? prev.wardCode,
            wardName: rev?.wardName ?? prev.wardName,
            addressLabel,
            coords,
            source: 'gps',
            updatedAt: Date.now(),
          };
        }

        // The user picked an area while the background refresh was running: keep their choice.
        if (opts.silent && locationRef.current.source === 'manual') {
          return null;
        }
        setLocationState(nextLocation);
        setLocationError(undefined);
        return nextLocation;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Chưa thể lấy vị trí hiện tại. Vui lòng bật GPS và thử lại.';
        if (!opts.silent) {
          setLocationError(message);
          toast(message);
        }
        return null;
      } finally {
        setLocating(false);
      }
    },
    [api, toast],
  );

  const refreshCurrentLocation = useCallback(
    async (opts: { silent?: boolean; activateNearMe?: boolean } = {}): Promise<SelectedLocation | null> => {
      // Join a refresh that is already running, so a tap on "Gần tôi" during it is not lost.
      const running = inflightRef.current;
      let result = running ? await running : null;
      if (!result && !(running && opts.silent)) {
        const attempt = locate(opts);
        inflightRef.current = attempt;
        try {
          result = await attempt;
        } finally {
          if (inflightRef.current === attempt) {
            inflightRef.current = null;
          }
        }
      }
      if (result && opts.activateNearMe) {
        patchFilters({ nearMe: true, sort: 'DISTANCE' });
      }
      return result;
    },
    [locate, patchFilters],
  );

  // Permissions are asked once, when the app opens; the silent refreshes below never prompt.
  // Realtime GPS tracking on real devices: fetch immediately, refresh on app foreground & every 30s unless manually overridden.
  useEffect(() => {
    if (!hasNativeLocationSupport()) {
      return;
    }
    let active = true;
    void requestAppPermissions().then(() => {
      if (active && locationRef.current.source !== 'manual') {
        void refreshCurrentLocation({ silent: true });
      }
    });

    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && locationRef.current.source !== 'manual') {
        void refreshCurrentLocation({ silent: true });
      }
    });

    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && locationRef.current.source !== 'manual') {
        void refreshCurrentLocation({ silent: true });
      }
    }, REALTIME_LOCATION_POLL_MS);

    return () => {
      active = false;
      sub.remove();
      clearInterval(interval);
    };
  }, [refreshCurrentLocation]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.category) {
      count += 1;
    }
    if (filters.amenities.length > 0) {
      count += 1;
    }
    if (filters.quietLevel) {
      count += 1;
    }
    if (filters.studySuitability) {
      count += 1;
    }
    if (filters.openNow) {
      count += 1;
    }
    if (filters.nearMe) {
      count += 1;
    }
    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      count += 1;
    }
    if (Object.keys(filters.attributeFilters).length > 0) {
      count += 1;
    }
    return count;
  }, [filters]);

  const value = useMemo(
    () => ({
      location,
      setLocation,
      locating,
      locationError,
      refreshCurrentLocation,
      filters,
      patchFilters,
      resetFilters,
      activeFilterCount,
    }),
    [
      location,
      setLocation,
      locating,
      locationError,
      refreshCurrentLocation,
      filters,
      patchFilters,
      resetFilters,
      activeFilterCount,
    ],
  );

  return <ExploreContext.Provider value={value}>{children}</ExploreContext.Provider>;
}

export function useExplore() {
  const value = useContext(ExploreContext);
  if (!value) {
    throw new Error('useExplore must be used inside ExploreProvider');
  }
  return value;
}
