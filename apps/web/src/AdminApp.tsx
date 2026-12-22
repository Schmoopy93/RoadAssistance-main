import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ListFilterBar, ListPager, paginateItems } from "./listPager";
import { AdminCatalogProposals, AdminDocuments } from "./AdminReviewPanels";
import LogoutIcon from "./LogoutIcon";
import { applyTheme, loadTheme, toggleTheme, type AppTheme } from "./theme";
import { useToast } from "./toast";

const API_URL =
  import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? "" : "http://localhost:4000");

const ADMIN_KEY_STORAGE = "krecem.adminKey";
const APP_LOCALE = "sr-Latn-RS";

type VerificationFilter = "PENDING" | "VERIFIED" | "REJECTED" | "ALL";
type LiveFilter = "all" | "online" | "offline" | "busy";
type AdminTab = "accounts" | "live" | "catalog" | "documents";

interface CatalogVerticalView {
  id: string;
  code: string;
  label: string;
  hint?: string | null;
  sortOrder: number;
  status: string;
}

interface CatalogJobTypeView {
  id: string;
  verticalCode: string;
  code: string;
  label: string;
  hint?: string | null;
  sortOrder: number;
  status: string;
}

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
  sessionActive?: boolean;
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

function workStatusLabel(status: string) {
  switch (status) {
    case "ONLINE_AVAILABLE": return "Dostupan";
    case "OFFLINE": return "Nedostupan";
    case "EN_ROUTE": return "Na putu";
    case "ON_SITE": return "Na lokaciji";
    default: return status;
  }
}

function workStatusTone(status: string): "online" | "offline" | "busy" | "unknown" {
  if (status === "ONLINE_AVAILABLE") return "online";
  if (status === "OFFLINE") return "offline";
  if (status === "EN_ROUTE" || status === "ON_SITE") return "busy";
  return "unknown";
}

/** Van sesije = offline = nedostupan. Dostupan samo ako je ulogovan i ONLINE_AVAILABLE. */
function livePresence(provider: Pick<AdminProvider, "sessionActive" | "workStatus">) {
  if (["EN_ROUTE", "ON_SITE"].includes(provider.workStatus)) {
    return {
      key: "busy" as const,
      label: workStatusLabel(provider.workStatus),
      tone: "busy" as const,
    };
  }
  if (!provider.sessionActive || provider.workStatus === "OFFLINE") {
    return {
      key: "offline" as const,
      label: "Nedostupan",
      tone: "offline" as const,
    };
  }
  if (provider.workStatus === "ONLINE_AVAILABLE") {
    return {
      key: "online" as const,
      label: "Dostupan",
      tone: "online" as const,
    };
  }
  return {
    key: "offline" as const,
    label: "Nedostupan",
    tone: "offline" as const,
  };
}

export default function AdminApp() {
  const navigate = useNavigate();
  const toast = useToast();
  const [unlocked, setUnlocked] = useState(() => Boolean(loadAdminKey().trim()));
  const [keyInput, setKeyInput] = useState(() => loadAdminKey());
  const [adminKey, setAdminKey] = useState(() => loadAdminKey());
  const [adminTab, setAdminTab] = useState<AdminTab>("accounts");
  const [filter, setFilter] = useState<VerificationFilter>("PENDING");
  const [liveFilter, setLiveFilter] = useState<LiveFilter>("all");
  const [providerSearch, setProviderSearch] = useState("");
  const [liveSearch, setLiveSearch] = useState("");
  const [providersPage, setProvidersPage] = useState(1);
  const [livePage, setLivePage] = useState(1);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogPage, setCatalogPage] = useState(1);
  const [providers, setProviders] = useState<AdminProvider[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [topupAmount, setTopupAmount] = useState<Record<string, string>>({});
  const [wallets, setWallets] = useState<Record<string, WalletSnapshot | null>>({});
  const [catalogVerticals, setCatalogVerticals] = useState<CatalogVerticalView[]>([]);
  const [catalogJobs, setCatalogJobs] = useState<CatalogJobTypeView[]>([]);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [verticalForm, setVerticalForm] = useState({
    code: "",
    label: "",
    hint: "",
    sortOrder: "400",
  });
  const [jobForm, setJobForm] = useState({
    verticalCode: "",
    code: "",
    label: "",
    hint: "",
    sortOrder: "10",
  });
  const [theme, setTheme] = useState<AppTheme>(() => loadTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const adminHeaders = useMemo(() => {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-catalog-admin-key": normalizeAdminKey(adminKey),
    };
    return headers;
  }, [adminKey]);

  const refreshProviders = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!adminKey.trim()) {
      setUnlocked(false);
      if (!silent) toast.error("Unesite CATALOG_ADMIN_KEY iz .env fajla.");
      return;
    }
    if (!silent) setLoading(true);
    try {
      // Uživo uvek vuče sve; nalozi po verifikaciji.
      const query = adminTab === "live" || filter === "ALL"
        ? "all=true"
        : `all=true&status=${filter}`;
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
      if (!silent) {
        toast.error(error instanceof Error ? error.message : "Učitavanje majstora nije uspelo.");
        setProviders([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [adminHeaders, adminKey, adminTab, filter, toast]);

  useEffect(() => {
    document.title = "Admin — Krećem";
    const robots = document.querySelector('meta[name="robots"]');
    if (robots) robots.setAttribute("content", "noindex, nofollow");
  }, []);

  const refreshCatalog = useCallback(async () => {
    if (!adminKey.trim()) return;
    setCatalogBusy(true);
    try {
      const [verticalsRes, jobsRes] = await Promise.all([
        fetch(`${API_URL}/api/v1/catalog/verticals?includeInactive=true`, { headers: adminHeaders }),
        fetch(`${API_URL}/api/v1/catalog/job-types?includeInactive=true`, { headers: adminHeaders }),
      ]);
      if (verticalsRes.status === 403 || jobsRes.status === 403) {
        saveAdminKey("");
        setAdminKey("");
        setUnlocked(false);
        throw new Error("Pogrešan admin ključ.");
      }
      if (!verticalsRes.ok) throw new Error(await readError(verticalsRes));
      if (!jobsRes.ok) throw new Error(await readError(jobsRes));
      const verticalsData = await verticalsRes.json() as { verticals: CatalogVerticalView[] };
      const jobsData = await jobsRes.json() as { jobTypes: CatalogJobTypeView[] };
      setCatalogVerticals(verticalsData.verticals ?? []);
      setCatalogJobs(jobsData.jobTypes ?? []);
      setJobForm((current) => ({
        ...current,
        verticalCode: current.verticalCode || verticalsData.verticals?.[0]?.code || "",
      }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Katalog nije učitan.");
    } finally {
      setCatalogBusy(false);
    }
  }, [adminHeaders, adminKey, toast]);

  useEffect(() => {
    if (!unlocked) return;
    if (adminTab === "accounts" || adminTab === "live") void refreshProviders();
    if (adminTab === "catalog") void refreshCatalog();
  }, [unlocked, adminTab, refreshProviders, refreshCatalog]);

  useEffect(() => {
    if (!unlocked || adminTab !== "live") return;

    const POLL_MS = 5000;
    let cancelled = false;

    const tick = () => {
      if (cancelled || document.hidden) return;
      void refreshProviders({ silent: true });
    };

    const timer = window.setInterval(tick, POLL_MS);
    const onVisibility = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [unlocked, adminTab, refreshProviders]);

  useEffect(() => {
    setProvidersPage(1);
  }, [filter, providerSearch, providers.length]);

  useEffect(() => {
    setLivePage(1);
  }, [liveFilter, liveSearch, providers.length]);

  useEffect(() => {
    setCatalogPage(1);
  }, [catalogSearch, catalogVerticals.length]);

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
    setCatalogVerticals([]);
    setCatalogJobs([]);
  }

  function slugCode(value: string) {
    return value
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40);
  }

  async function createVertical(event: FormEvent) {
    event.preventDefault();
    const code = slugCode(verticalForm.code || verticalForm.label);
    if (!code || verticalForm.label.trim().length < 2) {
      toast.error("Unesite kod i naziv delatnosti.");
      return;
    }
    setCatalogBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/catalog/verticals`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          code,
          label: verticalForm.label.trim(),
          hint: verticalForm.hint.trim() || undefined,
          sortOrder: Number(verticalForm.sortOrder) || 0,
          status: "ACTIVE",
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setVerticalForm({ code: "", label: "", hint: "", sortOrder: "400" });
      toast.success("Delatnost je sačuvana.");
      await refreshCatalog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Čuvanje delatnosti nije uspelo.");
    } finally {
      setCatalogBusy(false);
    }
  }

  async function createJobType(event: FormEvent) {
    event.preventDefault();
    const code = slugCode(jobForm.code || jobForm.label);
    if (!jobForm.verticalCode || !code || jobForm.label.trim().length < 2) {
      toast.error("Izaberite delatnost i unesite naziv kategorije.");
      return;
    }
    setCatalogBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/catalog/job-types`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          verticalCode: jobForm.verticalCode,
          code,
          label: jobForm.label.trim(),
          hint: jobForm.hint.trim() || undefined,
          sortOrder: Number(jobForm.sortOrder) || 0,
          status: "ACTIVE",
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setJobForm((current) => ({
        ...current,
        code: "",
        label: "",
        hint: "",
        sortOrder: "10",
      }));
      toast.success("Kategorija je sačuvana.");
      await refreshCatalog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Čuvanje kategorije nije uspelo.");
    } finally {
      setCatalogBusy(false);
    }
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
            ? `Odobreno. Welcome bonus: ${data.welcomeBonusRsd.toLocaleString(APP_LOCALE)} RSD.`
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
      toast.success(`Dopunjeno ${amount.toLocaleString(APP_LOCALE)} RSD.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Dopuna nije uspela.");
    } finally {
      setBusyId(null);
    }
  }

  const providerSearchNeedle = providerSearch.trim().toLowerCase();
  const accountsList = providers.filter((provider) => {
    if (!providerSearchNeedle) return true;
    const haystack = [
      provider.name,
      provider.phone ?? "",
      provider.serviceArea ?? "",
      provider.type,
      ...provider.acceptedCategories,
    ].join(" ").toLowerCase();
    return haystack.includes(providerSearchNeedle);
  });
  const providersPaged = paginateItems(accountsList, providersPage);

  const liveSearchNeedle = liveSearch.trim().toLowerCase();
  const livePresenceList = providers.map((provider) => ({
    provider,
    presence: livePresence(provider),
  }));
  const liveOnlineCount = livePresenceList.filter((item) => item.presence.key === "online").length;
  const liveOfflineCount = livePresenceList.filter((item) => item.presence.key === "offline").length;
  const liveBusyCount = livePresenceList.filter((item) => item.presence.key === "busy").length;
  const liveList = livePresenceList.filter(({ provider, presence }) => {
    if (liveFilter === "online" && presence.key !== "online") return false;
    if (liveFilter === "offline" && presence.key !== "offline") return false;
    if (liveFilter === "busy" && presence.key !== "busy") return false;
    if (!liveSearchNeedle) return true;
    const haystack = [
      provider.name,
      provider.phone ?? "",
      provider.serviceArea ?? "",
    ].join(" ").toLowerCase();
    return haystack.includes(liveSearchNeedle);
  });
  const livePaged = paginateItems(liveList, livePage);

  const catalogSearchNeedle = catalogSearch.trim().toLowerCase();
  const filteredCatalogVerticals = catalogVerticals.filter((vertical) => {
    if (!catalogSearchNeedle) return true;
    const jobs = catalogJobs.filter((job) => job.verticalCode === vertical.code);
    const haystack = [
      vertical.label,
      vertical.code,
      vertical.hint ?? "",
      ...jobs.flatMap((job) => [job.label, job.code, job.hint ?? ""]),
    ].join(" ").toLowerCase();
    return haystack.includes(catalogSearchNeedle);
  });
  const catalogPaged = paginateItems(filteredCatalogVerticals, catalogPage);
  const listCount = accountsList.length;

  if (!unlocked) {
    return (
      <div className="admin-app">
        <header className="admin-topbar">
          <div className="admin-topbar__inner">
            <div className="admin-topbar__brand">
              <button type="button" className="brand brand--admin" onClick={() => navigate("/")}>
                <img className="brand-logo" src="/logo-main.webp" alt="Krećem" width={36} height={36} />
              </button>
              <span className="admin-topbar__divider" aria-hidden="true" />
              <span className="admin-topbar__label">Administracija</span>
            </div>
            <div className="admin-topbar__actions">
              <button
                type="button"
                className="topbar-theme-btn"
                aria-label={theme === "light" ? "Uključi tamnu temu" : "Uključi svetlu temu"}
                title={theme === "light" ? "Tamna tema" : "Svetla tema"}
                onClick={() => setTheme((current) => toggleTheme(current))}
              >
                {theme === "light" ? (
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M21 14.3A8.5 8.5 0 0 1 9.7 3 7 7 0 1 0 21 14.3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </header>
        <main className="admin-shell">
          <section className="admin-card admin-card--auth">
            <span className="form-kicker">Admin pristup</span>
            <h1>Otključaj panel</h1>
            <form className="admin-auth-form" onSubmit={unlock}>
              <label className="field">
                <span>Admin ključ</span>
                <input
                  type="password"
                  value={keyInput}
                  onChange={(event) => setKeyInput(event.target.value)}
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
        <div className="admin-topbar__inner">
          <div className="admin-topbar__brand">
            <button type="button" className="brand brand--admin" onClick={() => navigate("/")}>
              <img className="brand-logo" src="/logo-main.webp" alt="Krećem" width={36} height={36} />
            </button>
            <span className="admin-topbar__divider" aria-hidden="true" />
            <span className="admin-topbar__label">Administracija</span>
          </div>
          <div className="admin-topbar__actions">
            <button
              type="button"
              className="topbar-theme-btn"
              aria-label={theme === "light" ? "Uključi tamnu temu" : "Uključi svetlu temu"}
              title={theme === "light" ? "Tamna tema" : "Svetla tema"}
              onClick={() => setTheme((current) => toggleTheme(current))}
            >
              {theme === "light" ? (
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M21 14.3A8.5 8.5 0 0 1 9.7 3 7 7 0 1 0 21 14.3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => void (
                adminTab === "catalog" ? refreshCatalog() : refreshProviders()
              )}
              disabled={loading || catalogBusy}
              aria-label={(loading || catalogBusy) ? "Osvežavam…" : "Osveži"}
              title={(loading || catalogBusy) ? "Osvežavam…" : "Osveži"}
            >
              {(loading || catalogBusy) ? "…" : "↻"}
            </button>
            <button type="button" className="topbar-logout" onClick={lock} aria-label="Odjava" title="Odjava">
              <LogoutIcon />
            </button>
          </div>
        </div>
      </header>

      <main className="admin-shell">
        <div className="admin-tabs" role="tablist" aria-label="Admin sekcije">
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === "accounts"}
            className={adminTab === "accounts" ? "admin-tab admin-tab--active" : "admin-tab"}
            onClick={() => setAdminTab("accounts")}
          >
            Nalozi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === "live"}
            className={adminTab === "live" ? "admin-tab admin-tab--active" : "admin-tab"}
            onClick={() => setAdminTab("live")}
          >
            Uživo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === "catalog"}
            className={adminTab === "catalog" ? "admin-tab admin-tab--active" : "admin-tab"}
            onClick={() => setAdminTab("catalog")}
          >
            Katalog
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === "documents"}
            className={adminTab === "documents" ? "admin-tab admin-tab--active" : "admin-tab"}
            onClick={() => setAdminTab("documents")}
          >
            Dokumenti
          </button>
        </div>

        {adminTab === "accounts" && (
          <>
            <section className="admin-hero">
              <div>
                <span className="form-kicker">Verifikacija</span>
                <h1>Nalozi majstora</h1>
                <p>Spisak po odobrenju. Welcome bonus ide tek posle odobrenja.</p>
              </div>
              <div className="admin-metrics">
                <article><span>Prikaz</span><strong>{filter === "PENDING" ? "Na čekanju" : filter === "VERIFIED" ? "Odobreni" : filter === "REJECTED" ? "Odbijeni" : "Svi"}</strong></article>
                <article><span>U tabeli</span><strong>{listCount}</strong></article>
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

            <label className="list-search">
              <span className="sr-only">Pretraži naloge</span>
              <input
                type="search"
                value={providerSearch}
                onChange={(event) => setProviderSearch(event.target.value)}
                placeholder="Pretraži ime, telefon, oblast…"
              />
            </label>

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
            ) : accountsList.length === 0 ? (
              <div className="empty-state empty-state--premium">
                <strong>Nema rezultata</strong>
                <p>Nijedan nalog ne odgovara pretrazi.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Majstor</th>
                      <th>Status</th>
                      <th>Tip</th>
                      <th>Ocena</th>
                      <th>Datum</th>
                      <th>Akcije</th>
                    </tr>
                  </thead>
                  <tbody>
                    {providersPaged.items.map((provider) => {
                      const wallet = wallets[provider.id];
                      return (
                        <tr key={provider.id}>
                          <td data-label="Majstor">
                            <strong>{provider.name}</strong>
                            <small>
                              {provider.phone || "Bez telefona"}
                              {provider.serviceArea ? ` · ${provider.serviceArea}` : ""}
                            </small>
                          </td>
                          <td data-label="Status">
                            <span className={`admin-badge admin-badge--${provider.verificationStatus.toLowerCase()}`}>
                              {statusLabel(provider.verificationStatus)}
                            </span>
                          </td>
                          <td data-label="Tip">{provider.type}</td>
                          <td data-label="Ocena">
                            {provider.ratingCount
                              ? `★ ${provider.ratingAverage.toFixed(1)} (${provider.ratingCount})`
                              : "—"}
                          </td>
                          <td data-label="Datum">
                            {provider.createdAt
                              ? new Date(provider.createdAt).toLocaleString(APP_LOCALE, {
                                  day: "2-digit",
                                  month: "2-digit",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </td>
                          <td data-label="Akcije">
                            <div className="admin-table__actions">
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
                              <div className="admin-wallet admin-wallet--inline">
                                <span>{wallet.availableCredits.toLocaleString(APP_LOCALE)} RSD</span>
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
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <ListPager
                  page={providersPaged.page}
                  totalPages={providersPaged.totalPages}
                  total={providersPaged.total}
                  onChange={setProvidersPage}
                  label="Stranice naloga"
                />
              </div>
            )}
          </>
        )}

        {adminTab === "live" && (
          <>
            <section className="admin-hero">
              <div>
                <span className="form-kicker">Realtime · 5s</span>
                <h1>Uživo na aplikaciji</h1>
                <p>Dostupan = online u aplikaciji. Nedostupan = offline. Na poslu = put / lokacija.</p>
              </div>
              <div className="admin-metrics">
                <article><span>Dostupni</span><strong>{liveOnlineCount}</strong></article>
                <article><span>Nedostupni</span><strong>{liveOfflineCount}</strong></article>
                <article><span>Na poslu</span><strong>{liveBusyCount}</strong></article>
              </div>
            </section>

            <ListFilterBar
              label="Prisustvo"
              value={liveFilter}
              onChange={setLiveFilter}
              options={[
                { value: "all", label: "Svi" },
                { value: "online", label: "Dostupni" },
                { value: "offline", label: "Nedostupni" },
                { value: "busy", label: "Na poslu" },
              ]}
            />

            <label className="list-search">
              <span className="sr-only">Pretraži uživo</span>
              <input
                type="search"
                value={liveSearch}
                onChange={(event) => setLiveSearch(event.target.value)}
                placeholder="Pretraži ime ili telefon…"
              />
            </label>

            {loading && providers.length === 0 ? (
              <div className="empty-state empty-state--premium">
                <strong>Učitavam…</strong>
                <p>Preuzimam prisustvo majstora.</p>
              </div>
            ) : liveList.length === 0 ? (
              <div className="empty-state empty-state--premium">
                <strong>Nema majstora</strong>
                <p>Za izabrani filter trenutno nema stavki.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Majstor</th>
                      <th>Status</th>
                      <th>Verifikacija</th>
                      <th>Ocena</th>
                    </tr>
                  </thead>
                  <tbody>
                    {livePaged.items.map(({ provider, presence }) => (
                      <tr key={provider.id}>
                        <td data-label="Majstor">
                          <strong>{provider.name}</strong>
                          <small>{provider.phone || "Bez telefona"}</small>
                        </td>
                        <td data-label="Status">
                          <span
                            className={`admin-status-pill admin-status-pill--${presence.tone}`}
                            title={
                              presence.key === "offline"
                                ? "Offline / van aplikacije"
                                : provider.workStatus
                            }
                          >
                            <i aria-hidden="true" />
                            {presence.label}
                          </span>
                        </td>
                        <td data-label="Verifikacija">
                          <span className={`admin-badge admin-badge--${provider.verificationStatus.toLowerCase()}`}>
                            {statusLabel(provider.verificationStatus)}
                          </span>
                        </td>
                        <td data-label="Ocena">
                          {provider.ratingCount
                            ? `★ ${provider.ratingAverage.toFixed(1)} (${provider.ratingCount})`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ListPager
                  page={livePaged.page}
                  totalPages={livePaged.totalPages}
                  total={livePaged.total}
                  onChange={setLivePage}
                  label="Stranice uživo"
                />
              </div>
            )}
          </>
        )}

        {adminTab === "catalog" && (
          <>
            <section className="admin-hero">
              <div>
                <span className="form-kicker">Katalog</span>
                <h1>Delatnosti i kategorije</h1>
                <p>Dodaj nove delatnosti i poslove. Upis ide u memoriju i bazu.</p>
              </div>
              <div className="admin-metrics">
                <article><span>Delatnosti</span><strong>{catalogVerticals.length}</strong></article>
                <article><span>Kategorije</span><strong>{catalogJobs.length}</strong></article>
                <article><span>Prikazano</span><strong>{filteredCatalogVerticals.length}</strong></article>
              </div>
            </section>

            <div className="admin-catalog-grid">
              <section className="admin-card">
                <span className="form-kicker">Nova delatnost</span>
                <h2>Dodaj delatnost</h2>
                <form className="admin-catalog-form" onSubmit={createVertical}>
                  <label className="field">
                    <span>Naziv</span>
                    <input
                      value={verticalForm.label}
                      onChange={(event) => {
                        const label = event.target.value;
                        setVerticalForm((current) => ({
                          ...current,
                          label,
                          code: current.code || slugCode(label),
                        }));
                      }}
                      placeholder="npr. Staklorezac"
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Kod</span>
                    <input
                      value={verticalForm.code}
                      onChange={(event) => setVerticalForm((current) => ({ ...current, code: slugCode(event.target.value) }))}
                      placeholder="GLASS_CUTTER"
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Opis / hint</span>
                    <input
                      value={verticalForm.hint}
                      onChange={(event) => setVerticalForm((current) => ({ ...current, hint: event.target.value }))}
                      placeholder="Kratak opis"
                    />
                  </label>
                  <label className="field">
                    <span>Redosled</span>
                    <input
                      type="number"
                      min={0}
                      value={verticalForm.sortOrder}
                      onChange={(event) => setVerticalForm((current) => ({ ...current, sortOrder: event.target.value }))}
                    />
                  </label>
                  <button type="submit" className="btn btn--primary" disabled={catalogBusy}>
                    {catalogBusy ? "Čuvam…" : "Sačuvaj delatnost"}
                  </button>
                </form>
              </section>

              <section className="admin-card">
                <span className="form-kicker">Nova kategorija</span>
                <h2>Dodaj posao</h2>
                <form className="admin-catalog-form" onSubmit={createJobType}>
                  <label className="field">
                    <span>Delatnost</span>
                    <select
                      value={jobForm.verticalCode}
                      onChange={(event) => setJobForm((current) => ({ ...current, verticalCode: event.target.value }))}
                      required
                    >
                      <option value="">Izaberi delatnost</option>
                      {catalogVerticals.map((vertical) => (
                        <option key={vertical.code} value={vertical.code}>
                          {vertical.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Naziv posla</span>
                    <input
                      value={jobForm.label}
                      onChange={(event) => {
                        const label = event.target.value;
                        setJobForm((current) => ({
                          ...current,
                          label,
                          code: current.code || slugCode(label),
                        }));
                      }}
                      placeholder="npr. Zamena stakla na prozoru"
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Kod</span>
                    <input
                      value={jobForm.code}
                      onChange={(event) => setJobForm((current) => ({ ...current, code: slugCode(event.target.value) }))}
                      placeholder="GLASS_WINDOW_PANE"
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Opis / hint</span>
                    <input
                      value={jobForm.hint}
                      onChange={(event) => setJobForm((current) => ({ ...current, hint: event.target.value }))}
                      placeholder="Kratak opis"
                    />
                  </label>
                  <label className="field">
                    <span>Redosled</span>
                    <input
                      type="number"
                      min={0}
                      value={jobForm.sortOrder}
                      onChange={(event) => setJobForm((current) => ({ ...current, sortOrder: event.target.value }))}
                    />
                  </label>
                  <button type="submit" className="btn btn--primary" disabled={catalogBusy}>
                    {catalogBusy ? "Čuvam…" : "Sačuvaj kategoriju"}
                  </button>
                </form>
              </section>
            </div>

            <AdminCatalogProposals adminKey={adminKey} />

            <section className="admin-card">
              <div className="admin-card__head">
                <div>
                  <span className="form-kicker">Pregled</span>
                  <h2>Trenutni katalog</h2>
                </div>
              </div>
              <label className="list-search">
                <span className="sr-only">Pretraži katalog</span>
                <input
                  type="search"
                  value={catalogSearch}
                  onChange={(event) => setCatalogSearch(event.target.value)}
                  placeholder="Pretraži delatnost ili posao…"
                />
              </label>
              {catalogBusy && catalogVerticals.length === 0 ? (
                <p className="note">Učitavam katalog…</p>
              ) : filteredCatalogVerticals.length === 0 ? (
                <div className="empty-state empty-state--premium">
                  <strong>Nema rezultata</strong>
                  <p>Nijedna delatnost ne odgovara pretrazi.</p>
                </div>
              ) : (
                <div className="admin-catalog-list">
                  {catalogPaged.items.map((vertical) => {
                    const jobs = catalogJobs.filter((job) => {
                      if (job.verticalCode !== vertical.code) return false;
                      if (!catalogSearchNeedle) return true;
                      return [job.label, job.code, job.hint ?? ""]
                        .join(" ")
                        .toLowerCase()
                        .includes(catalogSearchNeedle)
                        || vertical.label.toLowerCase().includes(catalogSearchNeedle)
                        || vertical.code.toLowerCase().includes(catalogSearchNeedle);
                    });
                    return (
                      <article key={vertical.code} className="admin-catalog-item">
                        <header>
                          <strong>{vertical.label}</strong>
                          <small>{vertical.code} · {jobs.length} poslova · sort {vertical.sortOrder}</small>
                        </header>
                        {jobs.length > 0 && (
                          <ul>
                            {jobs.map((job) => (
                              <li key={job.code}>
                                <span>{job.label}</span>
                                <em>{job.code}</em>
                              </li>
                            ))}
                          </ul>
                        )}
                      </article>
                    );
                  })}
                  <ListPager
                    page={catalogPaged.page}
                    totalPages={catalogPaged.totalPages}
                    total={catalogPaged.total}
                    onChange={setCatalogPage}
                    label="Stranice kataloga"
                  />
                </div>
              )}
            </section>
          </>
        )}

        {adminTab === "documents" && <AdminDocuments adminKey={adminKey} />}
      </main>
    </div>
  );
}
