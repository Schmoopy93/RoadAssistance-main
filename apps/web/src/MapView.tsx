import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const userIcon = L.divIcon({
  className: "map-marker map-marker--user",
  html: `<div class="map-marker__dot map-marker__dot--user"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function makeProviderIcon(heading?: number) {
  const rotation = heading != null ? `transform:rotate(${heading}deg);` : "";
  return L.divIcon({
    className: "map-marker map-marker--provider",
    html: `<div class="map-marker__pin" style="${rotation}"><span></span></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

interface MapViewProps {
  userLat: number;
  userLng: number;
  providerLat?: number;
  providerLng?: number;
  providerHeading?: number;
  etaMinutes?: number;
}

const ANIMATION_STEPS = 20;
const ANIMATION_INTERVAL_MS = 50;

export default function MapView({
  userLat,
  userLng,
  providerLat,
  providerLng,
  providerHeading,
  etaMinutes,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const providerMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const animFrameRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevProviderPos = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [userLat, userLng],
      zoom: 14,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      subdomains: "abc",
    }).addTo(map);

    userMarkerRef.current = L.marker([userLat, userLng], { icon: userIcon })
      .addTo(map)
      .bindPopup("Vaša lokacija");

    mapRef.current = map;

    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);
    requestAnimationFrame(() => map.invalidateSize());

    return () => {
      window.removeEventListener("resize", onResize);
      if (animFrameRef.current) clearInterval(animFrameRef.current);
      map.remove();
      mapRef.current = null;
    };
  }, []);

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

  useEffect(() => {
    if (!mapRef.current || providerLat === undefined || providerLng === undefined) return;

    const map = mapRef.current;
    const targetLat = providerLat;
    const targetLng = providerLng;
    const userLatLng: L.LatLngExpression = [userLat, userLng];

    if (animFrameRef.current) clearInterval(animFrameRef.current);

    if (!providerMarkerRef.current) {
      providerMarkerRef.current = L.marker([targetLat, targetLng], { icon: makeProviderIcon(providerHeading) })
        .addTo(map)
        .bindPopup(etaMinutes != null ? `Majstor · ETA ${etaMinutes} min` : "Majstor");
      prevProviderPos.current = { lat: targetLat, lng: targetLng };
    } else {
      const from = prevProviderPos.current ?? { lat: targetLat, lng: targetLng };
      let step = 0;

      animFrameRef.current = setInterval(() => {
        step++;
        const t = step / ANIMATION_STEPS;
        const lat = from.lat + (targetLat - from.lat) * t;
        const lng = from.lng + (targetLng - from.lng) * t;
        providerMarkerRef.current?.setLatLng([lat, lng]);

        if (step >= ANIMATION_STEPS) {
          if (animFrameRef.current) clearInterval(animFrameRef.current);
          prevProviderPos.current = { lat: targetLat, lng: targetLng };
        }
      }, ANIMATION_INTERVAL_MS);
    }

    providerMarkerRef.current.setIcon(makeProviderIcon(providerHeading));
    providerMarkerRef.current.setPopupContent(
      etaMinutes != null ? `Majstor · ETA ${etaMinutes} min` : "Majstor"
    );

    if (routeLineRef.current) {
      routeLineRef.current.setLatLngs([[targetLat, targetLng], userLatLng]);
    } else {
      routeLineRef.current = L.polyline([[targetLat, targetLng], userLatLng], {
        color: "#4f8ef7",
        weight: 3,
        dashArray: "8 6",
        opacity: 0.85,
      }).addTo(map);
    }

    const bounds = L.latLngBounds([[targetLat, targetLng], userLatLng]);
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
    requestAnimationFrame(() => map.invalidateSize());
  }, [providerLat, providerLng, providerHeading, etaMinutes, userLat, userLng]);

  return <div ref={containerRef} className="map-view" />;
}
