export type IntakeQuestion = {
  id: string;
  label: string;
  required?: boolean;
};

const DEFAULT_QUESTIONS: IntakeQuestion[] = [
  { id: "access", label: "Da li je pristup lokaciji slobodan (garaža, parking, dvorište)?", required: true },
  { id: "urgency", label: "Da li je vozilo/uređaj trenutno neupotrebljiv?", required: true },
];

const BY_CATEGORY: Record<string, IntakeQuestion[]> = {
  TIRE_ASSIST: [
    { id: "spare_tire", label: "Da li imate rezervni točak / kit za krpljenje?", required: true },
    { id: "tire_position", label: "Koji točak je problematičan?", required: true },
    { id: "access", label: "Da li je vozilo na bezbednom mestu za rad?", required: true },
  ],
  JUMP_START: [
    { id: "battery_age", label: "Koliko je star akumulator (ako znate)?", required: false },
    { id: "access", label: "Da li se može otvoriti hauba?", required: true },
    { id: "urgency", label: "Da li je vozilo potpuno bez struje?", required: true },
  ],
  LOCKOUT: [
    { id: "lock_type", label: "Koji je tip brave / da li je ključ u autu?", required: true },
    { id: "child_pet", label: "Da li je neko (dete/ljubimac) zaključan unutra?", required: true },
    { id: "access", label: "Gde se nalazi vozilo?", required: true },
  ],
  TOW_OTHER: [
    { id: "vehicle_type", label: "Tip vozila (auto, kombi, SUV)?", required: true },
    { id: "drivable", label: "Da li se točkovi okreću / može li se vući?", required: true },
    { id: "destination", label: "Gde treba odvesti vozilo (ako znate)?", required: false },
  ],
  MECHANIC: [
    { id: "symptom", label: "Šta se tačno dešava (zvuk, dim, upozorenje)?", required: true },
    { id: "access", label: "Da li je pristup haubi/podvozju moguć?", required: true },
    { id: "parts", label: "Da li imate rezervni deo?", required: false },
  ],
  FUEL_DELIVERY: [
    { id: "fuel_type", label: "Koje gorivo treba (benzin/dizel)?", required: true },
    { id: "amount", label: "Koliko litara približno?", required: false },
    { id: "access", label: "Da li je vozilo na bezbednoj lokaciji?", required: true },
  ],
};

export function intakeQuestionsForCategory(category: string): IntakeQuestion[] {
  const key = category.trim().toUpperCase().replace(/[\s-]+/g, "_");
  for (const [code, questions] of Object.entries(BY_CATEGORY)) {
    if (key.includes(code) || category.toUpperCase().includes(code.replace(/_/g, " "))) {
      return questions;
    }
  }
  const lower = category.toLowerCase();
  if (lower.includes("guma") || lower.includes("točk") || lower.includes("tock")) return BY_CATEGORY.TIRE_ASSIST;
  if (lower.includes("akumul") || lower.includes("paljen")) return BY_CATEGORY.JUMP_START;
  if (lower.includes("brav") || lower.includes("ključ") || lower.includes("kljuc")) return BY_CATEGORY.LOCKOUT;
  if (lower.includes("šlep") || lower.includes("slep") || lower.includes("vuč")) return BY_CATEGORY.TOW_OTHER;
  if (lower.includes("goriv")) return BY_CATEGORY.FUEL_DELIVERY;
  return DEFAULT_QUESTIONS;
}

export function assertIntakeComplete(
  category: string,
  photos: string[] | undefined,
  answers: Record<string, string> | undefined
): string | null {
  if (!photos || photos.length < 1) {
    return "Dodajte bar jednu fotografiju kvara pre slanja zahteva.";
  }
  if (photos.length > 3) {
    return "Maksimalno 3 fotografije.";
  }
  for (const photo of photos) {
    if (typeof photo !== "string" || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(photo)) {
      return "Fotografija mora biti JPEG/PNG/WebP data URL.";
    }
    if (photo.length > 900_000) {
      return "Fotografija je prevelika. Kompresujte je pre slanja.";
    }
  }
  const questions = intakeQuestionsForCategory(category);
  const map = answers ?? {};
  for (const question of questions) {
    if (question.required === false) continue;
    const value = String(map[question.id] ?? "").trim();
    if (!value) {
      return `Odgovorite na pitanje: ${question.label}`;
    }
  }
  return null;
}
