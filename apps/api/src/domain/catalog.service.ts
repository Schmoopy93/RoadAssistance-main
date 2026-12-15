import { randomUUID } from "node:crypto";

export type CatalogItemStatus = "ACTIVE" | "INACTIVE" | "PENDING";

export interface CatalogVertical {
  id: string;
  code: string;
  label: string;
  hint?: string;
  sortOrder: number;
  status: CatalogItemStatus;
}

export interface CatalogJobType {
  id: string;
  verticalId: string;
  verticalCode: string;
  code: string;
  label: string;
  hint?: string;
  legacyValue?: string;
  sortOrder: number;
  status: CatalogItemStatus;
}

export interface CatalogVerticalInput {
  code: string;
  label: string;
  hint?: string;
  sortOrder?: number;
  status?: CatalogItemStatus;
}

export interface CatalogJobTypeInput {
  verticalCode: string;
  code: string;
  label: string;
  hint?: string;
  legacyValue?: string;
  sortOrder?: number;
  status?: CatalogItemStatus;
}

const SEED_VERTICALS: CatalogVerticalInput[] = [
  { code: "ROADSIDE", label: "Putna pomoć", hint: "Kvarovi i asistencija na putu", sortOrder: 10 },
  { code: "AUTO_SERVICE", label: "Auto servis", hint: "Servis i popravke u radionici", sortOrder: 15 },
  { code: "PLUMBING", label: "Vodoinstalater", hint: "Voda, kanalizacija, grejanje", sortOrder: 20 },
  { code: "ELECTRICAL_HOME", label: "Električar", hint: "Kućne i poslovne instalacije", sortOrder: 30 },
  { code: "HVAC", label: "Klima i grejanje", hint: "Montaža i servis klima uređaja", sortOrder: 40 },
  { code: "LOCKSMITH", label: "Bravar", hint: "Brave, ključevi, hitno otvaranje", sortOrder: 50 },
  { code: "CLEANING", label: "Čišćenje", hint: "Stan, kancelarija, dubinsko čišćenje", sortOrder: 60 },
  { code: "HANDYMAN", label: "Majstorski radovi", hint: "Sitne popravke i montaže", sortOrder: 70 },
  { code: "APPLIANCE", label: "Servis uređaja", hint: "Veš mašine, frižideri, šporeti", sortOrder: 80 },
  { code: "PAINTING", label: "Moleraj", hint: "Unutrašnje i spoljašnje farbanje", sortOrder: 90 },
  { code: "CARPENTRY", label: "Stolarija", hint: "Nameštaj, vrata, montaža", sortOrder: 100 },
  { code: "GLASS", label: "Staklo i PVC", hint: "Prozori, stakla, roletene", sortOrder: 105 },
  { code: "TILE", label: "Keramičar", hint: "Pločice, fugovanje, hidroizolacija", sortOrder: 108 },
  { code: "ROOFING", label: "Krovovi i oluci", hint: "Popravka krova, oluci, izolacija", sortOrder: 112 },
  { code: "DRYWALL", label: "Gipsarske radove", hint: "Pregradni zidovi, plafoni, knauf", sortOrder: 116 },
  { code: "MOVING", label: "Selidbe", hint: "Pakovanje, prenos, demontaža", sortOrder: 120 },
  { code: "PEST_CONTROL", label: "Dezinsekcija", hint: "Insekti, glodari, preventiva", sortOrder: 130 },
  { code: "LANDSCAPING", label: "Bašta i dvorište", hint: "Košenje, uređenje, održavanje", sortOrder: 140 },
  { code: "FENCE", label: "Ograde i kapije", hint: "Montaža, popravka, automatika", sortOrder: 145 },
  { code: "IT_HOME", label: "IT i pametni dom", hint: "Mreža, TV, pametni uređaji", sortOrder: 150 },
];

const SEED_JOB_TYPES: CatalogJobTypeInput[] = [
  { verticalCode: "ROADSIDE", code: "JUMP_START", label: "Akumulator", hint: "Paljenje na kablove", legacyValue: "battery", sortOrder: 10 },
  { verticalCode: "ROADSIDE", code: "TIRE_ASSIST", label: "Guma", hint: "Zamena / krpljenje", legacyValue: "flat tire", sortOrder: 20 },
  { verticalCode: "ROADSIDE", code: "FUEL_DELIVERY", label: "Gorivo", hint: "Dostava do vozila", legacyValue: "fuel", sortOrder: 30 },
  { verticalCode: "ROADSIDE", code: "LOCKOUT", label: "Zaključano", hint: "Otvaranje bez oštećenja", legacyValue: "lockout", sortOrder: 40 },
  { verticalCode: "ROADSIDE", code: "TOW_OTHER", label: "Šlep", hint: "Prevoz do servisa", legacyValue: "towing", sortOrder: 50 },
  { verticalCode: "ROADSIDE", code: "MECHANIC", label: "Mehaničar", hint: "Popravka na terenu", legacyValue: "mechanic", sortOrder: 60 },
  { verticalCode: "ROADSIDE", code: "ACCIDENT", label: "Nezgoda", hint: "Hitna asistencija", legacyValue: "accident", sortOrder: 70 },
  { verticalCode: "ROADSIDE", code: "ELECTRICAL", label: "Elektrika vozila", hint: "Dijagnostika kvarova", legacyValue: "electrical", sortOrder: 80 },
  { verticalCode: "ROADSIDE", code: "WINCH_RECOVERY", label: "Lanac / izvlačenje", hint: "Izvlačenje zaglavljenog vozila", sortOrder: 90 },
  { verticalCode: "ROADSIDE", code: "SPARE_TIRE", label: "Rezervna guma", hint: "Montaža rezervnog točka", sortOrder: 100 },

  { verticalCode: "AUTO_SERVICE", code: "OIL_CHANGE", label: "Zamena ulja", hint: "Ulje i filteri", sortOrder: 10 },
  { verticalCode: "AUTO_SERVICE", code: "CAR_DIAGNOSTICS", label: "Dijagnostika", hint: "Računarska dijagnostika", sortOrder: 20 },
  { verticalCode: "AUTO_SERVICE", code: "BRAKE_SERVICE", label: "Kočnice", hint: "Ploče, diskovi, tečnost", sortOrder: 30 },

  { verticalCode: "PLUMBING", code: "PIPE_LEAK", label: "Curenje cevi", hint: "Hitna intervencija", sortOrder: 10 },
  { verticalCode: "PLUMBING", code: "CLOGGED_DRAIN", label: "Začepljenje", hint: "Odgušenje odvoda", sortOrder: 20 },
  { verticalCode: "PLUMBING", code: "FAUCET_REPAIR", label: "Slavine i armature", hint: "Zamena / popravka", sortOrder: 30 },
  { verticalCode: "PLUMBING", code: "WATER_HEATER", label: "Bojler", hint: "Servis i zamena", sortOrder: 40 },
  { verticalCode: "PLUMBING", code: "TOILET_REPAIR", label: "WC / vodokotlić", hint: "Popravka i zamena", sortOrder: 50 },
  { verticalCode: "PLUMBING", code: "HEATING_PIPES", label: "Grejne instalacije", hint: "Cevovod i radiatori", sortOrder: 60 },

  { verticalCode: "ELECTRICAL_HOME", code: "OUTLET_FAULT", label: "Utičnice i prekidači", hint: "Popravka instalacije", sortOrder: 10 },
  { verticalCode: "ELECTRICAL_HOME", code: "POWER_OUTAGE", label: "Nestanak struje", hint: "Dijagnostika i popravka", sortOrder: 20 },
  { verticalCode: "ELECTRICAL_HOME", code: "LIGHTING_INSTALL", label: "Rasveta", hint: "Montaža i zamena", sortOrder: 30 },
  { verticalCode: "ELECTRICAL_HOME", code: "PANEL_WORK", label: "Tabla / osigurači", hint: "Zamena i provera", sortOrder: 40 },
  { verticalCode: "ELECTRICAL_HOME", code: "ELECTRIC_HEATER", label: "Bojler na struju", hint: "Priključak i servis", sortOrder: 50 },
  { verticalCode: "ELECTRICAL_HOME", code: "DIMMER_SWITCH", label: "Tipala i dimeri", hint: "Ugradnja i zamena", sortOrder: 60 },

  { verticalCode: "HVAC", code: "AC_INSTALL", label: "Montaža klime", hint: "Nova jedinica", sortOrder: 10 },
  { verticalCode: "HVAC", code: "AC_SERVICE", label: "Servis klime", hint: "Čišćenje i punjenje", sortOrder: 20 },
  { verticalCode: "HVAC", code: "HEATER_REPAIR", label: "Popravka grejanja", hint: "Kotao / grejna tela", sortOrder: 30 },
  { verticalCode: "HVAC", code: "GAS_BOILER", label: "Gasni kotao", hint: "Servis i podešavanje", sortOrder: 40 },
  { verticalCode: "HVAC", code: "FILTER_CLEAN", label: "Čišćenje filtera", hint: "Klima i ventilacija", sortOrder: 50 },

  { verticalCode: "LOCKSMITH", code: "DOOR_UNLOCK", label: "Otvaranje vrata", hint: "Hitno otključavanje", sortOrder: 10 },
  { verticalCode: "LOCKSMITH", code: "LOCK_REPLACE", label: "Zamena brave", hint: "Ugradnja / zamena", sortOrder: 20 },
  { verticalCode: "LOCKSMITH", code: "KEY_COPY", label: "Kopiranje ključeva", hint: "Kućni i auto ključevi", sortOrder: 30 },
  { verticalCode: "LOCKSMITH", code: "CYLINDER_REPLACE", label: "Zamena cilindra", hint: "Sigurnosni cilindar", sortOrder: 40 },
  { verticalCode: "LOCKSMITH", code: "CAR_KEY", label: "Auto ključ", hint: "Programiranje i kopija", sortOrder: 50 },

  { verticalCode: "CLEANING", code: "HOME_CLEAN", label: "Čišćenje stana", hint: "Redovno ili generalno", sortOrder: 10 },
  { verticalCode: "CLEANING", code: "OFFICE_CLEAN", label: "Čišćenje kancelarije", hint: "Poslovni prostor", sortOrder: 20 },
  { verticalCode: "CLEANING", code: "DEEP_CLEAN", label: "Dubinsko čišćenje", hint: "Tepisi, nameštaj, posle radova", sortOrder: 30 },
  { verticalCode: "CLEANING", code: "WINDOW_CLEAN", label: "Čišćenje prozora", hint: "Unutra i spolja", sortOrder: 40 },
  { verticalCode: "CLEANING", code: "POST_RENO_CLEAN", label: "Posle renoviranja", hint: "Prašina i građevinski otpad", sortOrder: 50 },

  { verticalCode: "HANDYMAN", code: "FURNITURE_ASSEMBLY", label: "Montaža nameštaja", hint: "Sklapanje i ugradnja", sortOrder: 10 },
  { verticalCode: "HANDYMAN", code: "TV_MOUNT", label: "Montaža TV-a", hint: "Nosač na zid", sortOrder: 20 },
  { verticalCode: "HANDYMAN", code: "SHELF_HANG", label: "Kačenje i sitne popravke", hint: "Police, ramovi, šrafovi", sortOrder: 30 },
  { verticalCode: "HANDYMAN", code: "DRILL_ANCHOR", label: "Bušenje i ankerisanje", hint: "Beton, cigla, gips", sortOrder: 40 },
  { verticalCode: "HANDYMAN", code: "MINOR_MASONRY", label: "Sitni zidarski radovi", hint: "Krpljenje i fugovanje", sortOrder: 50 },

  { verticalCode: "APPLIANCE", code: "WASHER_REPAIR", label: "Veš mašina", hint: "Dijagnostika i popravka", sortOrder: 10 },
  { verticalCode: "APPLIANCE", code: "FRIDGE_REPAIR", label: "Frižider", hint: "Hlađenje i elektrika", sortOrder: 20 },
  { verticalCode: "APPLIANCE", code: "STOVE_REPAIR", label: "Šporet / rerna", hint: "Gas ili struja", sortOrder: 30 },
  { verticalCode: "APPLIANCE", code: "DISHWASHER_REPAIR", label: "Sudomašina", hint: "Curenje i elektronika", sortOrder: 40 },
  { verticalCode: "APPLIANCE", code: "INSTANT_HEATER", label: "Protočni bojler", hint: "Servis i zamena", sortOrder: 50 },

  { verticalCode: "PAINTING", code: "INTERIOR_PAINT", label: "Unutrašnje farbanje", hint: "Zidovi i plafoni", sortOrder: 10 },
  { verticalCode: "PAINTING", code: "EXTERIOR_PAINT", label: "Spoljašnje farbanje", hint: "Fasada i ograde", sortOrder: 20 },
  { verticalCode: "PAINTING", code: "WALL_PREP", label: "Priprema zidova", hint: "Gletovanje i krpljenje", sortOrder: 30 },
  { verticalCode: "PAINTING", code: "WOOD_VARNISH", label: "Lakiranje", hint: "Vrata, stolovi, podovi", sortOrder: 40 },
  { verticalCode: "PAINTING", code: "WALLPAPER", label: "Tapete", hint: "Lepljenje i skidanje", sortOrder: 50 },

  { verticalCode: "CARPENTRY", code: "DOOR_INSTALL", label: "Vrata", hint: "Montaža i podešavanje", sortOrder: 10 },
  { verticalCode: "CARPENTRY", code: "CABINET_WORK", label: "Ormari i police", hint: "Izrada / popravka", sortOrder: 20 },
  { verticalCode: "CARPENTRY", code: "FLOOR_WORK", label: "Podovi", hint: "Laminat, parket, lajsne", sortOrder: 30 },
  { verticalCode: "CARPENTRY", code: "KITCHEN_UNITS", label: "Kuhinjski elementi", hint: "Montaža i podešavanje", sortOrder: 40 },
  { verticalCode: "CARPENTRY", code: "STAIRS_WORK", label: "Stepenice", hint: "Popravka i obloga", sortOrder: 50 },

  { verticalCode: "GLASS", code: "GLASS_REPLACE", label: "Zamena stakla", hint: "Prozori i vrata", sortOrder: 10 },
  { verticalCode: "GLASS", code: "PVC_WINDOWS", label: "PVC prozori", hint: "Montaža i podešavanje", sortOrder: 20 },
  { verticalCode: "GLASS", code: "SHUTTERS", label: "Roletne i komarnici", hint: "Ugradnja i servis", sortOrder: 30 },

  { verticalCode: "TILE", code: "TILE_INSTALL", label: "Postavljanje pločica", hint: "Pod i zid", sortOrder: 10 },
  { verticalCode: "TILE", code: "TILE_GROUT", label: "Fugovanje", hint: "Obnova fuga", sortOrder: 20 },
  { verticalCode: "TILE", code: "WATERPROOFING", label: "Hidroizolacija", hint: "Kupatilo i terasa", sortOrder: 30 },

  { verticalCode: "ROOFING", code: "ROOF_REPAIR", label: "Popravka krova", hint: "Curenje i oštećenja", sortOrder: 10 },
  { verticalCode: "ROOFING", code: "GUTTER_WORK", label: "Oluci", hint: "Čišćenje i zamena", sortOrder: 20 },
  { verticalCode: "ROOFING", code: "ROOF_INSULATION", label: "Izolacija krova", hint: "Termo i hidro", sortOrder: 30 },

  { verticalCode: "DRYWALL", code: "PARTITION_WALL", label: "Pregradni zid", hint: "Knauf konstrukcija", sortOrder: 10 },
  { verticalCode: "DRYWALL", code: "CEILING_BOARD", label: "Spušteni plafon", hint: "Montaža i obrada", sortOrder: 20 },
  { verticalCode: "DRYWALL", code: "DRYWALL_FINISH", label: "Bandisanje i glet", hint: "Priprema za farbanje", sortOrder: 30 },

  { verticalCode: "MOVING", code: "LOCAL_MOVE", label: "Lokalna selidba", hint: "U istom gradu", sortOrder: 10 },
  { verticalCode: "MOVING", code: "FURNITURE_MOVE", label: "Prenos nameštaja", hint: "Teški komadi", sortOrder: 20 },
  { verticalCode: "MOVING", code: "PACK_HELP", label: "Pakovanje", hint: "Pomoć pri pakovanju", sortOrder: 30 },
  { verticalCode: "MOVING", code: "LONG_DISTANCE", label: "Međugradska selidba", hint: "Transport van grada", sortOrder: 40 },
  { verticalCode: "MOVING", code: "LOADING_HELP", label: "Utovar / istovar", hint: "Pomoć na lokaciji", sortOrder: 50 },

  { verticalCode: "PEST_CONTROL", code: "INSECT_TREAT", label: "Dezinsekcija", hint: "Bube i insekti", sortOrder: 10 },
  { verticalCode: "PEST_CONTROL", code: "RODENT_CONTROL", label: "Deratizacija", hint: "Glodari", sortOrder: 20 },
  { verticalCode: "PEST_CONTROL", code: "PEST_PREVENT", label: "Preventiva", hint: "Zaštita objekta", sortOrder: 30 },
  { verticalCode: "PEST_CONTROL", code: "DISINFECTION", label: "Dezinfekcija", hint: "Prostorije i površine", sortOrder: 40 },
  { verticalCode: "PEST_CONTROL", code: "WASP_NEST", label: "Ose i stršljeni", hint: "Uklanjanje gnezda", sortOrder: 50 },

  { verticalCode: "LANDSCAPING", code: "LAWN_MOW", label: "Košenje trave", hint: "Održavanje travnjaka", sortOrder: 10 },
  { verticalCode: "LANDSCAPING", code: "HEDGE_TRIM", label: "Orezivanje", hint: "Živice i žbunje", sortOrder: 20 },
  { verticalCode: "LANDSCAPING", code: "YARD_CLEANUP", label: "Čišćenje dvorišta", hint: "Lišće, granje, otpad", sortOrder: 30 },
  { verticalCode: "LANDSCAPING", code: "PLANTING", label: "Sadnja", hint: "Biljke i drveće", sortOrder: 40 },
  { verticalCode: "LANDSCAPING", code: "SNOW_CLEAR", label: "Čišćenje snega", hint: "Prilazi i staze", sortOrder: 50 },

  { verticalCode: "FENCE", code: "FENCE_INSTALL", label: "Montaža ograde", hint: "Nova ograda", sortOrder: 10 },
  { verticalCode: "FENCE", code: "GATE_INSTALL", label: "Kapije", hint: "Klizne i krilne", sortOrder: 20 },
  { verticalCode: "FENCE", code: "FENCE_REPAIR", label: "Popravka ograde", hint: "Štete i automatika", sortOrder: 30 },

  { verticalCode: "IT_HOME", code: "WIFI_SETUP", label: "Wi‑Fi i ruter", hint: "Podešavanje mreže", sortOrder: 10 },
  { verticalCode: "IT_HOME", code: "SMART_DEVICE", label: "Pametni uređaji", hint: "Kamera, bravica, termostat", sortOrder: 20 },
  { verticalCode: "IT_HOME", code: "TV_SETUP", label: "TV i audio", hint: "Povezivanje i podešavanje", sortOrder: 30 },
  { verticalCode: "IT_HOME", code: "PC_HELP", label: "PC / laptop", hint: "Instalacija i kvarovi", sortOrder: 40 },
  { verticalCode: "IT_HOME", code: "PRINTER_SETUP", label: "Štampač i periferije", hint: "Podešavanje uređaja", sortOrder: 50 },
];

class InMemoryCatalogRepository {
  private verticals = new Map<string, CatalogVertical>();
  private jobTypes = new Map<string, CatalogJobType>();

  constructor() {
    this.resetFromSeed();
  }

  resetFromSeed(): void {
    this.verticals.clear();
    this.jobTypes.clear();
    const verticalIds = new Map<string, string>();
    for (const item of SEED_VERTICALS) {
      const id = randomUUID();
      verticalIds.set(item.code, id);
      this.verticals.set(id, {
        id,
        code: item.code,
        label: item.label,
        hint: item.hint,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      });
    }
    for (const item of SEED_JOB_TYPES) {
      const verticalId = verticalIds.get(item.verticalCode);
      if (!verticalId) continue;
      const id = randomUUID();
      this.jobTypes.set(id, {
        id,
        verticalId,
        verticalCode: item.verticalCode,
        code: item.code,
        label: item.label,
        hint: item.hint,
        legacyValue: item.legacyValue,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      });
    }
  }

  listVerticals(includeInactive = false): CatalogVertical[] {
    return [...this.verticals.values()]
      .filter((item) => includeInactive || item.status === "ACTIVE")
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "sr"));
  }

  listJobTypes(verticalIdOrCode?: string, includeInactive = false): CatalogJobType[] {
    return [...this.jobTypes.values()]
      .filter((item) => {
        if (!includeInactive && item.status !== "ACTIVE") return false;
        if (!verticalIdOrCode) return true;
        return item.verticalId === verticalIdOrCode || item.verticalCode === verticalIdOrCode;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "sr"));
  }

  findJobTypeByCode(code: string): CatalogJobType | null {
    return [...this.jobTypes.values()].find((item) => item.code === code) ?? null;
  }

  findJobTypeByLegacyOrCode(value: string): CatalogJobType | null {
    const normalized = value.trim();
    return [...this.jobTypes.values()].find((item) =>
      item.code === normalized
      || item.code === normalized.toUpperCase()
      || item.legacyValue === normalized
    ) ?? null;
  }

  findVerticalByCode(code: string): CatalogVertical | null {
    return [...this.verticals.values()].find((item) => item.code === code) ?? null;
  }

  upsertVertical(input: CatalogVerticalInput): CatalogVertical {
    const existing = this.findVerticalByCode(input.code);
    if (existing) {
      const updated: CatalogVertical = {
        ...existing,
        label: input.label,
        hint: input.hint,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        status: input.status ?? existing.status,
      };
      this.verticals.set(existing.id, updated);
      return updated;
    }
    const created: CatalogVertical = {
      id: randomUUID(),
      code: input.code,
      label: input.label,
      hint: input.hint,
      sortOrder: input.sortOrder ?? 0,
      status: input.status ?? "ACTIVE",
    };
    this.verticals.set(created.id, created);
    return created;
  }

  upsertJobType(input: CatalogJobTypeInput): CatalogJobType {
    const vertical = this.findVerticalByCode(input.verticalCode);
    if (!vertical) {
      throw new Error(`Unknown vertical code: ${input.verticalCode}`);
    }
    const existing = this.findJobTypeByCode(input.code);
    if (existing) {
      const updated: CatalogJobType = {
        ...existing,
        verticalId: vertical.id,
        verticalCode: vertical.code,
        label: input.label,
        hint: input.hint,
        legacyValue: input.legacyValue ?? existing.legacyValue,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        status: input.status ?? existing.status,
      };
      this.jobTypes.set(existing.id, updated);
      return updated;
    }
    const created: CatalogJobType = {
      id: randomUUID(),
      verticalId: vertical.id,
      verticalCode: vertical.code,
      code: input.code,
      label: input.label,
      hint: input.hint,
      legacyValue: input.legacyValue,
      sortOrder: input.sortOrder ?? 0,
      status: input.status ?? "ACTIVE",
    };
    this.jobTypes.set(created.id, created);
    return created;
  }
}

const memoryCatalog = new InMemoryCatalogRepository();

export function getSeedVerticals(): CatalogVerticalInput[] {
  return SEED_VERTICALS;
}

export function getSeedJobTypes(): CatalogJobTypeInput[] {
  return SEED_JOB_TYPES;
}

export function listCatalogVerticals(includeInactive = false): CatalogVertical[] {
  return memoryCatalog.listVerticals(includeInactive);
}

export function listCatalogJobTypes(verticalIdOrCode?: string, includeInactive = false): CatalogJobType[] {
  return memoryCatalog.listJobTypes(verticalIdOrCode, includeInactive);
}

export function findCatalogJobType(codeOrLegacy: string): CatalogJobType | null {
  return memoryCatalog.findJobTypeByLegacyOrCode(codeOrLegacy);
}

export function findCatalogVertical(code: string): CatalogVertical | null {
  return memoryCatalog.findVerticalByCode(code);
}

export function upsertCatalogVertical(input: CatalogVerticalInput): CatalogVertical {
  return memoryCatalog.upsertVertical(input);
}

export function upsertCatalogJobType(input: CatalogJobTypeInput): CatalogJobType {
  return memoryCatalog.upsertJobType(input);
}

export function resolveJobTypeCodes(codes: string[]): string[] {
  const resolved: string[] = [];
  for (const code of codes) {
    const job = memoryCatalog.findJobTypeByLegacyOrCode(code);
    if (job && job.status === "ACTIVE") {
      resolved.push(job.code);
    }
  }
  return Array.from(new Set(resolved));
}

export function verticalCodesForJobCodes(jobCodes: string[]): string[] {
  const verticals = new Set<string>();
  for (const code of jobCodes) {
    const job = memoryCatalog.findJobTypeByCode(code);
    if (job) verticals.add(job.verticalCode);
  }
  return [...verticals];
}

export async function syncCatalogToPrisma(
  prisma: {
    serviceVertical: {
      upsert: (args: unknown) => Promise<{ id: string; code: string }>;
    };
    serviceJobType: {
      upsert: (args: unknown) => Promise<unknown>;
    };
  }
): Promise<void> {
  const verticalIdByCode = new Map<string, string>();
  for (const item of SEED_VERTICALS) {
    const row = await prisma.serviceVertical.upsert({
      where: { code: item.code },
      create: {
        code: item.code,
        label: item.label,
        hint: item.hint,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
      update: {
        label: item.label,
        hint: item.hint,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
    }) as { id: string; code: string };
    verticalIdByCode.set(row.code, row.id);
  }

  for (const item of SEED_JOB_TYPES) {
    const verticalId = verticalIdByCode.get(item.verticalCode);
    if (!verticalId) continue;
    await prisma.serviceJobType.upsert({
      where: { code: item.code },
      create: {
        verticalId,
        code: item.code,
        label: item.label,
        hint: item.hint,
        legacyValue: item.legacyValue,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
      update: {
        verticalId,
        label: item.label,
        hint: item.hint,
        legacyValue: item.legacyValue,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
    });
  }

  memoryCatalog.resetFromSeed();
}
