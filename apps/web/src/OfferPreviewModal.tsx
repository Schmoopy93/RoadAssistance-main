import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const API_URL =
  import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? "" : "http://localhost:4000");

const APP_LOCALE = "sr-Latn-RS";

export interface OfferPreviewItem {
  id: string;
  category: string;
  quoteAmount: number;
  currency?: string;
  etaMinutes?: number;
  scheduledAt?: string | null;
  intakePhotos?: string[];
  intakeAnswers?: Record<string, string> | null;
  proposedQuoteStatus?: "NONE" | "PENDING" | "ACCEPTED" | "DECLINED";
  proposedQuoteAmount?: number | null;
  createdAt?: string;
}

interface IntakeQuestion {
  id: string;
  label: string;
}

export default function OfferPreviewModal({
  item,
  title,
  distanceLabel,
  relativeLabel,
  busy,
  proposeAmount,
  proposeReason,
  onProposeAmountChange,
  onProposeReasonChange,
  onAccept,
  onDecline,
  onPropose,
  onClose,
}: {
  item: OfferPreviewItem;
  title: string;
  distanceLabel: string;
  relativeLabel: string;
  busy: boolean;
  proposeAmount: number | "";
  proposeReason: string;
  onProposeAmountChange: (value: number | "") => void;
  onProposeReasonChange: (value: string) => void;
  onAccept: () => void;
  onDecline: () => void;
  onPropose: () => void;
  onClose: () => void;
}) {
  const photos = item.intakePhotos ?? [];
  const [activePhoto, setActivePhoto] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [questions, setQuestions] = useState<IntakeQuestion[]>([]);

  useEffect(() => {
    setActivePhoto(0);
    setZoomed(false);
  }, [item.id]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/api/v1/requests/intake-questions?category=${encodeURIComponent(item.category)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { questions?: IntakeQuestion[] } | null) => {
        if (!cancelled && data?.questions) setQuestions(data.questions);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [item.category]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (zoomed) {
        setZoomed(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [zoomed, onClose]);

  const answers = Object.entries(item.intakeAnswers ?? {}).filter(([, value]) => value.trim());
  const currentPhoto = photos[Math.min(activePhoto, Math.max(photos.length - 1, 0))];

  return createPortal(
    <div
      className="request-modal-backdrop offer-preview-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="request-modal offer-preview anim-pop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-preview-title"
      >
        <div className="request-modal__head request-modal__head--bar">
          <div>
            <span className="form-kicker">Oglas klijenta</span>
            <h2 id="offer-preview-title">{title}</h2>
          </div>
          <button
            type="button"
            className="icon-button request-modal__close"
            aria-label="Zatvori"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="offer-preview__gallery">
          {currentPhoto ? (
            <button
              type="button"
              className="offer-preview__main"
              onClick={() => setZoomed(true)}
              aria-label="Uvećaj fotografiju"
            >
              <img src={currentPhoto} alt={`Fotografija ${activePhoto + 1}`} />
              <span>Kliknite za uvećanje</span>
            </button>
          ) : (
            <div className="offer-preview__empty">Klijent nije poslao fotografiju.</div>
          )}
          {photos.length > 1 && (
            <div className="offer-preview__thumbs">
              {photos.map((photo, index) => (
                <button
                  type="button"
                  key={index}
                  className={index === activePhoto ? "offer-preview__thumb offer-preview__thumb--active" : "offer-preview__thumb"}
                  onClick={() => setActivePhoto(index)}
                  aria-label={`Prikaži fotografiju ${index + 1}`}
                  aria-pressed={index === activePhoto}
                >
                  <img src={photo} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="offer-preview__facts">
          <div>
            <span>Cena</span>
            <strong>{item.quoteAmount.toLocaleString(APP_LOCALE)} {item.currency || "RSD"}</strong>
          </div>
          <div>
            <span>Udaljenost</span>
            <strong>{distanceLabel}</strong>
          </div>
          <div>
            <span>{item.scheduledAt ? "Termin" : "Vrsta"}</span>
            <strong>
              {item.scheduledAt
                ? new Date(item.scheduledAt).toLocaleString(APP_LOCALE, {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : item.etaMinutes != null
                  ? `Hitno · ETA ${item.etaMinutes} min`
                  : "Hitno"}
            </strong>
          </div>
          {relativeLabel && (
            <div>
              <span>Poslato</span>
              <strong>{relativeLabel}</strong>
            </div>
          )}
        </div>

        <div className="offer-preview__answers">
          <h3>Odgovori klijenta</h3>
          {answers.length === 0 ? (
            <p className="offer-preview__muted">Klijent nije ostavio dodatni opis.</p>
          ) : (
            <dl>
              {answers.map(([id, value]) => (
                <div key={id}>
                  <dt>{questions.find((question) => question.id === id)?.label ?? "Odgovor"}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <div className="offer-preview__actions">
          {item.proposedQuoteStatus === "PENDING" ? (
            <p className="note note--warn">
              Korekcija poslata
              {item.proposedQuoteAmount != null
                ? ` (${item.proposedQuoteAmount.toLocaleString(APP_LOCALE)} RSD)`
                : ""}
              . Čeka se odgovor klijenta.
            </p>
          ) : (
            <>
              <div className="request-card__decision">
                <button className="btn btn--primary" disabled={busy} onClick={onAccept}>
                  {item.scheduledAt ? "Potvrdi termin" : "Prihvati posao"}
                </button>
                <button className="btn btn--ghost btn--sm" disabled={busy} onClick={onDecline}>
                  Odbij
                </button>
              </div>
              <div className="quote-propose">
                <label>
                  <span>Nova cena</span>
                  <input
                    type="number"
                    min={item.quoteAmount + 1}
                    placeholder={`${item.quoteAmount + 500}`}
                    value={proposeAmount}
                    onChange={(event) => onProposeAmountChange(event.target.value === "" ? "" : Number(event.target.value))}
                  />
                </label>
                <label>
                  <span>Razlog</span>
                  <input
                    type="text"
                    placeholder="npr. dodatni deo / km"
                    value={proposeReason}
                    onChange={(event) => onProposeReasonChange(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn--secondary quote-propose__submit"
                  disabled={busy}
                  onClick={onPropose}
                >
                  Predloži korekciju
                </button>
              </div>
            </>
          )}
        </div>

        {zoomed && currentPhoto && (
          <div
            className="offer-preview__zoom"
            role="presentation"
            onClick={() => setZoomed(false)}
          >
            <img src={currentPhoto} alt={`Uvećana fotografija ${activePhoto + 1}`} />
            <button
              type="button"
              className="icon-button offer-preview__zoom-close"
              aria-label="Zatvori uvećanu fotografiju"
              onClick={() => setZoomed(false)}
            >
              ×
            </button>
          </div>
        )}
      </section>
    </div>,
    document.body
  );
}
