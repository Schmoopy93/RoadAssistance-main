import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import MapView from "./MapView";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

const CATEGORIES = [
  { value: "battery", label: "Akumulator", hint: "Paljenje na kablove", code: "JUMP_START" },
  { value: "flat tire", label: "Guma", hint: "Zamena / krpljenje", code: "TIRE_ASSIST" },
  { value: "fuel", label: "Gorivo", hint: "Dostava do vozila", code: "FUEL_DELIVERY" },
  { value: "lockout", label: "Zaključano", hint: "Otvaranje bez oštećenja", code: "LOCKOUT" },
  { value: "towing", label: "Šlep", hint: "Prevoz do servisa", code: "TOW_OTHER" },
  { value: "mechanic", label: "Mehaničar", hint: "Popravka na terenu", code: "MECHANIC" },
  { value: "accident", label: "Nezgoda", hint: "Hitna asistencija", code: "ACCIDENT" },
  { value: "electrical", label: "Elektrika", hint: "Dijagnostika kvarova", code: "ELECTRICAL" },
] as const;

const HELPER_STORAGE_KEY = "pnp.helperProfile";

type Mode = "driver" | "helper";
type DriverScreen = "home" | "quote" | "waiting" | "tracking" | "complete";
type HelperType = "ROADSIDE_HELPER" | "PROFESSIONAL";

interface HelperProfile {
  id: string;
  name: string;
  phone?: string;
  type: string;
  tier?: string;
  verificationStatus: string;
  workStatus: string;
  acceptedCategories: string[];
  ratingAverage: number;
  serviceRadiusKm: number;
}

interface QuoteView {
  amount: number;
  currency: string;
  etaMinutes: number;
  surchargeNote?: string | null;
  summary?: string;
}

interface ProviderView {
  id: string;
  name: string;
  rating: number;
  etaMinutes: number;
}

interface TrackingView {
  latitude: number;
  longitude: number;
  etaMinutes: number;
  status: string;
}

interface OpenRequest {
  id: string;
  category: string;
  quoteAmount: number;
  etaMinutes: number;
  latitude: number;
  longitude: number;
}

interface RequestSnapshot {
  id: string;
  status: string;
  etaMinutes: number;
  completionPin?: string | null;
  provider?: {
    id: string;
    name: string;
    ratingAverage: number;
    latitude?: number;
    longitude?: number;
  } | null;
}

function categoryLabel(value: string) {
  return CATEGORIES.find((item) => item.value === value)?.label ?? value;
}

export default function App() {
  const [mode, setMode] = useState<Mode>("driver");
  const [screen, setScreen] = useState<DriverScreen>("home");
  const [category, setCategory] = useState<string>(CATEGORIES[0].value);
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [provider, setProvider] = useState<ProviderView | null>(null);
  const [tracking, setTracking] = useState<TrackingView | null>(null);
  const [completionPin, setCompletionPin] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [completedAmount, setCompletedAmount] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [location, setLocation] = useState({ latitude: 44.8176, longitude: 20.4633 });
  const [locationLabel, setLocationLabel] = useState("Beograd · podrazumevana lokacija");

  const [helperProfile, setHelperProfile] = useState<HelperProfile | null>(null);
  const [helperOnline, setHelperOnline] = useState(false);
  const [helperScreen, setHelperScreen] = useState<"register" | "dashboard">("register");
  const [openRequests, setOpenRequests] = useState<OpenRequest[]>([]);
  const [helperBusyId, setHelperBusyId] = useState<string | null>(null);
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regType, setRegType] = useState<HelperType>("ROADSIDE_HELPER");
  const [regRadius, setRegRadius] = useState(15);
  const [successNote, setSuccessNote] = useState("");

  const socketRef = useRef<Socket | null>(null);
  const requestIdRef = useRef<string | null>(null);

  useEffect(() => {
    requestIdRef.current = requestId;
  }, [requestId]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HELPER_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as HelperProfile;
      if (saved?.id) {
        setHelperProfile(saved);
        setHelperScreen("dashboard");
        setHelperOnline(saved.workStatus === "ONLINE_AVAILABLE");
      }
    } catch {
      // Ignore corrupt local cache.
    }
  }, []);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setLocationLabel(`${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)} · GPS`);
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 6000 }
    );
  }, []);

  useEffect(() => {
    const socket = io(API_URL, { transports: ["websocket", "polling"] });
    socketRef.current = socket;

    socket.on("request.accepted", (payload: {
      requestId: string;
      providerId: string;
      providerName: string;
      providerRating: number;
      etaMinutes: number;
      completionPin?: string;
    }) => {
      if (payload.requestId !== requestIdRef.current) return;
      applyAssignment({
        id: payload.requestId,
        status: "ASSIGNED",
        etaMinutes: payload.etaMinutes,
        completionPin: payload.completionPin,
        provider: {
          id: payload.providerId,
          name: payload.providerName,
          ratingAverage: payload.providerRating,
        },
      });
      socket.emit("tracking.subscribe", { requestId: payload.requestId });
    });

    socket.on("tracking.location", (payload: {
      requestId: string;
      providerLocation: { latitude: number; longitude: number };
      etaMinutes: number;
      status: string;
    }) => {
      if (payload.requestId !== requestIdRef.current) return;
      setTracking({
        latitude: payload.providerLocation.latitude,
        longitude: payload.providerLocation.longitude,
        etaMinutes: payload.etaMinutes,
        status: payload.status,
      });
    });

    socket.on("request.cancelled", (payload: { requestId: string; reason?: string }) => {
      if (payload.requestId !== requestIdRef.current) return;
      setError(payload.reason === "MATCHING_TIMEOUT"
        ? "Nismo pronašli pomagača na vreme. Pokušajte ponovo."
        : "Zahtev je otkazan.");
      resetDriver(false);
      setScreen("home");
    });

    socket.on("request.matching_failed", (payload: { requestId: string }) => {
      if (payload.requestId !== requestIdRef.current) return;
      setError("Trenutno nema dostupnih pomagača za ovu uslugu.");
    });

    socket.on("request.created", () => {
      if (mode === "helper" && helperOnline) {
        void refreshOpenRequests();
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [mode, helperOnline]);

  useEffect(() => {
    if (screen !== "waiting" || !requestId) return;
    setWaitSeconds(0);
    const tick = setInterval(() => setWaitSeconds((value) => value + 1), 1000);
    const poll = setInterval(() => {
      void pollRequest(requestId);
    }, 1500);
    void pollRequest(requestId);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [screen, requestId]);

  useEffect(() => {
    if (mode !== "helper" || !helperOnline) return;
    void refreshOpenRequests();
    const poll = setInterval(() => {
      void refreshOpenRequests();
    }, 2500);
    return () => clearInterval(poll);
  }, [mode, helperOnline]);

  function applyAssignment(snapshot: RequestSnapshot) {
    if (!snapshot.provider) return;
    setProvider({
      id: snapshot.provider.id,
      name: snapshot.provider.name,
      rating: snapshot.provider.ratingAverage,
      etaMinutes: snapshot.etaMinutes,
    });
    if (snapshot.completionPin) setCompletionPin(snapshot.completionPin);
    if (snapshot.provider.latitude != null && snapshot.provider.longitude != null) {
      setTracking({
        latitude: snapshot.provider.latitude,
        longitude: snapshot.provider.longitude,
        etaMinutes: snapshot.etaMinutes,
        status: snapshot.status,
      });
    }
    setScreen("tracking");
    socketRef.current?.emit("tracking.subscribe", { requestId: snapshot.id });
  }

  async function pollRequest(id: string) {
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${id}`);
      if (!res.ok) return;
      const data = await res.json() as RequestSnapshot;
      if (["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(data.status)) {
        applyAssignment(data);
      }
      if (data.status === "CANCELLED") {
        setError("Zahtev je otkazan.");
        resetDriver(false);
        setScreen("home");
      }
      if (data.status === "COMPLETED") {
        setScreen("complete");
      }
    } catch {
      // Keep waiting; next poll retries.
    }
  }

  async function refreshOpenRequests() {
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/open/matching`);
      if (!res.ok) return;
      const data = await res.json() as { requests: OpenRequest[] };
      setOpenRequests(data.requests);
    } catch {
      // Ignore transient network errors.
    }
  }

  function resetDriver(clearError = true) {
    setQuote(null);
    setRequestId(null);
    setProvider(null);
    setTracking(null);
    setCompletionPin(null);
    setRating(0);
    setCompletedAmount(0);
    setWaitSeconds(0);
    if (clearError) setError("");
  }

  async function getQuote() {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/quotes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, location }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      setQuote({
        amount: data.amount,
        currency: data.currency,
        etaMinutes: data.etaMinutes,
        surchargeNote: data.surchargeNote,
        summary: data.summary,
      });
      setScreen("quote");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Greška pri učitavanju cene.");
    } finally {
      setLoading(false);
    }
  }

  async function sendRequest() {
    if (!quote) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, location }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      setRequestId(data.id);
      setScreen("waiting");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Greška pri slanju zahteva.");
    } finally {
      setLoading(false);
    }
  }

  async function cancelRequest() {
    if (!requestId) {
      resetDriver();
      setScreen("home");
      return;
    }
    await fetch(`${API_URL}/api/v1/requests/${requestId}/cancel`, { method: "POST" });
    resetDriver();
    setScreen("home");
  }

  async function advanceToOnSite() {
    if (!requestId) return;
    await fetch(`${API_URL}/api/v1/requests/${requestId}/en-route`, { method: "POST" });
    await fetch(`${API_URL}/api/v1/requests/${requestId}/on-site`, { method: "POST" });
    setTracking((prev) => (prev ? { ...prev, status: "ON_SITE" } : prev));
  }

  async function completeRequest() {
    if (!requestId || !completionPin) return;
    setLoading(true);
    setError("");
    try {
      await advanceToOnSite();
      const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: completionPin, rating: rating || undefined, comment: "" }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      setCompletedAmount(data.capturedAmount ?? quote?.amount ?? 0);
      setScreen("complete");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Greška pri završetku.");
    } finally {
      setLoading(false);
    }
  }

  function persistHelper(profile: HelperProfile) {
    setHelperProfile(profile);
    localStorage.setItem(HELPER_STORAGE_KEY, JSON.stringify(profile));
  }

  async function registerHelper() {
    setError("");
    setSuccessNote("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: regName.trim(),
          phone: regPhone.trim(),
          type: regType,
          latitude: location.latitude,
          longitude: location.longitude,
          serviceRadiusKm: regRadius,
        }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      const profile: HelperProfile = {
        id: data.id,
        name: data.name,
        phone: data.phone,
        type: data.type,
        tier: data.tier,
        verificationStatus: data.verificationStatus,
        workStatus: data.workStatus,
        acceptedCategories: data.acceptedCategories ?? [],
        ratingAverage: data.ratingAverage ?? 5,
        serviceRadiusKm: data.serviceRadiusKm ?? regRadius,
      };
      persistHelper(profile);
      setHelperScreen("dashboard");
      setHelperOnline(false);
      setSuccessNote(data.message ?? "Nalog pomagača je kreiran.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Registracija nije uspela.");
    } finally {
      setLoading(false);
    }
  }

  async function toggleHelperOnline() {
    if (!helperProfile) return;
    setError("");
    setSuccessNote("");
    const next = helperOnline ? "OFFLINE" : "ONLINE_AVAILABLE";

    if (next === "ONLINE_AVAILABLE") {
      await fetch(`${API_URL}/api/v1/providers/${helperProfile.id}/location`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(location),
      });
    }

    const res = await fetch(`${API_URL}/api/v1/providers/${helperProfile.id}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      if (res.status === 404) {
        logoutHelper();
        setError("Sačuvani nalog više ne postoji na serveru (npr. posle restarta). Registrujte se ponovo.");
        return;
      }
      setError(await readError(res));
      return;
    }
    const updated = await res.json();
    const profile = {
      ...helperProfile,
      workStatus: updated.workStatus,
      verificationStatus: updated.verificationStatus ?? helperProfile.verificationStatus,
    };
    persistHelper(profile);
    setHelperOnline(next === "ONLINE_AVAILABLE");
    if (next === "ONLINE_AVAILABLE") void refreshOpenRequests();
  }

  async function acceptAsHelper(id: string) {
    if (!helperProfile) return;
    setHelperBusyId(id);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${id}/accept`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerId: helperProfile.id }),
      });
      if (!res.ok) throw new Error(await readError(res));
      setOpenRequests((list) => list.filter((item) => item.id !== id));
      setSuccessNote("Zahtev je prihvaćen. Vozač sada prati vašu lokaciju.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Prihvatanje nije uspelo.");
    } finally {
      setHelperBusyId(null);
    }
  }

  function logoutHelper() {
    localStorage.removeItem(HELPER_STORAGE_KEY);
    setHelperProfile(null);
    setHelperOnline(false);
    setHelperScreen("register");
    setOpenRequests([]);
    setSuccessNote("");
  }

  const selected = CATEGORIES.find((item) => item.value === category);

  return (
    <div className={`app app--${mode}`}>
      <header className="topbar">
        <button className="brand" onClick={() => { setMode("driver"); resetDriver(); setScreen("home"); }}>
          <span className="brand-mark">PN</span>
          <span className="brand-name">PomoćNaPutu</span>
        </button>

        <div className="mode-switch" role="tablist" aria-label="Režim">
          <button
            className={mode === "driver" ? "mode-btn mode-btn--active" : "mode-btn"}
            onClick={() => { setMode("driver"); setError(""); }}
          >
            Vozač
          </button>
          <button
            className={mode === "helper" ? "mode-btn mode-btn--active" : "mode-btn"}
            onClick={() => {
              setMode("helper");
              setError("");
              setSuccessNote("");
              setHelperScreen(helperProfile ? "dashboard" : "register");
            }}
          >
            Pomagač
          </button>
        </div>
      </header>

      {mode === "driver" && screen === "home" && (
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Asistencija na putu · Srbija</p>
            <h1 className="hero-brand">PomoćNaPutu</h1>
            <p className="hero-lead">
              Fiksna cena unapred. Najbliži pomagač za manje od pola minuta. PIN potvrda na licu mesta.
            </p>
            <div className="hero-actions">
              <button className="btn btn--primary" onClick={() => document.getElementById("request-panel")?.scrollIntoView({ behavior: "smooth" })}>
                Zatraži pomoć
              </button>
              <button
                className="btn btn--ghost"
                onClick={() => {
                  setMode("helper");
                  setError("");
                  setSuccessNote("");
                  setHelperScreen(helperProfile ? "dashboard" : "register");
                }}
              >
                Postani pomagač
              </button>
            </div>
          </div>
          <div className="hero-stage" aria-hidden="true">
            <div className="hero-glow" />
            <div className="hero-road" />
          </div>
        </section>
      )}

      <main className="shell">
        {error && <div className="banner banner--error">{error}</div>}
        {successNote && <div className="banner banner--ok">{successNote}</div>}

        {mode === "driver" && screen === "home" && (
          <section className="panel" id="request-panel">
            <div className="panel-head">
              <h2>Šta vam treba?</h2>
              <p>{locationLabel}</p>
            </div>
            <div className="category-grid">
              {CATEGORIES.map((item) => (
                <button
                  key={item.value}
                  className={category === item.value ? "cat cat--active" : "cat"}
                  onClick={() => setCategory(item.value)}
                >
                  <strong>{item.label}</strong>
                  <span>{item.hint}</span>
                </button>
              ))}
            </div>
            <button className="btn btn--primary btn--block" onClick={getQuote} disabled={loading}>
              {loading ? "Računam cenu..." : "Prikaži cenu"}
            </button>
          </section>
        )}

        {mode === "driver" && screen === "quote" && quote && (
          <section className="panel panel--narrow">
            <button className="linkish" onClick={() => setScreen("home")}>Nazad</button>
            <h2>Potvrda zahteva</h2>
            <p className="muted">{selected?.label} · {selected?.hint}</p>
            <div className="quote-grid">
              <div>
                <div className="mega">{quote.amount.toLocaleString("sr-RS")} RSD</div>
                <div className="muted">Fiksna cena</div>
              </div>
              <div>
                <div className="mega">{quote.etaMinutes} min</div>
                <div className="muted">Procenjeni dolazak</div>
              </div>
            </div>
            {quote.surchargeNote && <p className="note">{quote.surchargeNote}</p>}
            <button className="btn btn--primary btn--block" onClick={sendRequest} disabled={loading}>
              {loading ? "Šaljem..." : "Pošalji zahtev"}
            </button>
            <button className="btn btn--ghost btn--block" onClick={() => setScreen("home")}>Otkaži</button>
          </section>
        )}

        {mode === "driver" && screen === "waiting" && (
          <section className="panel panel--narrow panel--center">
            <div className="radar" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <h2>Tražimo pomagača</h2>
            <p className="muted">Automatski dodeljujemo najbližeg slobodnog profila · {waitSeconds}s</p>
            <div className="meta-list">
              <div><span>Usluga</span><strong>{selected?.label}</strong></div>
              <div><span>Cena</span><strong>{quote?.amount.toLocaleString("sr-RS")} RSD</strong></div>
              <div><span>Zahtev</span><strong>{requestId?.slice(0, 8)}</strong></div>
            </div>
            <button className="btn btn--ghost btn--block" onClick={cancelRequest}>Otkaži zahtev</button>
          </section>
        )}

        {mode === "driver" && screen === "tracking" && provider && (
          <section className="panel panel--narrow">
            <div className="provider-row">
              <div className="avatar">{provider.name.slice(0, 1)}</div>
              <div>
                <strong>{provider.name}</strong>
                <div className="muted">★ {provider.rating.toFixed(1)} · {tracking?.status ?? "ASSIGNED"}</div>
              </div>
              <div className="eta-pill">
                <strong>{tracking?.etaMinutes ?? provider.etaMinutes}</strong>
                <span>min</span>
              </div>
            </div>

            <div className="map-frame">
              <MapView
                userLat={location.latitude}
                userLng={location.longitude}
                providerLat={tracking?.latitude}
                providerLng={tracking?.longitude}
                etaMinutes={tracking?.etaMinutes ?? provider.etaMinutes}
              />
            </div>

            {completionPin && (
              <div className="pin-box">
                <span>PIN za završetak</span>
                <strong>{completionPin}</strong>
                <p>Diktirajte ovaj kod pomagaču kad je usluga gotova.</p>
              </div>
            )}

            <div className="stars">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  className={rating >= value ? "star star--on" : "star"}
                  onClick={() => setRating(value)}
                >
                  ★
                </button>
              ))}
            </div>

            <button className="btn btn--primary btn--block" onClick={completeRequest} disabled={loading || !completionPin}>
              {loading ? "Završavam..." : "Potvrdi završetak"}
            </button>
            <button className="btn btn--ghost btn--block" onClick={cancelRequest}>Otkaži</button>
          </section>
        )}

        {mode === "driver" && screen === "complete" && (
          <section className="panel panel--narrow panel--center">
            <p className="eyebrow">Završeno</p>
            <h2>Hvala</h2>
            <p className="muted">Usluga {selected?.label} je potvrđena PIN kodom.</p>
            {completedAmount > 0 && (
              <div className="mega">{completedAmount.toLocaleString("sr-RS")} RSD</div>
            )}
            <button className="btn btn--primary btn--block" onClick={() => { resetDriver(); setScreen("home"); }}>
              Novi zahtev
            </button>
          </section>
        )}

        {mode === "helper" && helperScreen === "register" && (
          <section className="panel panel--narrow">
            <div className="panel-head">
              <h2>Registracija pomagača</h2>
              <p>Kreirajte nalog, uključite dostupnost i primajte zahteve u radijusu.</p>
            </div>

            <label className="field">
              <span>Ime / naziv</span>
              <input
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="npr. Marko Pomoć"
                maxLength={80}
              />
            </label>

            <label className="field">
              <span>Telefon</span>
              <input
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="06x xxx xxxx"
                inputMode="tel"
              />
            </label>

            <label className="field">
              <span>Tip naloga</span>
              <select value={regType} onChange={(e) => setRegType(e.target.value as HelperType)}>
                <option value="ROADSIDE_HELPER">P2P pomagač (guma, akumulator, gorivo)</option>
                <option value="PROFESSIONAL">Pro partner (šlep, zaključano, mehaničar…)</option>
              </select>
            </label>

            <label className="field">
              <span>Radijus usluge (km)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={regRadius}
                onChange={(e) => setRegRadius(Number(e.target.value) || 15)}
              />
            </label>

            <p className="note">Lokacija za registraciju: {locationLabel}</p>

            <button
              className="btn btn--primary btn--block"
              onClick={registerHelper}
              disabled={loading || regName.trim().length < 2 || regPhone.trim().length < 8}
            >
              {loading ? "Kreiram nalog..." : "Registruj se kao pomagač"}
            </button>

            {helperProfile && (
              <button className="btn btn--ghost btn--block" onClick={() => setHelperScreen("dashboard")}>
                Nazad na moj nalog
              </button>
            )}
          </section>
        )}

        {mode === "helper" && helperScreen === "dashboard" && helperProfile && (
          <section className="panel">
            <div className="panel-head">
              <h2>{helperProfile.name}</h2>
              <p>
                {helperProfile.tier === "PRO_PARTNER" ? "Pro partner" : "P2P pomagač"}
                {" · "}
                {helperProfile.verificationStatus === "VERIFIED" ? "verifikovan" : "na čekanju"}
                {" · "}
                radijus {helperProfile.serviceRadiusKm} km
              </p>
            </div>

            <div className="status-chip-row">
              <span className={helperOnline ? "status-chip status-chip--on" : "status-chip"}>
                {helperOnline ? "ONLINE" : "OFFLINE"}
              </span>
              <span className="status-chip">{helperProfile.acceptedCategories.length} kategorija</span>
            </div>

            <button
              className={helperOnline ? "btn btn--danger btn--block" : "btn btn--primary btn--block"}
              onClick={toggleHelperOnline}
            >
              {helperOnline ? "Idi offline" : "Uključi dostupnost"}
            </button>

            <div className="inbox">
              <div className="inbox-head">
                <h3>Otvoreni zahtevi</h3>
                <button className="linkish" onClick={() => void refreshOpenRequests()}>Osveži</button>
              </div>
              {!helperOnline && <p className="muted">Uključite dostupnost da primate nove zahteve.</p>}
              {helperOnline && openRequests.length === 0 && (
                <p className="muted">Nema otvorenih zahteva. Sačekajte ili pošaljite zahtev iz režima Vozač.</p>
              )}
              {openRequests.map((item) => (
                <article className="inbox-item" key={item.id}>
                  <div>
                    <strong>{categoryLabel(item.category)}</strong>
                    <div className="muted">{item.quoteAmount.toLocaleString("sr-RS")} RSD · ETA {item.etaMinutes} min</div>
                  </div>
                  <button
                    className="btn btn--primary"
                    disabled={helperBusyId === item.id}
                    onClick={() => void acceptAsHelper(item.id)}
                  >
                    {helperBusyId === item.id ? "..." : "Prihvati"}
                  </button>
                </article>
              ))}
            </div>

            <div className="helper-footer-actions">
              <button className="btn btn--ghost btn--block" onClick={() => setHelperScreen("register")}>
                Registruj drugi nalog
              </button>
              <button className="linkish" onClick={logoutHelper}>Odjavi ovaj nalog sa uređaja</button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

async function readError(res: Response) {
  try {
    const body = await res.json();
    return body.error ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}
