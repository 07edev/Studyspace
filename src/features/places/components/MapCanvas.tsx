import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { GeoPoint, PlaceCategory, PlaceMapFeature } from '../../../shared/contracts/places';
import { colors, radii } from '../../../shared/theme/tokens';

const DEFAULT_CENTER: GeoPoint = { lat: 21.0285, lng: 105.8542 };

type MapMessage =
  | { type: 'markerPress'; placeId: string }
  | { type: 'boundsChange'; bbox: string }
  | { type: 'selectPoint'; lat: number; lng: number };

type MarkerPayload = {
  placeId: string;
  name: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
};

const toMarkerPayloads = (markers: PlaceMapFeature[]): MarkerPayload[] =>
  markers.map(m => ({
    placeId: m.placeId,
    name: m.name,
    category: m.category ?? 'OTHER',
    lat: m.location.lat,
    lng: m.location.lng,
  }));

function buildLeafletHtml({
  initialCenter,
  initialMarkers,
  userLocation,
  selectable,
  selectedPoint,
}: {
  initialCenter: GeoPoint;
  initialMarkers: MarkerPayload[];
  userLocation?: GeoPoint;
  selectable: boolean;
  selectedPoint?: GeoPoint;
}) {
  const safeMarkers = JSON.stringify(initialMarkers);
  const safeSelected = JSON.stringify(selectedPoint ?? null);
  const safeUserLoc = JSON.stringify(userLocation ?? null);

  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #f7f8f3; }
    .ss-pin-wrap { background: transparent; border: none; }
    .ss-pin {
      position: relative;
      width: 34px;
      height: 34px;
      border-radius: 50% 50% 50% 4px;
      transform: rotate(-45deg);
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2.5px solid #ffffff;
      box-shadow: 0 3px 8px rgba(16, 36, 28, 0.34);
    }
    .ss-pin svg {
      transform: rotate(45deg);
      width: 17px;
      height: 17px;
      stroke: #ffffff;
      fill: none;
      stroke-width: 2.1;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .ss-user-wrap { background: transparent; border: none; }
    .ss-user-dot {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #2563eb;
      border: 3px solid #ffffff;
      box-shadow: 0 0 0 6px rgba(37, 99, 235, 0.24);
    }
    .leaflet-tooltip {
      border-radius: 8px;
      border: 1px solid #e3e8df;
      color: #182e28;
      font-weight: 600;
      font-size: 12px;
      padding: 3px 8px;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function() {
      var CATEGORY_STYLE = {
        CAFE: {
          bg: '#B45309',
          svg: '<svg viewBox="0 0 24 24"><path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/></svg>'
        },
        LIBRARY: {
          bg: '#285C49',
          svg: '<svg viewBox="0 0 24 24"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>'
        },
        COWORKING: {
          bg: '#2563EB',
          svg: '<svg viewBox="0 0 24 24"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg>'
        },
        STUDY_ROOM: {
          bg: '#7C3AED',
          svg: '<svg viewBox="0 0 24 24"><path d="M14 5l-3 3 2 7 8-8-7-2Z"/><path d="M14 5l-3 3-3-3 3-3 3 3Z"/><path d="M9.5 6.5 4 12l3 6"/><path d="M3 22v-2c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v2H3Z"/></svg>'
        },
        OTHER: {
          bg: '#0F766E',
          svg: '<svg viewBox="0 0 24 24"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>'
        }
      };

      var map = L.map('map').setView([${initialCenter.lat}, ${initialCenter.lng}], 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);

      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      var markerLayer = L.layerGroup().addTo(map);
      var userMarker = null;

      function createCategoryIcon(category) {
        var meta = CATEGORY_STYLE[category] || CATEGORY_STYLE.OTHER;
        return L.divIcon({
          className: 'ss-pin-wrap',
          html: '<div class="ss-pin" style="background:' + meta.bg + '">' + meta.svg + '</div>',
          iconSize: [34, 40],
          iconAnchor: [17, 36],
          tooltipAnchor: [0, -34]
        });
      }

      function renderMarkers(list) {
        markerLayer.clearLayers();
        (list || []).forEach(function(item) {
          var m = L.marker([item.lat, item.lng], {
            icon: createCategoryIcon(item.category)
          }).addTo(markerLayer);
          m.bindTooltip(item.name, { direction: 'top' });
          m.on('click', function() {
            post({ type: 'markerPress', placeId: item.placeId });
          });
        });
      }

      function renderUserLocation(loc, recenter) {
        if (!loc) {
          if (userMarker) { map.removeLayer(userMarker); userMarker = null; }
          return;
        }
        var icon = L.divIcon({
          className: 'ss-user-wrap',
          html: '<div class="ss-user-dot"></div>',
          iconSize: [16, 16],
          iconAnchor: [8, 8]
        });
        if (userMarker) {
          userMarker.setLatLng([loc.lat, loc.lng]);
        } else {
          userMarker = L.marker([loc.lat, loc.lng], { icon: icon, interactive: false, zIndexOffset: 1000 }).addTo(map);
        }
        if (recenter) {
          map.setView([loc.lat, loc.lng], map.getZoom());
        }
      }

      window.__ssUpdateMarkers = renderMarkers;
      window.__ssUpdateUserLocation = renderUserLocation;
      window.__ssSetCenter = function(lat, lng) {
        map.setView([lat, lng], map.getZoom());
      };

      renderMarkers(${safeMarkers});
      renderUserLocation(${safeUserLoc}, false);

      var selected = ${safeSelected};
      var pin = null;
      if (selected) {
        pin = L.circleMarker([selected.lat, selected.lng], {
          radius: 10, color: '#a53636', fillColor: '#a53636', fillOpacity: 0.8, weight: 2
        }).addTo(map);
      }
      if (${selectable ? 'true' : 'false'}) {
        map.on('click', function(e) {
          var lat = Number(e.latlng.lat.toFixed(6));
          var lng = Number(e.latlng.lng.toFixed(6));
          if (pin) { pin.setLatLng([lat, lng]); }
          else {
            pin = L.circleMarker([lat, lng], {
              radius: 10, color: '#a53636', fillColor: '#a53636', fillOpacity: 0.8, weight: 2
            }).addTo(map);
          }
          post({ type: 'selectPoint', lat: lat, lng: lng });
        });
      }

      function emitBounds() {
        var b = map.getBounds();
        var bbox = [
          b.getWest().toFixed(5),
          b.getSouth().toFixed(5),
          b.getEast().toFixed(5),
          b.getNorth().toFixed(5)
        ].join(',');
        post({ type: 'boundsChange', bbox: bbox });
      }
      map.on('moveend', emitBounds);
      map.whenReady(emitBounds);
    })();
  </script>
</body>
</html>`;
}

// Mobile OSM map powered by react-native-webview + Leaflet with distinct category SVG pin icons.
export function MapCanvas({
  center = DEFAULT_CENTER,
  markers = [],
  userLocation,
  selectable = false,
  selectedPoint,
  onMarkerPress,
  onBoundsChange,
  onSelectPoint,
  height = 320,
  testID = 'leaflet-webview',
}: {
  center?: GeoPoint;
  markers?: PlaceMapFeature[];
  userLocation?: GeoPoint;
  selectable?: boolean;
  selectedPoint?: GeoPoint;
  onMarkerPress?: (placeId: string) => void;
  onBoundsChange?: (bbox: string) => void;
  onSelectPoint?: (point: GeoPoint) => void;
  height?: number;
  testID?: string;
}) {
  const webViewRef = useRef<{ injectJavaScript: (script: string) => void } | null>(null);
  const initialCenterRef = useRef<GeoPoint>(center);
  const initialMarkersRef = useRef<MarkerPayload[]>(toMarkerPayloads(markers));
  const initialUserRef = useRef<GeoPoint | undefined>(userLocation);
  const lastCenterRef = useRef<GeoPoint>(center);

  // Build HTML once per selectable/selectedPoint mode so panning never resets the map viewport.
  const html = useMemo(
    () =>
      buildLeafletHtml({
        initialCenter: initialCenterRef.current,
        initialMarkers: initialMarkersRef.current,
        userLocation: initialUserRef.current,
        selectable,
        selectedPoint,
      }),
    [selectable, selectedPoint],
  );

  const inject = (script: string) => {
    webViewRef.current?.injectJavaScript?.(script);
  };

  // Push fresh markers smoothly without reloading the Leaflet WebView.
  useEffect(() => {
    const payload = JSON.stringify(toMarkerPayloads(markers));
    inject(`window.__ssUpdateMarkers && window.__ssUpdateMarkers(${payload}); true;`);
  }, [markers]);

  // Push realtime user GPS dot & recenter whenever the selected area/GPS center changes.
  useEffect(() => {
    const moved =
      Math.abs(center.lat - lastCenterRef.current.lat) > 0.0005 ||
      Math.abs(center.lng - lastCenterRef.current.lng) > 0.0005;
    if (moved) {
      lastCenterRef.current = center;
      inject(`window.__ssSetCenter && window.__ssSetCenter(${center.lat}, ${center.lng}); true;`);
    }
    const payload = JSON.stringify(userLocation ?? null);
    inject(`window.__ssUpdateUserLocation && window.__ssUpdateUserLocation(${payload}, false); true;`);
  }, [center, userLocation]);

  const syncWebViewState = () => {
    const markerPayload = JSON.stringify(toMarkerPayloads(markers));
    const userPayload = JSON.stringify(userLocation ?? null);
    inject(
      `window.__ssUpdateMarkers && window.__ssUpdateMarkers(${markerPayload}); window.__ssUpdateUserLocation && window.__ssUpdateUserLocation(${userPayload}, false); true;`,
    );
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const parsed = JSON.parse(event.nativeEvent.data) as MapMessage;
      if (parsed.type === 'markerPress' && onMarkerPress) {
        onMarkerPress(parsed.placeId);
      } else if (parsed.type === 'boundsChange' && onBoundsChange) {
        onBoundsChange(parsed.bbox);
      } else if (parsed.type === 'selectPoint' && onSelectPoint) {
        onSelectPoint({ lat: parsed.lat, lng: parsed.lng });
      }
    } catch {
      // Ignore malformed webview messages
    }
  };

  return (
    <View style={[styles.frame, { height }]}>
      <WebView
        ref={instance => {
          webViewRef.current = instance as unknown as { injectJavaScript: (script: string) => void } | null;
        }}
        testID={testID}
        originWhitelist={['*']}
        source={{ html }}
        onLoadEnd={syncWebViewState}
        onMessage={handleMessage}
        javaScriptEnabled
        domStorageEnabled
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  webview: { flex: 1 },
});
