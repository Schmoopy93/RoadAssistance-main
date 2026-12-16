import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "./toast";

const API_URL =
  import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? "" : "http://localhost:4000");

const ADMIN_KEY_STORAGE = "krecem.adminKey";

type VerificationFilter = "PENDING" | "VERIFIED" | "REJECTED" | "ALL";

interface AdminProvider {
  id: string;
  userId: string;
  name: string;
  phone?: string | null;
  bio?: string;
  serviceArea?: string;
  type: string;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED";
  workStatus: string;
  acceptedCategories: string[];
  ratingAverage: number;
  ratingCount?: number;
  serviceRadiusKm: number;
  createdAt?: string | null;
}

type WalletSnapshot = {
  availableCredits: number;
  reservedCredits: number;
};

function normalizeAdminKey(value: string): string {
  let next = value.trim();
  if (
    (next.startsWith('"') && next.endsWith('"'))
    || (next.startsWith("'") && next.endsWith("'"))
  ) {
    next = next.slice(1, -1).trim();
  }
  return next;
}

function loadAdminKey(): string {
  try {
    return normalizeAdminKey(sessionStorage.getItem(ADMIN_KEY_STORAGE) ?? "");
  } catch {
    return "";
  }
}

function saveAdminKey(value: string) {
  try {
    const normalized = normalizeAdminKey(value);
    if (normalized) sessionStorage.setItem(ADMIN_KEY_STORAGE, normalized);
    else sessionStorage.removeItem(ADMIN_KEY_STORAGE);
  } catch {
    // Ignore storage failures.
  }
}

async function readError(response: Response) {
  try {
    const data = await response.json() as { error?: string };
    if (data.error) return data.error;
  } catch {
    // Fall through.
  }
  return `Greška (${response.status})`;
}

function statusLabel(status: AdminProvider["verificationStatus"]) {
  switch (status) {
    case "PENDING": return "Na čekanju";
    case "VERIFIED": return "Odobren";
    case "REJECTED": return "Odbijen";
    default: return status;
  }
}

export default function AdminApp() {
  const navigate = useNavigate();
  const toast = useToast();
  const [unlocked, setUnlocked] = useState(() => Boolean(loadAdminKey().trim()));
  const [keyInput, setKeyInput] = useState(() => loadAdminKey());
  const [adminKey, setAdminKey] = useState(() => loadAdminKey());
  const [filter, setFilter] = useState<VerificationFilter>("PENDING");
  const [providers, setProviders] = useState<AdminProvider[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [topupAmount, setTopupAmount] = useState<Record<string, string>>({});
  const [wallets, setWallets] = useState<Record<string, WalletSnapshot | null>>({});

  const adminHeaders = useMemo(() => {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-catalog-admin-key": normalizeAdminKey(adminKey),
    };
    return headers;
  }, [adminKey]);

  const refreshProviders = useCallback(async () => {
    if (!adminKey.trim()) {
      setUnlocked(false);
      toast.error("Unesite CATALOG_ADMIN_KEY iz .env fajla.");
      return;
    }
    setLoading(true);
    try {
      const query = filter === "ALL" ? "all=true" : `all=true&status=${filter}`;
      const response = await fetch(`${API_URL}/api/v1/providers?${query}`, {
        headers: adminHeaders,
      });
      if (response.status === 403) {
        saveAdminKey("");
        setAdminKey("");
        setUnlocked(false);
        throw new Error("Pogrešan admin ključ. Unesite tačan CATALOG_ADMIN_KEY iz .env.");
      }
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as { providers?: AdminProvider[] } | AdminProvider[];
      const list = Array.isArray(data) ? data : (data.providers ?? []);
      setProviders(list.filter(Boolean));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Učitavanje majstora nije uspelo.");
      setProviders([]);
    } finally {
      setLoading(false);
    }
  }, [adminHeaders, adminKey, filter, toast]);

  useEffect(() => {
    document.title = "Admin — Krećem";
    const robots = document.querySelector('meta[name="robots"]');
    if (robots) robots.setAttribute("content", "noindex, nofollow");
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    void refreshProviders();
  }, [unlocked, refreshProviders]);

  function unlock(event: FormEvent) {
    event.preventDefault();
    const next = normalizeAdminKey(keyInput);
    if (!next) {
      toast.error("Unesite CATALOG_ADMIN_KEY iz .env (isti string kao na API-ju).");
      return;
    }
    saveAdminKey(next);
    setAdminKey(next);
    setUnlocked(true);
    toast.success("Admin pristup otključan.");
  }

  function lock() {
    saveAdminKey("");
    setAdminKey("");
    setKeyInput("");
    setUnlocked(false);
    setProviders([]);
    setWallets({});
  }

  async function decide(providerId: string, decision: "VERIFIED" | "REJECTED") {
    setBusyId(providerId);
    try {
      const response = await fetch(`${API_URL}/api/v1/providers/${providerId}/verify`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ decision }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as { welcomeBonusRsd?: number };
      if (decision === "VERIFIED") {
        toast.success(
          data.welcomeBonusRsd
            ? `Odobreno. Welcome bonus: ${data.welcomeBonusRsd.toLocaleString("sr-RS")} RSD.`
            : "Majstor je odobren."
        );
      } else {
        toast.success("Majstor je odbijen.");
      }
      await refreshProviders();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Odlučivanje nije uspelo.");
    } finally {
      setBusyId(null);
    }
  }

  async function loadWallet(providerId: string) {
    setBusyId(providerId);
    try {
      const response = await fetch(`${API_URL}/api/v1/wallet/${providerId}`, {
        headers: adminHeaders,
      });
      if (!response.ok) throw new Error(await readError(response));
      const snapshot = await response.json() as WalletSnapshot;
      setWallets((current) => ({ ...current, [providerId]: snapshot }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Novčanik nije učitan.");
    } finally {
      setBusyId(null);
    }
  }

  async function topup(providerId: string) {
    const raw = topupAmount[providerId]?.trim() ?? "";
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Unesite ispravan iznos dopune.");
      return;
    }
    setBusyId(providerId);
    try {
      const response = await fetch(`${API_URL}/api/v1/wallet/topup`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          providerId,
          amountRsd: amount,
          idempotencyKey: `admin-topup:${providerId}:${Date.now()}`,
          note: "Admin top-up",
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const snapshot = await response.json() as WalletSnapshot;
      setWallets((current) => ({ ...current, [providerId]: snapshot }));
      setTopupAmount((current) => ({ ...current, [providerId]: "" }));
      toast.success(`Dopunjeno ${amount.toLocaleString("sr-RS")} RSD.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Dopuna nije uspela.");
    } finally {
      setBusyId(null);
    }
  }

  const listCount = providers.length;

  if (!unlocked) {
    return (
      <div className="admin-app">
        <header className="admin-topbar">
          <button type="button" className="brand" onClick={() => navigate("/")}>
            <img className="brand-logo" src="/logo.webp" alt="Krećem" width={48} height={46} />
          </button>
          <span className="admin-topbar__label">Administracija</span>
        </header>
        <main className="admin-shell">
          <section className="admin-card admin-card--auth">
            <span className="form-kicker">Admin pristup</span>
            <h1>Otključaj panel</h1>
            <p>
              Unesite isti <code>CATALOG_ADMIN_KEY</code> kao u root <code>.env</code> fajlu
              (API ga čita pri startu). Bez tačnog ključa lista majstora vraća 403.
            </p>
            <form className="admin-auth-form" onSubmit={unlock}>
              <label className="field">
                <span>Admin ključ</span>
                <input
                  type="password"
                  value={keyInput}
                  onChange={(event) => setKeyInput(event.target.value)}
                  placeholder="x-catalog-admin-key"
                  autoComplete="current-password"
                />
              </label>
              <button type="submit" className="btn btn--primary btn--block">
                Ulaz
              </button>
            </form>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="admin-app">
      <header className="admin-topbar">
        <button type="button" className="brand" onClick={() => navigate("/")}>
          <img className="brand-logo" src="/logo.webp" alt="Krećem" width={48} height={46} />
        </button>
        <span className="admin-topbar__label">Administracija</span>
        <div className="admin-topbar__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void refreshProviders()} disabled={loading}>
            {loading ? "Osvežavam…" : "Osveži"}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={lock}>
            Zaključaj
          </button>
        </div>
      </header>

      <main className="admin-shell">
        <section className="admin-hero">
          <div>
            <span className="form-kicker">Operater</span>
            <h1>Majstori</h1>
            <p>Odobri ili odbij prijave. Welcome bonus ide tek posle odobrenja.</p>
          </div>
          <div className="admin-metrics">
            <article><span>Filter</span><strong>{filter === "PENDING" ? "Na čekanju" : filter === "VERIFIED" ? "Odobreni" : filter === "REJECTED" ? "Odbijeni" : "Svi"}</strong></article>
            <article><span>Prikazano</span><strong>{listCount}</strong></article>
          </div>
        </section>

        <div className="admin-filters" role="tablist" aria-label="Filter verifikacije">
          {([
            ["PENDING", "Na čekanju"],
            ["VERIFIED", "Odobreni"],
            ["REJECTED", "Odbijeni"],
            ["ALL", "Svi"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              className={filter === value ? "admin-filter admin-filter--active" : "admin-filter"}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {loading && providers.length === 0 ? (
          <div className="empty-state empty-state--premium">
            <strong>Učitavam…</strong>
            <p>Preuzimam listu majstora.</p>
          </div>
        ) : providers.length === 0 ? (
          <div className="empty-state empty-state--premium">
            <strong>Nema majstora</strong>
            <p>Za izabrani filter trenutno nema naloga.</p>
          </div>
        ) : (
          <div className="admin-provider-list">
            {providers.map((provider) => {
              const wallet = wallets[provider.id];
              return (
                <article className="admin-provider-card" key={provider.id}>
                  <div className="admin-provider-card__head">
                    <div>
                      <strong>{provider.name}</strong>
                      <small>
                        {provider.phone || "Bez telefona"}
                        {provider.serviceArea ? ` · ${provider.serviceArea}` : ""}
                        {` · ${provider.serviceRadiusKm} km`}
                      </small>
                    </div>
                    <span className={`admin-badge admin-badge--${provider.verificationStatus.toLowerCase()}`}>
                      {statusLabel(provider.verificationStatus)}
                    </span>
                  </div>

                  <div className="admin-provider-card__meta">
                    <span>{provider.type}</span>
                    <span>{provider.workStatus}</span>
                    <span>
                      ★ {provider.ratingCount
                        ? `${provider.ratingAverage.toFixed(1)} (${provider.ratingCount})`
                        : "nema ocena"}
                    </span>
                    {provider.createdAt && (
                      <span>{new Date(provider.createdAt).toLocaleString("sr-RS")}</span>
                    )}
                  </div>

                  {provider.acceptedCategories?.length > 0 && (
                    <div className="admin-chips">
                      {provider.acceptedCategories.slice(0, 8).map((code) => (
                        <span key={code}>{code}</span>
                      ))}
                      {provider.acceptedCategories.length > 8 && (
                        <span>+{provider.acceptedCategories.length - 8}</span>
                      )}
                    </div>
                  )}

                  {provider.bio?.trim() && (
                    <p className="admin-provider-card__bio">{provider.bio.trim()}</p>
                  )}

                  <div className="admin-provider-card__actions">
                    {provider.verificationStatus !== "VERIFIED" && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        disabled={busyId === provider.id}
                        onClick={() => void decide(provider.id, "VERIFIED")}
                      >
                        Odobri
                      </button>
                    )}
                    {provider.verificationStatus !== "REJECTED" && (
                      <button
                        type="button"
                        className="btn btn--danger btn--sm"
                        disabled={busyId === provider.id}
                        onClick={() => void decide(provider.id, "REJECTED")}
                      >
                        Odbij
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={busyId === provider.id}
                      onClick={() => void loadWallet(provider.id)}
                    >
                      Novčanik
                    </button>
                  </div>

                  {wallet && (
                    <div className="admin-wallet">
                      <div>
                        <span>Dostupno</span>
                        <strong>{wallet.availableCredits.toLocaleString("sr-RS")} RSD</strong>
                      </div>
                      <div>
                        <span>Rezervisano</span>
                        <strong>{wallet.reservedCredits.toLocaleString("sr-RS")} RSD</strong>
                      </div>
                      <div className="admin-wallet__topup">
                        <input
                          type="number"
                          min={1}
                          step={100}
                          placeholder="Iznos"
                          value={topupAmount[provider.id] ?? ""}
                          onChange={(event) =>
                            setTopupAmount((current) => ({
                              ...current,
                              [provider.id]: event.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={busyId === provider.id}
                          onClick={() => void topup(provider.id)}
                        >
                          Dopuni
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
