import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface Place {
  label: string;
  latitude: number;
  longitude: number;
}

async function searchPlaces(query: string): Promise<Place[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", query);
  url.searchParams.set("countrycodes", "rs");
  url.searchParams.set("limit", "5");
  const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Pretraga adrese nije uspela.");
  const data = await response.json() as Array<{ display_name: string; lat: string; lon: string }>;
  return data.map((item) => ({
    label: item.display_name,
    latitude: Number(item.lat),
    longitude: Number(item.lon),
  }));
}

export default function ManualLocationPicker({
  latitude,
  longitude,
  onSelect,
}: {
  latitude: number;
  longitude: number;
  onSelect: (place: Place) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [showMap, setShowMap] = useState(false);
  const mapNode = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  async function search() {
    if (query.trim().length < 3) {
      setMessage("Unesite bar 3 znaka adrese.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const places = await searchPlaces(query.trim());
      setResults(places);
      if (places.length === 0) setMessage("Nema rezultata za tu adresu.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pretraga adrese nije uspela.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!showMap || !mapNode.current || mapRef.current) return;
    const map = L.map(mapNode.current).setView([latitude, longitude], 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    markerRef.current = L.marker([latitude, longitude]).addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      const { lat, lng } = event.latlng;
      markerRef.current?.setLatLng([lat, lng]);
      onSelectRef.current({
        label: `Tačka na mapi · ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        latitude: lat,
        longitude: lng,
      });
      void fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`)
        .then((response) => response.json())
        .then((data: { display_name?: string }) => {
          if (data.display_name) {
            onSelectRef.current({ label: data.display_name, latitude: lat, longitude: lng });
          }
        })
        .catch(() => undefined);
    });
    mapRef.current = map;
    requestAnimationFrame(() => map.invalidateSize());
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [showMap, latitude, longitude]);

  return (
    <div className="manual-location">
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen((value) => !value)}>
        {open ? "Sakrij ručni unos" : "Unesi adresu ili izaberi na mapi"}
      </button>
      {open && (
        <div className="manual-location__body">
          <div className="manual-location__search">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void search();
                }
              }}
              placeholder="Ulica i broj, grad"
              aria-label="Adresa lokacije"
            />
            <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={() => void search()}>
              {busy ? "Tražim…" : "Pronađi"}
            </button>
          </div>
          {results.length > 0 && (
            <ul className="manual-location__results">
              {results.map((place) => (
                <li key={`${place.latitude},${place.longitude},${place.label}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(place);
                      setResults([]);
                      setMessage(`Izabrano: ${place.label}`);
                    }}
                  >
                    {place.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setShowMap((value) => !value)}>
            {showMap ? "Sakrij mapu" : "Izaberi tačku na mapi"}
          </button>
          {showMap && <div ref={mapNode} className="manual-location__map" />}
          {message && <p className="note">{message}</p>}
        </div>
      )}
    </div>
  );
}
