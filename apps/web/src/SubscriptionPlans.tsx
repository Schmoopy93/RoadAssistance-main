import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export type SubscriptionPlanCode = "FREE_CREDITS" | "PRO_MONTHLY" | "ZONE_PARTNER";
type PlanPaymentMethod = "CARD" | "IPS" | "BANK_TRANSFER";
type PlanPaymentStep = "method" | "details" | "processing" | "success";

const APP_LOCALE = "sr-Latn-RS";

const PLANS: {
  code: SubscriptionPlanCode;
  name: string;
  priceRsd: number;
  tagline: string;
  benefits: string[];
  featured?: boolean;
}[] = [
  {
    code: "FREE_CREDITS",
    name: "Besplatni",
    priceRsd: 0,
    tagline: "Za početak rada na platformi",
    benefits: [
      "1.000 RSD bonus kredita za novi verifikovani nalog",
      "Provizija 15%, najmanje 200 RSD po poslu, iz kredita",
      "Do 10 prihvaćenih poslova mesečno",
      "Bez mesečne naknade i bez isteka",
      "Osnovni položaj u katalogu",
    ],
  },
  {
    code: "PRO_MONTHLY",
    name: "PRO",
    priceRsd: 1990,
    tagline: "Za majstore koji redovno primaju poslove",
    benefits: [
      "3.000 RSD bonus kredita, jednom pri prvoj aktivaciji ovog plana",
      "Bez provizije na poslove",
      "Neograničeno primanje zahteva",
      "Položaj u katalogu iznad besplatnog plana",
      "Važi 30 dana, zatim povratak na Besplatni",
      "Plaćanje karticom, IPS uplatnicom ili virmanom",
    ],
    featured: true,
  },
  {
    code: "ZONE_PARTNER",
    name: "Zone partner",
    priceRsd: 3990,
    tagline: "Za najviši položaj u katalogu",
    benefits: [
      "5.000 RSD bonus kredita, jednom pri prvoj aktivaciji ovog plana",
      "Bez provizije na poslove",
      "Neograničeno primanje zahteva",
      "Oznaka „Zone partner“ koju klijenti vide uz vaše ime",
      "Najviši položaj u katalogu, iznad PRO plana",
      "Važi 30 dana, zatim povratak na Besplatni",
      "Plaćanje karticom, IPS uplatnicom ili virmanom",
    ],
  },
];

const COMPARISON: { label: string; values: [string, string, string] }[] = [
  { label: "Cena", values: ["0 RSD", "1.990 RSD za 30 dana", "3.990 RSD za 30 dana"] },
  { label: "Trajanje", values: ["Bez isteka", "30 dana, zatim Besplatni", "30 dana, zatim Besplatni"] },
  { label: "Bonus kredita", values: ["1.000 RSD za novi nalog", "3.000 RSD, jednom", "5.000 RSD, jednom"] },
  { label: "Položaj u katalogu", values: ["Osnovni", "Iznad besplatnog plana", "Najviši, iznad PRO plana"] },
  { label: "Provizija po poslu", values: ["15%, najmanje 200 RSD", "Nema provizije", "Nema provizije"] },
  { label: "Primanje zahteva", values: ["Do 10 prihvaćenih poslova mesečno", "Neograničeno", "Neograničeno"] },
  { label: "Oznaka za klijente", values: ["Nema", "Nema", "Zone partner"] },
  { label: "Plaćanje", values: ["Nije potrebno", "Kartica, IPS, virman", "Kartica, IPS, virman"] },
];

const PAYMENT_METHODS: { id: PlanPaymentMethod; title: string; hint: string }[] = [
  { id: "CARD", title: "Kartica", hint: "Visa / Mastercard (demo forma)" },
  { id: "IPS", title: "IPS skeniraj", hint: "QR uplatnica za mobilno bankarstvo" },
  { id: "BANK_TRANSFER", title: "Virman", hint: "Uplata na račun platforme" },
];

function formatPrice(value: number) {
  return `${value.toLocaleString(APP_LOCALE)} RSD`;
}

export default function SubscriptionPlans({
  activePlan,
  activeTo,
  providerId,
  busy,
  onActivate,
  acceptedThisMonth,
  monthlyLimit,
}: {
  activePlan: SubscriptionPlanCode;
  activeTo: string | null;
  acceptedThisMonth?: number;
  monthlyLimit?: number | null;
  providerId: string;
  busy: boolean;
  onActivate: (plan: SubscriptionPlanCode, paymentMethod?: PlanPaymentMethod) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<SubscriptionPlanCode | null>(null);
  const [step, setStep] = useState<PlanPaymentStep>("method");
  const [method, setMethod] = useState<PlanPaymentMethod>("CARD");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [error, setError] = useState("");

  const selectedPlan = PLANS.find((plan) => plan.code === selected) ?? null;

  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && step !== "processing") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, step]);

  function openPayment(plan: SubscriptionPlanCode) {
    setSelected(plan);
    setStep("method");
    setMethod("CARD");
    setCardNumber("");
    setCardExpiry("");
    setCardCvc("");
    setError("");
  }

  function closePayment() {
    if (step === "processing") return;
    setSelected(null);
  }

  async function confirmPayment() {
    if (!selectedPlan) return;
    if (method === "CARD") {
      const digits = cardNumber.replace(/\D/g, "");
      if (digits.length < 12 || cardExpiry.trim().length < 4 || cardCvc.trim().length < 3) {
        setError("Unesite podatke kartice (simulacija).");
        return;
      }
    }
    setError("");
    setStep("processing");
    await new Promise((resolve) => window.setTimeout(resolve, 1200));
    const ok = await onActivate(selectedPlan.code, method);
    if (ok) {
      setStep("success");
    } else {
      setStep("details");
      setError("Aktivacija plana nije uspela. Pokušajte ponovo.");
    }
  }

  const activeUntil =
    activePlan !== "FREE_CREDITS" && activeTo
      ? new Date(activeTo).toLocaleDateString(APP_LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" })
      : null;

  return (
    <section className="dashboard-card subscription-plans">
      <div className="dashboard-card__head">
        <div>
          <span className="form-kicker">Pretplata</span>
          <h3>Planovi</h3>
          <p className="dashboard-card__lede">
            Izaberite plan koji vam odgovara. Plaćeni planovi se plaćaju karticom, IPS uplatnicom ili virmanom.
            Plaćanje je simulacija, bez prave naplate.
          </p>
        </div>
      </div>
      <p className="note subscription-plans__current">
        Trenutni plan: <strong>{PLANS.find((plan) => plan.code === activePlan)?.name ?? "Besplatni"}</strong>
        {activeUntil && ` · važi do ${activeUntil.replace(/\.$/, "")}`}
        {monthlyLimit != null && typeof acceptedThisMonth === "number" && ` · prihvaćeno ovog meseca: ${acceptedThisMonth} od ${monthlyLimit}`}
        {monthlyLimit == null && activePlan !== "FREE_CREDITS" && " · neograničeno primanje zahteva"}
      </p>

      <div className="subscription-plans__grid">
        {PLANS.map((plan) => {
          const active = plan.code === activePlan;
          return (
            <article
              key={plan.code}
              className={[
                "subscription-plan",
                plan.featured ? "subscription-plan--featured" : "",
                active ? "subscription-plan--active" : "",
              ].filter(Boolean).join(" ")}
            >
              <div className="subscription-plan__top">
                <strong>{plan.name}</strong>
                {active && <span className="subscription-plan__badge">Aktivan</span>}
                {!active && plan.featured && <span className="subscription-plan__badge subscription-plan__badge--soft">Preporučeno</span>}
              </div>
              <p className="subscription-plan__price">
                <strong>{formatPrice(plan.priceRsd)}</strong>
                {plan.priceRsd > 0 && <span>/ 30 dana</span>}
              </p>
              <p className="subscription-plan__tagline">{plan.tagline}</p>
              <ul className="subscription-plan__benefits">
                {plan.benefits.map((benefit) => (
                  <li key={benefit}>{benefit}</li>
                ))}
              </ul>
              <button
                type="button"
                className={plan.priceRsd > 0 ? "btn btn--primary btn--block" : "btn btn--secondary btn--block"}
                disabled={busy || active}
                onClick={() => {
                  if (plan.priceRsd === 0) {
                    void onActivate(plan.code);
                  } else {
                    openPayment(plan.code);
                  }
                }}
              >
                {active ? "Trenutni plan" : plan.priceRsd === 0 ? "Pređi na besplatni" : `Izaberi ${plan.name}`}
              </button>
            </article>
          );
        })}
      </div>

      <div className="subscription-compare">
        <h4>Poređenje planova</h4>
        <div className="subscription-compare__wrap">
          <table className="subscription-compare__table">
            <thead>
              <tr>
                <th scope="col">Osobina</th>
                {PLANS.map((plan) => (
                  <th scope="col" key={plan.code}>{plan.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.values.map((value, index) => (
                    <td key={PLANS[index].code} data-label={PLANS[index].name}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selectedPlan && createPortal(
        <div
          className="request-modal-backdrop topup-sim-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-payment-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closePayment();
          }}
        >
          <section className="request-modal topup-sim plan-payment-modal anim-pop">
            <div className="request-modal__head request-modal__head--bar">
              <div>
                <span className="form-kicker">Plan · DEMO</span>
                {step === "success" ? (
                  <>
                    <h2 id="plan-payment-title" className="plan-payment-modal__success">Plan {selectedPlan.name} je aktivan</h2>
                    <p>Uplata od {formatPrice(selectedPlan.priceRsd)} je evidentirana u simulaciji.</p>
                  </>
                ) : (
                  <>
                    <h2 id="plan-payment-title">Plaćanje plana {selectedPlan.name}</h2>
                    <p>Simulacija bez prave naplate. Iznos: {formatPrice(selectedPlan.priceRsd)} za 30&nbsp;dana.</p>
                  </>
                )}
              </div>
              <button
                type="button"
                className="icon-button request-modal__close"
                aria-label="Zatvori"
                disabled={step === "processing"}
                onClick={closePayment}
              >
                ×
              </button>
            </div>

            {step === "method" && (
              <div className="topup-sim__body">
                <span className="form-kicker">Način plaćanja</span>
                <div className="topup-sim__methods">
                  {PAYMENT_METHODS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`topup-sim__method${method === option.id ? " is-active" : ""}`}
                      onClick={() => setMethod(option.id)}
                    >
                      <strong>{option.title}</strong>
                      <span>{option.hint}</span>
                    </button>
                  ))}
                </div>
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={closePayment}>Otkaži</button>
                  <button type="button" className="btn btn--primary" onClick={() => setStep("details")}>
                    Nastavi na uplatu
                  </button>
                </div>
              </div>
            )}

            {step === "details" && method === "CARD" && (
              <div className="topup-sim__body">
                <span className="form-kicker">Podaci kartice</span>
                <p className="topup-sim__summary">
                  Iznos: <strong>{formatPrice(selectedPlan.priceRsd)}</strong>
                </p>
                <label className="field">
                  <span>Broj kartice</span>
                  <input
                    inputMode="numeric"
                    placeholder="4111 1111 1111 1111"
                    value={cardNumber}
                    onChange={(event) => setCardNumber(event.target.value)}
                    autoComplete="cc-number"
                  />
                </label>
                <div className="topup-sim__row">
                  <label className="field">
                    <span>Važi do</span>
                    <input
                      placeholder="MM/GG"
                      value={cardExpiry}
                      onChange={(event) => setCardExpiry(event.target.value)}
                      autoComplete="cc-exp"
                    />
                  </label>
                  <label className="field">
                    <span>CVC</span>
                    <input
                      inputMode="numeric"
                      placeholder="123"
                      value={cardCvc}
                      onChange={(event) => setCardCvc(event.target.value)}
                      autoComplete="cc-csc"
                    />
                  </label>
                </div>
                <p className="wallet-card__note">Bilo koji broj od najmanje 12 cifara prolazi, jer nema prave naplate.</p>
                {error && <p className="note subscription-plans__error" role="alert">{error}</p>}
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setStep("method")}>Nazad</button>
                  <button type="button" className="btn btn--primary" onClick={() => void confirmPayment()}>
                    Plati {formatPrice(selectedPlan.priceRsd)}
                  </button>
                </div>
              </div>
            )}

            {step === "details" && method === "IPS" && (
              <div className="topup-sim__body">
                <span className="form-kicker">IPS uplatnica</span>
                <div className="topup-sim__qr" aria-hidden="true">
                  <svg viewBox="0 0 120 120" width="148" height="148">
                    <rect width="120" height="120" fill="#f7f4ee" rx="8" />
                    {[
                      [8, 8, 28, 28], [84, 8, 28, 28], [8, 84, 28, 28],
                      [44, 16, 8, 8], [60, 16, 8, 8], [44, 32, 8, 8],
                      [76, 44, 8, 8], [52, 52, 16, 16], [36, 68, 8, 8],
                      [68, 68, 8, 8], [84, 84, 8, 8], [100, 68, 8, 8],
                      [52, 84, 8, 8], [68, 100, 8, 8],
                    ].map(([x, y, w, h], index) => (
                      <rect key={index} x={x} y={y} width={w} height={h} fill="#121826" />
                    ))}
                  </svg>
                </div>
                <p className="topup-sim__summary">
                  Skeniraj u banking aplikaciji · {formatPrice(selectedPlan.priceRsd)}
                  <br />
                  <small>Referenca: KRC-PLAN-{providerId.slice(0, 8).toUpperCase()}</small>
                </p>
                {error && <p className="note subscription-plans__error" role="alert">{error}</p>}
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setStep("method")}>Nazad</button>
                  <button type="button" className="btn btn--primary" onClick={() => void confirmPayment()}>
                    Potvrdi skeniranje
                  </button>
                </div>
              </div>
            )}

            {step === "details" && method === "BANK_TRANSFER" && (
              <div className="topup-sim__body">
                <span className="form-kicker">Uplata na račun</span>
                <div className="topup-sim__bank">
                  <div><span>Primalac</span><strong>Krećem d.o.o. (demo)</strong></div>
                  <div><span>Račun</span><strong>265-0000000001234-56</strong></div>
                  <div><span>Iznos</span><strong>{formatPrice(selectedPlan.priceRsd)}</strong></div>
                  <div><span>Svrha</span><strong>Plan {selectedPlan.name}</strong></div>
                  <div><span>Poziv na broj</span><strong>97 {providerId.replace(/\D/g, "").slice(0, 10) || "1234567890"}</strong></div>
                </div>
                <p className="wallet-card__note">Potvrda simulira da je uplata stigla.</p>
                {error && <p className="note subscription-plans__error" role="alert">{error}</p>}
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setStep("method")}>Nazad</button>
                  <button type="button" className="btn btn--primary" onClick={() => void confirmPayment()}>
                    Potvrdi uplatu
                  </button>
                </div>
              </div>
            )}

            {step === "processing" && (
              <div className="topup-sim__body topup-sim__body--center">
                <div className="topup-sim__spinner" aria-hidden="true" />
                <p>Obrada plaćanja…</p>
              </div>
            )}

            {step === "success" && (
              <div className="topup-sim__body topup-sim__body--center">
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--primary" onClick={closePayment}>
                    Zatvori
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>,
        document.body
      )}
    </section>
  );
}
