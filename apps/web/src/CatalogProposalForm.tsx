import { useEffect, useState } from "react";

const API_URL =
  import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? "" : "http://localhost:4000");

interface VerticalOption {
  code: string;
  label: string;
}

interface Proposal {
  id: string;
  kind: "vertical" | "jobType";
  label: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  rejectionReason?: string;
  serviceId?: string;
}

const statusLabel: Record<Proposal["status"], string> = {
  PENDING: "Čeka odobrenje",
  APPROVED: "Odobreno",
  REJECTED: "Odbijeno",
};

async function readError(response: Response) {
  try {
    const data = await response.json() as { error?: string };
    return data.error || `Greška (${response.status})`;
  } catch {
    return `Greška (${response.status})`;
  }
}

export default function CatalogProposalForm({
  verticals,
  onChanged,
}: {
  verticals: VerticalOption[];
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"vertical" | "jobType">("jobType");
  const [label, setLabel] = useState("");
  const [hint, setHint] = useState("");
  const [verticalCode, setVerticalCode] = useState("");
  const [withService, setWithService] = useState(true);
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [proposals, setProposals] = useState<Proposal[]>([]);

  async function loadProposals() {
    const response = await fetch(`${API_URL}/api/v1/catalog/proposals/mine`, { credentials: "include" });
    if (!response.ok) return;
    const data = await response.json() as { proposals: Proposal[] };
    setProposals(data.proposals);
  }

  useEffect(() => {
    void loadProposals();
  }, []);

  async function submit() {
    setBusy(true);
    setMessage("");
    try {
      const body: Record<string, unknown> = {
        kind,
        label: label.trim(),
        hint: hint.trim() || undefined,
        verticalCode: kind === "jobType" ? verticalCode : undefined,
      };
      if (kind === "jobType" && withService) {
        body.service = {
          priceRsd: Number(price),
          description: description.trim() || undefined,
        };
      }
      const response = await fetch(`${API_URL}/api/v1/catalog/proposals`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(await readError(response));
      setLabel("");
      setHint("");
      setPrice("");
      setDescription("");
      setMessage("Predlog je poslat administratoru. Oglas vezan za predlog ostaje neaktivan do odobrenja.");
      await loadProposals();
      onChanged?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Predlog nije poslat.");
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = label.trim().length >= 2
    && (kind === "vertical" || Boolean(verticalCode))
    && !(kind === "jobType" && withService && !(Number(price) > 0));

  return (
    <div className="catalog-proposal">
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen((value) => !value)}>
        {open ? "Sakrij predlog nove stavke" : "Predloži novu delatnost ili posao"}
      </button>
      {open && (
        <div className="catalog-proposal__form">
          <label className="field">
            <span>Šta predlažete</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as "vertical" | "jobType")}>
              <option value="jobType">Novi posao u postojećoj delatnosti</option>
              <option value="vertical">Novu delatnost</option>
            </select>
          </label>
          {kind === "jobType" && (
            <label className="field">
              <span>Delatnost</span>
              <select value={verticalCode} onChange={(event) => setVerticalCode(event.target.value)}>
                <option value="">Izaberite delatnost</option>
                {verticals.map((item) => (
                  <option key={item.code} value={item.code}>{item.label}</option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Naziv</span>
            <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={100} />
          </label>
          <label className="field">
            <span>Opis</span>
            <input value={hint} onChange={(event) => setHint(event.target.value)} maxLength={240} />
          </label>
          {kind === "jobType" && (
            <>
              <label className="catalog-proposal__check">
                <input type="checkbox" checked={withService} onChange={(event) => setWithService(event.target.checked)} />
                Sačuvaj i oglas za ovaj posao
              </label>
              {withService && (
                <>
                  <label className="field">
                    <span>Cena (RSD)</span>
                    <input type="number" min={1} value={price} onChange={(event) => setPrice(event.target.value)} />
                  </label>
                  <label className="field">
                    <span>Opis oglasa</span>
                    <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} maxLength={1000} />
                  </label>
                </>
              )}
            </>
          )}
          <button type="button" className="btn btn--primary" disabled={busy || !canSubmit} onClick={() => void submit()}>
            {busy ? "Šaljem…" : "Pošalji predlog"}
          </button>
        </div>
      )}
      {message && <p className="note">{message}</p>}
      {proposals.length > 0 && (
        <ul className="catalog-proposal__list">
          {proposals.map((proposal) => (
            <li key={proposal.id}>
              <strong>{proposal.label}</strong>
              <span>{proposal.kind === "vertical" ? "Delatnost" : "Posao"} · {statusLabel[proposal.status]}</span>
              {proposal.rejectionReason && <span>Razlog: {proposal.rejectionReason}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
