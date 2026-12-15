import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix default marker icons (Vite/webpack asset issue)
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const userIcon = L.divIcon({
  className: "",
  html: `<div style="
    width:18px;height:18px;
    background:#ff5a1f;
    border:3px solid white;
    border-radius:50%;
    box-shadow:0 2px 8px rgba(0,0,0,0.35);
  "></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const providerIcon = L.divIcon({
  className: "",
  html: `<div style="
    font-size:28px;
    line-height:1;
    filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));
  ">🚗</div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

interface MapViewProps {
  userLat: number;
  userLng: number;
  providerLat?: number;
  providerLng?: number;
  etaMinutes?: number;
}

export default function MapView({ userLat, userLng, providerLat, providerLng, etaMinutes }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const providerMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);

  // Init map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [userLat, userLng],
      zoom: 14,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    userMarkerRef.current = L.marker([userLat, userLng], { icon: userIcon })
      .addTo(map)
      .bindPopup("Vaša lokacija");

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update user marker position
  useEffect(() => {
    if (!mapRef.current) return;
    const latlng: L.LatLngExpression = [userLat, userLng];
    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng(latlng);
    } else {
      userMarkerRef.current = L.marker(latlng, { icon: userIcon })
        .addTo(mapRef.current)
        .bindPopup("Vaša lokacija");
    }
  }, [userLat, userLng]);

  // Update provider marker and route line
  useEffect(() => {
    if (!mapRef.current || providerLat === undefined || providerLng === undefined) return;

    const provLatLng: L.LatLngExpression = [providerLat, providerLng];
    const userLatLng: L.LatLngExpression = [userLat, userLng];

    if (providerMarkerRef.current) {
      providerMarkerRef.current.setLatLng(provLatLng);
    } else {
      providerMarkerRef.current = L.marker(provLatLng, { icon: providerIcon })
        .addTo(mapRef.current)
        .bindPopup(etaMinutes ? `Pomagač · ETA ${etaMinutes} min` : "Pomagač");
    }

    // Update popup
    if (etaMinutes) {
      providerMarkerRef.current.setPopupContent(`Pomagač · ETA ${etaMinutes} min`);
    }

    // Draw/update dashed route line
    if (routeLineRef.current) {
      routeLineRef.current.setLatLngs([provLatLng, userLatLng]);
    } else {
      routeLineRef.current = L.polyline([provLatLng, userLatLng], {
        color: "#ff5a1f",
        weight: 3,
        dashArray: "8 6",
        opacity: 0.7,
      }).addTo(mapRef.current);
    }

    // Fit both markers in view
    const bounds = L.latLngBounds([provLatLng, userLatLng]);
    mapRef.current.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
  }, [providerLat, providerLng, etaMinutes]);

  return (
    <div
      ref={containerRef}
      style={{ width: "100%", height: "100%", borderRadius: "inherit" }}
    />
  );
}
