import { useEffect, useState } from "react";

const API_URL =
  import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? "" : "http://localhost:4000");

interface DocumentItem {
  id: string;
  documentType: string;
  fileName: string;
  reviewStatus: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  expiresAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

const statusLabel: Record<DocumentItem["reviewStatus"], string> = {
  PENDING: "Čeka pregled",
  APPROVED: "Odobren",
  REJECTED: "Odbijen",
  EXPIRED: "Istekao",
};

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Fajl nije pročitan."));
    reader.readAsDataURL(file);
  });
}

export default function ProviderDocuments() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [documentType, setDocumentType] = useState("Lična karta");
  const [expiresAt, setExpiresAt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch(`${API_URL}/api/v1/providers/me/documents`, { credentials: "include" });
    if (!response.ok) return;
    const data = await response.json() as { documents: DocumentItem[] };
    setDocuments(data.documents);
  }

  useEffect(() => {
    void load();
  }, []);

  async function upload() {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const response = await fetch(`${API_URL}/api/v1/providers/me/documents`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          documentType,
          fileName: file.name,
          dataUrl,
          expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : undefined,
        }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error || "Dokument nije poslat.");
      }
      setFile(null);
      setMessage("Dokument je poslat na pregled.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Dokument nije poslat.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dashboard-card provider-documents">
      <div className="dashboard-card__head">
        <div>
          <span className="form-kicker">Dokumenti</span>
          <h3>Dokumenti za verifikaciju</h3>
        </div>
      </div>
      <p className="note">PDF, JPG ili PNG, do oko 1,4 MB. Dokument vidi samo vi i administrator.</p>
      <div className="provider-documents__form">
        <label className="field">
          <span>Vrsta dokumenta</span>
          <select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
            <option>Lična karta</option>
            <option>Registracija delatnosti</option>
            <option>Sertifikat ili licenca</option>
            <option>Drugi dokument</option>
          </select>
        </label>
        <label className="field">
          <span>Važi do</span>
          <input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
        </label>
        <label className="field">
          <span>Fajl</span>
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
        <button type="button" className="btn btn--primary" disabled={busy || !file} onClick={() => void upload()}>
          {busy ? "Šaljem…" : "Pošalji dokument"}
        </button>
      </div>
      {message && <p className="note">{message}</p>}
      {documents.length === 0 ? (
        <p className="note">Još nema poslatih dokumenata.</p>
      ) : (
        <ul className="provider-documents__list">
          {documents.map((doc) => (
            <li key={doc.id}>
              <div>
                <strong>{doc.documentType}</strong>
                <span>{doc.fileName} · {statusLabel[doc.reviewStatus]}</span>
                {doc.expiresAt && <span>Važi do {new Date(doc.expiresAt).toLocaleDateString("sr-Latn-RS")}</span>}
                {doc.rejectionReason && <span>Razlog: {doc.rejectionReason}</span>}
                {doc.reviewStatus === "EXPIRED" && <span>Pošaljite novi dokument.</span>}
              </div>
              <a className="btn btn--ghost btn--sm" href={`${API_URL}/api/v1/provider-documents/${doc.id}/file`} target="_blank" rel="noreferrer">
                Otvori
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
