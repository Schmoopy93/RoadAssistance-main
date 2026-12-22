import { useEffect, useState } from "react";

const API_URL =
  import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? "" : "http://localhost:4000");

interface Proposal {
  id: string;
  kind: "vertical" | "jobType";
  label: string;
  verticalCode?: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  providerName: string;
  rejectionReason?: string;
}

interface DocumentItem {
  id: string;
  providerId: string;
  providerName: string | null;
  documentType: string;
  fileName: string;
  reviewStatus: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  rejectionReason: string | null;
  expiresAt: string | null;
}

const proposalStatus = {
  PENDING: "Čeka odobrenje",
  APPROVED: "Odobreno",
  REJECTED: "Odbijeno",
};

const documentStatus = {
  PENDING: "Čeka pregled",
  APPROVED: "Odobren",
  REJECTED: "Odbijen",
  EXPIRED: "Istekao",
};

async function errorMessage(response: Response) {
  const data = await response.json().catch(() => ({})) as { error?: string };
  return data.error || `Greška (${response.status})`;
}

export function AdminCatalogProposals({ adminKey }: { adminKey: string }) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const headers = { "x-catalog-admin-key": adminKey.trim() };

  async function load() {
    const response = await fetch(`${API_URL}/api/v1/admin/catalog/proposals`, { headers });
    if (!response.ok) {
      setMessage(await errorMessage(response));
      return;
    }
    const data = await response.json() as { proposals: Proposal[] };
    setProposals(data.proposals);
  }

  useEffect(() => {
    void load();
  }, [adminKey]);

  async function decide(id: string, decision: "APPROVED" | "REJECTED") {
    setMessage("");
    const response = await fetch(`${API_URL}/api/v1/admin/catalog/proposals/${id}/decision`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ decision, rejectionReason: reasons[id] }),
    });
    if (!response.ok) {
      setMessage(await errorMessage(response));
      return;
    }
    await load();
  }

  return (
    <section className="admin-card">
      <span className="form-kicker">Predlozi majstora</span>
      <h2>Predložene delatnosti i poslovi</h2>
      {message && <p className="note">{message}</p>}
      {proposals.length === 0 && <p className="note">Nema predloga.</p>}
      <ul className="admin-review-list">
        {proposals.map((proposal) => (
          <li key={proposal.id}>
            <div>
              <strong>{proposal.label}</strong>
              <span>{proposal.kind === "vertical" ? "Delatnost" : `Posao · ${proposal.verticalCode ?? ""}`} · {proposal.providerName} · {proposalStatus[proposal.status]}</span>
              {proposal.rejectionReason && <span>Razlog: {proposal.rejectionReason}</span>}
            </div>
            {proposal.status === "PENDING" && (
              <div className="admin-review-list__actions">
                <input
                  value={reasons[proposal.id] ?? ""}
                  onChange={(event) => setReasons((current) => ({ ...current, [proposal.id]: event.target.value }))}
                  placeholder="Razlog odbijanja"
                />
                <button type="button" className="btn btn--primary btn--sm" onClick={() => void decide(proposal.id, "APPROVED")}>Odobri</button>
                <button type="button" className="btn btn--danger btn--sm" onClick={() => void decide(proposal.id, "REJECTED")}>Odbij</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AdminDocuments({ adminKey }: { adminKey: string }) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const headers = { "x-catalog-admin-key": adminKey.trim() };

  async function load() {
    const response = await fetch(`${API_URL}/api/v1/admin/provider-documents`, { headers });
    if (!response.ok) {
      setMessage(await errorMessage(response));
      return;
    }
    const data = await response.json() as { documents: DocumentItem[] };
    setDocuments(data.documents);
  }

  useEffect(() => {
    void load();
  }, [adminKey]);

  async function review(id: string, decision: "APPROVED" | "REJECTED") {
    setMessage("");
    const response = await fetch(`${API_URL}/api/v1/admin/provider-documents/${id}/review`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ decision, rejectionReason: reasons[id] }),
    });
    if (!response.ok) {
      setMessage(await errorMessage(response));
      return;
    }
    await load();
  }

  async function openFile(id: string) {
    const response = await fetch(`${API_URL}/api/v1/provider-documents/${id}/file`, { headers });
    if (!response.ok) {
      setMessage(await errorMessage(response));
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <section className="admin-card">
      <span className="form-kicker">Dokumenti</span>
      <h2>Dokumenti majstora</h2>
      {message && <p className="note">{message}</p>}
      {documents.length === 0 && <p className="note">Nema poslatih dokumenata.</p>}
      <ul className="admin-review-list">
        {documents.map((doc) => (
          <li key={doc.id}>
            <div>
              <strong>{doc.documentType}</strong>
              <span>{doc.providerName ?? doc.providerId} · {doc.fileName} · {documentStatus[doc.reviewStatus]}</span>
              {doc.expiresAt && <span>Važi do {new Date(doc.expiresAt).toLocaleDateString("sr-Latn-RS")}</span>}
              {doc.rejectionReason && <span>Razlog: {doc.rejectionReason}</span>}
            </div>
            <div className="admin-review-list__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => void openFile(doc.id)}>Otvori</button>
              {doc.reviewStatus === "PENDING" && (
                <>
                  <input
                    value={reasons[doc.id] ?? ""}
                    onChange={(event) => setReasons((current) => ({ ...current, [doc.id]: event.target.value }))}
                    placeholder="Razlog odbijanja"
                  />
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => void review(doc.id, "APPROVED")}>Odobri</button>
                  <button type="button" className="btn btn--danger btn--sm" onClick={() => void review(doc.id, "REJECTED")}>Odbij</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
