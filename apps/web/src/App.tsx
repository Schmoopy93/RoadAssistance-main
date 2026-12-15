import { useEffect, useRef, useState } from "react";
import type { Quote } from "@pomoc-na-putu/shared";
import { io, type Socket } from "socket.io-client";
import MapView from "./MapView";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

const CATEGORIES = [
  { value: "flat tire", label: "🔧 Izgorela guma / vulkanizer", type: "p2p" },
  { value: "battery", label: "🔋 Ispraznjen akumulator", type: "p2p" },
  { value: "fuel", label: "⛽ Nema goriva", type: "p2p" },
  { value: "lockout", label: "🔑 Zaključana kola", type: "p2p" },
  { value: "towing", label: "🚛 Šlep služba", type: "p2p" },
  { value: "mechanic", label: "🛠️ Specijalni servis / majstor", type: "professional" },
  { value: "accident", label: "🚨 Saobraćajna nezgoda", type: "professional" },
  { value: "electrical", label: "⚡ Električni kvar", type: "professional" },
];

type Screen = "home" | "quote" | "waiting" | "tracking" | "complete";

interface Provider {
  id: string;
  name: string;
  rating: number;
  etaMinutes: number;
}

interface TrackingData {
  latitude: number;
  longitude: number;
  etaMinutes: number;
  status: string;
  providerName?: string;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [category, setCategory] = useState(CATEGORIES[0].value);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [tracking, setTracking] = useState<TrackingData | null>(null);
  const [rating, setRating] = useState(0);
  const [completionPin, setCompletionPin] = useState<string | null>(null);
  const [completedAmount, setCompletedAmount] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [location, setLocation] = useState({ latitude: 44.8176, longitude: 20.4633 });
  const [locationLabel, setLocationLabel] = useState("Beograd, Srbija (podrazumevano)");
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setLocationLabel(`${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)} (GPS)`);
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 6000 }
    );
  }, []);

  useEffect(() => {
    if (!requestId) return;
    const socket = io(API_URL);
    socketRef.current = socket;

    socket.on("request.accepted", (payload: {
      requestId: string;
      providerName: string;
      providerRating: number;
      etaMinutes: number;
      completionPin?: string;
    }) => {
      if (payload.requestId !== requestId) return;
      setProvider({ id: payload.requestId, name: payload.providerName, rating: payload.providerRating, etaMinutes: payload.etaMinutes });
      if (payload.completionPin) setCompletionPin(payload.completionPin);
      setScreen("tracking");
      socket.emit("tracking.subscribe", { requestId });
    });

    socket.on("tracking.location", (payload: { requestId: string; providerLocation: { latitude: number; longitude: number }; etaMinutes: number; status: string; providerName?: string }) => {
      if (payload.requestId !== requestId) return;
      setTracking({
        latitude: payload.providerLocation.latitude,
        longitude: payload.providerLocation.longitude,
        etaMinutes: payload.etaMinutes,
        status: payload.status,
        providerName: payload.providerName
      });
    });

    socket.on("request.completed", (payload: { requestId: string }) => {
      if (payload.requestId !== requestId) return;
      setScreen("complete");
    });

    socket.on("request.cancelled", (payload: { requestId: string }) => {
      if (payload.requestId !== requestId) return;
      setScreen("home");
      reset();
    });

    return () => { socket.disconnect(); };
  }, [requestId]);

  function reset() {
    setQuote(null);
    setRequestId(null);
    setProvider(null);
    setTracking(null);
    setRating(0);
    setCompletionPin(null);
    setError("");
  }

  async function getQuote() {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/quotes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, location })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setQuote(await res.json());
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
        body: JSON.stringify({ category, location })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
    if (!requestId) return;
    await fetch(`${API_URL}/api/v1/requests/${requestId}/cancel`, { method: "POST" });
    reset();
    setScreen("home");
  }

  async function completeRequest() {
    if (!requestId || !completionPin) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: completionPin, rating, comment: "" })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCompletedAmount(data.capturedAmount);
      setScreen("complete");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Greška pri završetku.");
    } finally {
      setLoading(false);
    }
  }

  const selectedCategory = CATEGORIES.find(c => c.value === category);

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="logo">🛣️ PomoćNaPutu</div>
        {screen === "home" ? (
          <nav className="header-nav">
            <a href="#usluge">Usluge</a>
            <a href="#kako">Kako funkcioniše</a>
            <a href="#kontakt">Kontakt</a>
            <button className="btn-nav" onClick={() => document.getElementById('zahtev')?.scrollIntoView({ behavior: 'smooth' })}>
              Zatraži pomoć
            </button>
          </nav>
        ) : (
          <div className="header-status">
            <span className={`dot dot-${screen}`} />
            {screen === "quote" && "Potvrdi zahtev"}
            {screen === "waiting" && "Tražimo pomagača..."}
            {screen === "tracking" && "Pomagač dolazi"}
          </div>
        )}
      </header>

      <main className={screen === "home" ? "main main--home" : "main"}>
        {/* ── HOME ── */}
        {screen === "home" && (
          <div className="home-page">

            {/* HERO */}
            <section className="hero-section">
              <div className="hero-content">
                <div className="hero-badge">🇷🇸 Dostupno širom Srbije</div>
                <h1>Ostali ste bez<br /><span>pomoći na putu?</span></h1>
                <p className="hero-sub">
                  PomoćNaPutu povezuje vas sa najbližim stručnim pomagačem za manje od 20 minuta.
                  Fiksna cena unapred — bez iznenađenja, bez cenkanja.
                </p>
                <div className="hero-stats">
                  <div className="stat"><strong>2.400+</strong><span>uspešnih intervencija</span></div>
                  <div className="stat-divider" />
                  <div className="stat"><strong>18 min</strong><span>prosečno vreme dolaska</span></div>
                  <div className="stat-divider" />
                  <div className="stat"><strong>4.9 ★</strong><span>prosečna ocena</span></div>
                </div>
                <button className="btn-hero" onClick={() => document.getElementById('zahtev')?.scrollIntoView({ behavior: 'smooth' })}>
                  Zatraži pomoć odmah →
                </button>
              </div>
              <div className="hero-visual">
                <div className="hero-card-float">
                  <div className="hcf-icon">🚗</div>
                  <div>
                    <div className="hcf-title">Pomagač pronađen</div>
                    <div className="hcf-sub">Marko S. · ★ 4.9 · 12 min</div>
                  </div>
                  <div className="hcf-badge">✓</div>
                </div>
                <div className="hero-map-placeholder">
                  <div className="hmp-pin">📍</div>
                  <div className="hmp-route" />
                  <div className="hmp-car">🚛</div>
                </div>
              </div>
            </section>

            {/* USLUGE */}
            <section className="services-section" id="usluge">
              <div className="section-header">
                <h2>Naše usluge</h2>
                <p>Pokrivamo sve vrste kvarova — od sitnih do ozbiljnih situacija na putu</p>
              </div>
              <div className="services-grid">
                {[
                  { icon: "🔧", title: "Vulkanizer / Izgorela guma", desc: "Zamena rezervnog točka ili popravka gume na licu mesta. Dolazimo sa svom opremom.", price: "od 1.500 RSD", time: "15–25 min" },
                  { icon: "🔋", title: "Ispraznjen akumulator", desc: "Startovanje vozila ili zamena akumulatora. Radimo sa svim tipovima vozila.", price: "od 1.200 RSD", time: "10–20 min" },
                  { icon: "⛽", title: "Nestalo gorivo", desc: "Dostava goriva direktno do vas. Benzin, dizel ili AdBlue — bez čekanja na pumpi.", price: "od 800 RSD", time: "15–30 min" },
                  { icon: "🔑", title: "Zaključana kola", desc: "Otvaranje vozila bez oštećenja. Sertifikovani tehničari sa profesionalnom opremom.", price: "od 2.000 RSD", time: "15–25 min" },
                  { icon: "🚛", title: "Šlep služba", desc: "Prevoz vozila do servisa ili željene lokacije. Platforma, viljuškar ili sajla.", price: "od 3.500 RSD", time: "20–40 min" },
                  { icon: "🛠️", title: "Mobilni mehaničar", desc: "Dijagnostika i popravka na terenu. Motor, kočnice, rashladni sistem i više.", price: "od 2.500 RSD", time: "25–45 min" },
                  { icon: "🚨", title: "Saobraćajna nezgoda", desc: "Hitna asistencija na mestu nezgode. Koordinacija sa osiguranjem i policijom.", price: "od 2.000 RSD", time: "15–30 min" },
                  { icon: "⚡", title: "Električni kvar", desc: "Dijagnostika i popravka elektroinstalacija, osigurača, alternatora i startera.", price: "od 2.000 RSD", time: "20–40 min" },
                ].map(s => (
                  <div className="service-card" key={s.title}>
                    <div className="sc-icon">{s.icon}</div>
                    <h3>{s.title}</h3>
                    <p>{s.desc}</p>
                    <div className="sc-meta">
                      <span className="sc-price">{s.price}</span>
                      <span className="sc-time">⏱ {s.time}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* KAKO FUNKCIONIŠE */}
            <section className="how-section" id="kako">
              <div className="section-header">
                <h2>Kako funkcioniše?</h2>
                <p>Tri jednostavna koraka do pomoći na putu</p>
              </div>
              <div className="steps-grid">
                <div className="step">
                  <div className="step-num">1</div>
                  <h3>Odaberi uslugu</h3>
                  <p>Izaberi vrstu kvara i vidi fiksnu cenu unapred. Bez skrivenih troškova.</p>
                </div>
                <div className="step-arrow">→</div>
                <div className="step">
                  <div className="step-num">2</div>
                  <h3>Pošalji zahtev</h3>
                  <p>Potvrdi lokaciju i zahtev. Sistem automatski pronalazi najbližeg slobodnog pomagača.</p>
                </div>
                <div className="step-arrow">→</div>
                <div className="step">
                  <div className="step-num">3</div>
                  <h3>Prati u realnom vremenu</h3>
                  <p>Prati pomagača na mapi, vidi ETA i plati tek kada je posao završen.</p>
                </div>
              </div>
            </section>

            {/* TRUST */}
            <section className="trust-section">
              <div className="trust-grid">
                <div className="trust-item">✅ <span>Fiksna cena unapred</span></div>
                <div className="trust-item">🔒 <span>Sigurno plaćanje</span></div>
                <div className="trust-item">📍 <span>Praćenje u realnom vremenu</span></div>
                <div className="trust-item">⭐ <span>Provereni pomagači</span></div>
                <div className="trust-item">📞 <span>Podrška 24/7</span></div>
                <div className="trust-item">🇷🇸 <span>Pokriva celu Srbiju</span></div>
              </div>
            </section>

            {/* ZAHTEV FORMA */}
            <section className="request-section" id="zahtev">
              <div className="section-header">
                <h2>Zatraži pomoć odmah</h2>
                <p>Unesite vrstu kvara i vidite cenu za manje od sekunde</p>
              </div>
              <div className="request-card">
                <div className="location-bar">
                  <span className="location-icon">📍</span>
                  <span className="location-text">{locationLabel}</span>
                </div>

                <div className="category-grid">
                  {CATEGORIES.map(cat => (
                    <button
                      key={cat.value}
                      className={`cat-btn ${category === cat.value ? "cat-btn--active" : ""}`}
                      onClick={() => setCategory(cat.value)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {error && <p className="error">{error}</p>}

                <button className="btn btn--primary" onClick={getQuote} disabled={loading}>
                  {loading ? "Učitavam..." : "Prikaži cenu i ETA →"}
                </button>
              </div>
            </section>

            {/* FOOTER */}
            <footer className="footer" id="kontakt">
              <div className="footer-top">
                <div className="footer-brand">
                  <div className="logo">🛣️ PomoćNaPutu</div>
                  <p>Brza i pouzdana pomoć na putu širom Srbije. Dostupni 24 sata, 7 dana u nedelji.</p>
                </div>
                <div className="footer-links">
                  <h4>Usluge</h4>
                  <a href="#usluge">Vulkanizer</a>
                  <a href="#usluge">Šlep služba</a>
                  <a href="#usluge">Akumulator</a>
                  <a href="#usluge">Gorivo</a>
                </div>
                <div className="footer-links">
                  <h4>Kompanija</h4>
                  <a href="#">O nama</a>
                  <a href="#">Postani pomagač</a>
                  <a href="#">Uslovi korišćenja</a>
                  <a href="#">Privatnost</a>
                </div>
                <div className="footer-links">
                  <h4>Kontakt</h4>
                  <a href="tel:+381600000000">📞 060 000 0000</a>
                  <a href="mailto:podrska@pomocnaputu.rs">✉️ podrska@pomocnaputu.rs</a>
                  <span>🕐 Dostupni 24/7</span>
                </div>
              </div>
              <div className="footer-bottom">
                <span>© 2025 PomoćNaPutu. Sva prava zadržana.</span>
                <span>Beograd, Srbija 🇷🇸</span>
              </div>
            </footer>

          </div>
        )}

        {/* ── QUOTE ── */}
        {screen === "quote" && quote && (
          <div className="screen screen--narrow">
            <button className="back-btn" onClick={() => setScreen("home")}>← Nazad</button>
            <h2>Potvrdi zahtev</h2>

            <div className="card">
              <div className="quote-category">{selectedCategory?.label}</div>

              <div className="quote-row">
                <div className="quote-box">
                  <div className="quote-value">{quote.amount.toLocaleString("sr-RS")} RSD</div>
                  <div className="quote-label">Fiksna cena</div>
                </div>
                <div className="quote-box">
                  <div className="quote-value">{quote.etaMinutes} min</div>
                  <div className="quote-label">Procenjeno vreme</div>
                </div>
              </div>

              <div className="info-box">
                <strong>📍 Lokacija:</strong> {locationLabel}
              </div>

              <div className="info-box info-box--note">
                Cena je fiksna i neće se promeniti. Plaćanje se vrši po završetku usluge.
              </div>

              {error && <p className="error">{error}</p>}

              <button className="btn btn--primary" onClick={sendRequest} disabled={loading}>
                {loading ? "Šaljem..." : "Pošalji zahtev pomagačima"}
              </button>
              <button className="btn btn--ghost" onClick={() => setScreen("home")}>Otkaži</button>
            </div>
          </div>
        )}

        {/* ── WAITING ── */}
        {screen === "waiting" && (
          <div className="screen screen--narrow screen--center">
            <div className="spinner-wrap">
              <div className="spinner" />
              <div className="spinner-label">Tražimo najbližeg pomagača...</div>
            </div>

            <div className="card">
              <div className="waiting-info">
                <div><strong>Kategorija:</strong> {selectedCategory?.label}</div>
                <div><strong>Cena:</strong> {quote?.amount.toLocaleString("sr-RS")} RSD</div>
                <div><strong>ID zahteva:</strong> <code>{requestId?.slice(0, 8)}</code></div>
              </div>
              <p className="waiting-note">Pomagač će automatski prihvatiti zahtev. Obično traje 3–7 sekundi u demo modu.</p>
              <button className="btn btn--ghost" onClick={cancelRequest}>Otkaži zahtev</button>
            </div>
          </div>
        )}

        {/* ── TRACKING ── */}
        {screen === "tracking" && provider && (
          <div className="screen screen--narrow">
            <div className="provider-card">
              <div className="provider-avatar">{provider.name.charAt(0)}</div>
              <div className="provider-info">
                <div className="provider-name">{provider.name}</div>
                <div className="provider-rating">{"★".repeat(Math.round(provider.rating))} {provider.rating.toFixed(1)}</div>
              </div>
              <div className="provider-eta">
                <div className="eta-value">{tracking?.etaMinutes ?? provider.etaMinutes}</div>
                <div className="eta-label">min</div>
              </div>
            </div>

            <div className="map-container">
              <MapView
                userLat={location.latitude}
                userLng={location.longitude}
                providerLat={tracking?.latitude}
                providerLng={tracking?.longitude}
                etaMinutes={tracking?.etaMinutes ?? provider.etaMinutes}
              />
              {!tracking && (
                <div className="map-overlay">Čekam prvu lokaciju pomagača...</div>
              )}
            </div>

            <div className="card">
              <div className="tracking-status">
                <span className="pulse" />
                Pomagač je na putu · {selectedCategory?.label}
              </div>

              <div className="rating-section">
                <div className="rating-label">Oceni uslugu (opciono):</div>
                <div className="stars">
                  {[1, 2, 3, 4, 5].map(s => (
                    <button key={s} className={`star ${rating >= s ? "star--active" : ""}`} onClick={() => setRating(s)}>★</button>
                  ))}
                </div>
              </div>

              {error && <p className="error">{error}</p>}
              {completionPin && (
                <p className="pin-hint">PIN za potvrdu usluge: <strong>{completionPin}</strong></p>
              )}
              <button className="btn btn--primary" onClick={completeRequest} disabled={loading || !completionPin}>
                {loading ? "Završavam..." : completionPin ? `Potvrdi završetak usluge (PIN: ${completionPin})` : "Čekam PIN..."}
              </button>
              <button className="btn btn--ghost" onClick={cancelRequest}>Otkaži</button>
            </div>
          </div>
        )}

        {/* ── COMPLETE ── */}
        {screen === "complete" && (
          <div className="screen screen--narrow screen--center">
            <div className="success-icon">✅</div>
            <h2>Usluga završena!</h2>
            <p>Hvala što ste koristili PomoćNaPutu.</p>

            {completedAmount > 0 && (
              <div className="card">
                <div className="receipt">
                  <div className="receipt-row"><span>Usluga</span><span>{selectedCategory?.label}</span></div>
                  <div className="receipt-row receipt-row--total"><span>Ukupno</span><span>{completedAmount.toLocaleString("sr-RS")} RSD</span></div>
                </div>
              </div>
            )}

            <button className="btn btn--primary" onClick={() => { reset(); setScreen("home"); }}>
              Nova vožnja
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
