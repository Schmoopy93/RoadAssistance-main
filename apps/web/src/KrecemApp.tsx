import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { io, type Socket } from "socket.io-client";
import MapView from "./MapView";
import CatalogProposalForm from "./CatalogProposalForm";
import ProviderDocuments from "./ProviderDocuments";
import ManualLocationPicker from "./ManualLocationPicker";
import LogoutIcon from "./LogoutIcon";
import OfferPreviewModal from "./OfferPreviewModal";
import SubscriptionPlans from "./SubscriptionPlans";
import { ListFilterBar, ListPager, LIST_PAGE_SIZE, paginateItems } from "./listPager";
import { applyTheme, loadTheme, toggleTheme, type AppTheme } from "./theme";
import { useToast } from "./toast";

const API_URL =
  import.meta.env.VITE_API_URL
  || (import.meta.env.PROD ? "" : "http://localhost:4000");
const ACTIVE_REQUEST_KEY = "pnp.activeRequest";
const COOKIE_CONSENT_KEY = "pnp.cookieConsent";
const APP_LOCALE = "sr-Latn-RS";

type CookieConsent = "all" | "essential";

function loadCookieConsent(): CookieConsent | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (raw === "all" || raw === "essential") return raw;
    return null;
  } catch {
    return null;
  }
}

function saveCookieConsent(value: CookieConsent) {
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, value);
  } catch {
    // Ignore storage failures; banner may reappear next visit.
  }
}

async function reverseGeocodeLabel(latitude: number, longitude: number): Promise<string> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("zoom", "17");
    url.searchParams.set("addressdetails", "1");
    const response = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("reverse geocode failed");
    const data = await response.json() as {
      display_name?: string;
      name?: string;
      address?: {
        road?: string;
        pedestrian?: string;
        suburb?: string;
        neighbourhood?: string;
        city_district?: string;
        city?: string;
        town?: string;
        village?: string;
        municipality?: string;
        house_number?: string;
      };
    };
    const address = data.address ?? {};
    const street = address.road || address.pedestrian || data.name;
    const streetLine = street
      ? `${street}${address.house_number ? ` ${address.house_number}` : ""}`
      : "";
    const area = address.suburb || address.neighbourhood || address.city_district || "";
    const city = address.city || address.town || address.village || address.municipality || "";
    const parts = [streetLine, area, city].filter(Boolean);
    if (parts.length > 0) return [...new Set(parts)].slice(0, 3).join(", ");
    if (data.display_name) return data.display_name.split(",").slice(0, 3).join(",").trim();
  } catch {
    // Fall through to coordinates.
  }
  return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
}

const SITE_URL = "https://krecem.rs";
const SITE_NAME = "Krećem";
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.jpg`;
const DEFAULT_OG_IMAGE_ALT = "Krećem — majstori i lokalne usluge u Srbiji";
const DEFAULT_LOGO_IMAGE = `${SITE_URL}/logo.png`;
const OG_IMAGE_WIDTH = "1200";
const OG_IMAGE_HEIGHT = "630";
const PRIVATE_SEO_ROUTES = new Set(["dashboard", "requests", "calendar", "services", "wallet", "profile", "plans"]);

const ROUTE_SEO: Record<string, {
  title: string;
  description: string;
  keywords?: string;
  ogType?: string;
}> = {
  home: {
    title: "Krećem — Majstori i lokalne usluge u Srbiji",
    description: "Nađite majstora u okolini: putna pomoć, vodoinstalater, električar, klima, čišćenje, selidbe i druge usluge. Cena unapred, praćenje uživo, ocene klijenata.",
    keywords: "majstor Beograd, lokalne usluge Srbija, putna pomoć, vodoinstalater, električar, klima servis, bravar, čišćenje, selidbe, auto servis, Krećem",
  },
  about: {
    title: "O nama — Krećem marketplace lokalnih usluga",
    description: "Krećem povezuje klijente sa majstorima za intervencije, kućne radove i usluge oko kuće. Cena unapred, praćenje dolaska i pošten obračun.",
    keywords: "o nama Krećem, marketplace majstora, lokalne usluge Srbija, kako radi Krećem",
  },
  cookies: {
    title: "Kolačići i privatnost — Krećem",
    description: "Politika kolačića na Krećem: koje podatke čuvamo, zašto i koliko dugo, uključujući sesiju majstora i saglasnost.",
  },
  login: {
    title: "Prijava za majstore — Krećem | Primajte zahteve u svojoj zoni",
    description: "Registrujte se ili prijavite kao majstor / pružalac usluga i primajte zahteve u svojoj zoni — od putne pomoći do kućnih radova.",
    keywords: "prijava majstora, registracija majstora, posao za majstore Srbija, Krećem nalog",
  },
  dashboard: {
    title: "Pregled poslova — Krećem",
    description: "Novi oglasi klijenata: fotografije, opis, prihvatanje ili korekcija cene.",
  },
  requests: {
    title: "Moji zahtevi — Krećem",
    description: "Poslovi koje ste prihvatili — status, poziv klijentu i završetak.",
  },
  calendar: {
    title: "Kalendar — Krećem",
    description: "Zakazani termini i pregledi majstora na Krećem.",
  },
  services: {
    title: "Usluge i cene — Krećem",
    description: "Cenovnik i usluge majstora na platformi Krećem.",
  },
  wallet: {
    title: "Novčanik — Krećem",
    description: "Krediti majstora: stanje, rezervacije, dopuna i istorija transakcija.",
  },
  profile: {
    title: "Profil — Krećem",
    description: "Profil majstora, veštine, područje rada i pretplata na Krećem.",
  },
  plans: {
    title: "Planovi — Krećem",
    description: "Planovi pretplate majstora na Krećem i izbor načina plaćanja.",
  },
};

function upsertMeta(selector: string, attr: "name" | "property", key: string, content: string) {
  let el = document.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function buildRouteJsonLd(route: string, title: string, description: string, url: string) {
  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      alternateName: ["Krecem", "Krećem majstori"],
      logo: {
        "@type": "ImageObject",
        url: DEFAULT_LOGO_IMAGE,
        width: 1024,
        height: 1024,
      },
      image: DEFAULT_OG_IMAGE,
      description: "Platforma koja povezuje klijente sa majstorima i lokalnim uslugama u Srbiji.",
      areaServed: {
        "@type": "Country",
        name: "Serbia",
        sameAs: "https://www.wikidata.org/wiki/Q403",
      },
      knowsAbout: [
        "Putna pomoć",
        "Auto servis",
        "Vodoinstalater",
        "Električar",
        "Klima i grejanje",
        "Bravar",
        "Čišćenje",
        "Majstorski radovi",
        "Selidbe",
        "Bašta i dvorište",
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      alternateName: "Krecem",
      description: "Majstori i lokalne usluge u Srbiji — cena unapred, praćenje uživo.",
      inLanguage: APP_LOCALE,
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ];

  if (route === "home") {
    graph.push(
      {
        "@type": "WebApplication",
        "@id": `${SITE_URL}/#app`,
        name: SITE_NAME,
        url: SITE_URL,
        applicationCategory: "LifestyleApplication",
        applicationSubCategory: "HomeServices",
        operatingSystem: "Web, Android, iOS",
        browserRequirements: "Requires JavaScript",
        inLanguage: APP_LOCALE,
        isAccessibleForFree: true,
        countriesSupported: "RS",
        description,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "RSD",
          availability: "https://schema.org/InStock",
        },
        publisher: { "@id": `${SITE_URL}/#organization` },
        image: [DEFAULT_OG_IMAGE, DEFAULT_LOGO_IMAGE],
        screenshot: DEFAULT_OG_IMAGE,
        about: [
          "Putna pomoć",
          "Auto servis",
          "Vodoinstalater",
          "Električar",
          "Klima i grejanje",
          "Bravar",
          "Čišćenje",
          "Majstorski radovi",
          "Selidbe",
          "Bašta i dvorište",
        ],
      },
      {
        "@type": "WebPage",
        "@id": `${SITE_URL}/#webpage`,
        url: SITE_URL,
        name: title,
        description,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@id": `${SITE_URL}/#organization` },
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: DEFAULT_OG_IMAGE,
          width: Number(OG_IMAGE_WIDTH),
          height: Number(OG_IMAGE_HEIGHT),
        },
        inLanguage: APP_LOCALE,
      }
    );
  } else if (!PRIVATE_SEO_ROUTES.has(route)) {
    graph.push({
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: title,
      description,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      inLanguage: APP_LOCALE,
      about: { "@id": `${SITE_URL}/#organization` },
    });
    if (route === "about" || route === "cookies" || route === "login") {
      const crumbName =
        route === "about" ? "O nama"
          : route === "cookies" ? "Kolačići"
            : "Prijava za majstore";
      graph.push({
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Početna",
            item: SITE_URL,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: crumbName,
            item: url,
          },
        ],
      });
    }
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

type CatalogJob = {
  value: string;
  label: string;
  hint: string;
  code: string;
  verticalCode: string;
};

type CatalogVertical = {
  code: string;
  label: string;
  hint?: string | null;
};

const FALLBACK_VERTICALS: CatalogVertical[] = [
  { code: "ROAD_BATTERY", label: "Pomoć na putu — akumulator i startovanje", hint: "Startovanje i akumulator 24/7" },
  { code: "ROAD_TIRES", label: "Pomoć na putu — gume i mobilni vulkanizer", hint: "Vulkanizer i zamena točka 24/7" },
  { code: "ROAD_FLUIDS", label: "Pomoć na putu — gorivo i tečnosti", hint: "Gorivo, ulje, antifriz, AdBlue" },
  { code: "AUTO_LOCKSMITH", label: "Auto-bravar (otključavanje vozila)", hint: "Otključavanje vozila bez oštećenja" },
  { code: "FIELD_AUTO_TECH", label: "Terenska auto-mehanika i auto-elektrika", hint: "OBD2, elektrika i hitne popravke" },
  { code: "TOW_RECOVERY", label: "Šlep služba i izvlačenje vozila", hint: "Šlep služba i izvlačenje vozila" },
  { code: "PLUMBING_EMERGENCY", label: "Vodoinstalater (hitne intervencije)", hint: "Curenje, odgušenje, bojler" },
  { code: "ELECTRICAL_EMERGENCY", label: "Električar (hitne intervencije)", hint: "Nestanak struje i tabela" },
  { code: "LOCKSMITH_HOME", label: "Bravar (stanovi, kuće i lokali)", hint: "Otključavanje i zamena brava" },
  { code: "HEATING_GAS_EMERGENCY", label: "Grejanje, gas i kotlovi (hitne intervencije)", hint: "Kotlovi, radijatori, pumpe" },
  { code: "AC_EMERGENCY", label: "Klima uređaji (hitne intervencije)", hint: "Hitne intervencije na klimi" },
  { code: "AUTO_LOGISTICS", label: "Brza auto-logistika i kurirska mikro-pomoć", hint: "Safe driver i hitne dostave" },
  { code: "B2B_EMERGENCY", label: "Hitno održavanje lokala i zgrada (B2B)", hint: "B2B intervencije 24/7" },
  { code: "APPLIANCE_SERVICE", label: "Servis bele tehnike i kućnih aparata", hint: "Veš mašine, frižideri, šporeti" },
  { code: "PLUMBING_SCHEDULED", label: "Redovni vodoinstalaterski i sanitarni radovi", hint: "Slavine, WC, bojler po dogovoru" },
  { code: "ELECTRICAL_SCHEDULED", label: "Redovni električarski radovi", hint: "Rasveta, utičnice, priključci" },
  { code: "AC_SERVICE_INSTALL", label: "Godišnji servis i montaža klima uređaja", hint: "Pranje, freon, montaža" },
  { code: "HANDYMAN", label: "Kućni majstor (Handyman — sitne popravke)", hint: "Sitne popravke i montaže" },
  { code: "WINDOWS_DOORS", label: "Stolarija, PVC i ALU prozori i vrata", hint: "Prozori, vrata, okovi" },
  { code: "BLINDS_SCREENS", label: "Roletne, venecijaneri i komarnici", hint: "Roletne, venecijaneri, komarnici" },
  { code: "PAINT_DRYWALL", label: "Moleraj, gips i sanacija zidova", hint: "Krečenje, gips, buđ" },
  { code: "FLOORS_TILES", label: "Keramika, parket i podovi", hint: "Pločice, fuge, laminat" },
  { code: "WELDING_FIELD", label: "Bravarsko-varilački radovi na terenu", hint: "Kapije, ograde, gelenderi" },
  { code: "AUTO_CARE_FIELD", label: "Terenska auto-nega, stakla i pregledi", hint: "Pregled, klima, točkovi na adresi" },
  { code: "IT_NETWORK", label: "IT podrška, računari i mreže na adresi", hint: "Wi-Fi, PC, štampači" },
  { code: "SECURITY_SMART", label: "Video nadzor, interfoni i Smart Home", hint: "Kamere, interfon, pametni uređaji" },
  { code: "MOVING_HELP", label: "Kombi prevoz, selidbe i fizička pomoć", hint: "Prevoz, selidbe, fizička pomoć" },
  { code: "CLEANING_DEEP", label: "Čišćenje i dubinsko pranje", hint: "Nameštaj, stan, posle majstora" },
  { code: "YARD_GARDEN", label: "Dvorište, košenje i baštovanstvo", hint: "Košenje, orezivanje, sneg" },
  { code: "PEST_CONTROL", label: "Dezinsekcija i deratizacija (DDD)", hint: "Ose, bube, glodari" },
  { code: "PET_SERVICES", label: "Usluge za kućne ljubimce", hint: "Prevoz, šetanje, obilazak" },
  { code: "MOBILITY_BIKES_EV", label: "Bicikli, e-bicikli i e-trotineti", hint: "Gume, kočnice, baterije na adresi" },
  { code: "HOME_GARAGE_GATES", label: "Garažna vrata, kapije i rampe", hint: "Motori, daljinci, opruge" },
  { code: "HOME_SOLAR_BACKUP", label: "Agregati, solari i EV punjači", hint: "Wallbox, agregat, UPS, inverter" },
  { code: "HOME_ROOF_GUTTERS", label: "Krovovi, oluci i dimnjaci", hint: "Prokišnjavanje, oluci, crep" },
  { code: "AUTO_TRAILER_BOAT", label: "Prikolice, kamp vozila i čamci", hint: "Kuka, gume, vanbrodski motori" },
  { code: "AUTO_DETAILING_GLASS", label: "Auto-stakla, poliranje i oprema", hint: "Šoferke, farovi, parking senzori" },
  { code: "HOME_UPHOLSTERY", label: "Tapetarija, koža i restauracija", hint: "Koža, federi, sundjer na licu mesta" },
  { code: "HOME_SMALL_APPL", label: "Kafe aparati i mali kućni aparati", hint: "Espresso, usisivači, mikrotalasne" },
  { code: "HOME_GYM_EQUIPMENT", label: "Servis kućnih sprava i traka", hint: "Trake, sobni bicikli, montaža" },
  { code: "HOME_GLASS_MIRRORS", label: "Staklarija i ogledala na terenu", hint: "Staklo, ogledala, tuš kabine" },
  { code: "GARDEN_IRRIGATION", label: "Navodnjavanje, pumpe i bazeni", hint: "Hidrofor, prskalice, filter bazena" },
  { code: "TECH_ANTENNA_SAT", label: "Antene, sateliti i TV signal", hint: "Antene, DVB-T2, pojačivači" },
  { code: "TECH_NETWORK_AUDIO", label: "Mreže, audio/video i pametni dom", hint: "Wi-Fi, soundbar, bekap podataka" },
  { code: "EVENT_AV_STAGE", label: "Ozvučenje, rasveta i događaji", hint: "Ozvučenje, projektori, šatori" },
  { code: "EVENT_FIELD_SUPPORT", label: "Terenska podrška i hitne nabavke", hint: "Dostava opreme, runner na terenu" },
  { code: "TEXTILE_SHOE_REPAIR", label: "Brze popravke garderobe i obuće", hint: "Rajsferšlus, đon, skraćivanje" },
];

const FALLBACK_CATEGORIES: CatalogJob[] = [
  { value: "battery", label: "Paljenje na kablove / buster", hint: "Putnička i kombi vozila", code: "BATTERY_JUMP_CABLES", verticalCode: "ROAD_BATTERY" },
  { value: "flat tire", label: "Zamena rezervnim točkom", hint: "Probušena guma", code: "TIRE_SPARE_SWAP", verticalCode: "ROAD_TIRES" },
  { value: "fuel", label: "Dostava benzina / dizela", hint: "Hitna dostava na lokaciju", code: "FUEL_DELIVER_SITE", verticalCode: "ROAD_FLUIDS" },
  { value: "lockout", label: "Otključavanje vozila / gepeka", hint: "Bez oštećenja", code: "CAR_UNLOCK_SAFE", verticalCode: "AUTO_LOCKSMITH" },
  { value: "towing", label: "Gradski i međugradski šlep", hint: "Putnička, kombi, motocikli", code: "TOW_CITY_INTERCITY", verticalCode: "TOW_RECOVERY" },
  { value: "mechanic", label: "PK kaiš, creva, auspuh", hint: "Sanacija na terenu", code: "FIELD_BELT_HOSE", verticalCode: "FIELD_AUTO_TECH" },
  { value: "electrical", label: "OBD2 dijagnostika / Limp Mode", hint: "Dijagnostika i brisanje grešaka", code: "OBD2_DIAG_LIMP", verticalCode: "FIELD_AUTO_TECH" },
];

type HomeMegaDomainId = "urgent" | "auto" | "home" | "yard" | "clean" | "move";

/** Mega-meni: glavne kategorije → delatnosti (podkategorije). */
const HOME_MEGA_DOMAINS: Array<{
  id: HomeMegaDomainId;
  label: string;
  hint: string;
  tone?: "urgent";
  codes: readonly string[];
}> = [
  {
    id: "urgent",
    label: "HITNO (00–24h)",
    hint: "Hitne intervencije",
    tone: "urgent",
    codes: [
      "ROAD_BATTERY", "ROAD_TIRES", "ROAD_FLUIDS", "AUTO_LOCKSMITH", "FIELD_AUTO_TECH",
      "TOW_RECOVERY", "PLUMBING_EMERGENCY", "ELECTRICAL_EMERGENCY", "LOCKSMITH_HOME",
      "HEATING_GAS_EMERGENCY", "AC_EMERGENCY", "HOME_GARAGE_GATES", "HOME_SOLAR_BACKUP",
      "HOME_ROOF_GUTTERS", "B2B_EMERGENCY",
    ],
  },
  {
    id: "auto",
    label: "AUTO",
    hint: "Vozilo i put",
    codes: [
      "ROAD_BATTERY", "ROAD_TIRES", "ROAD_FLUIDS", "AUTO_LOCKSMITH", "FIELD_AUTO_TECH",
      "TOW_RECOVERY", "AUTO_LOGISTICS", "AUTO_CARE_FIELD", "AUTO_DETAILING_GLASS",
      "AUTO_TRAILER_BOAT", "MOBILITY_BIKES_EV",
    ],
  },
  {
    id: "home",
    label: "KUĆA",
    hint: "Stan, kuća, lokal",
    codes: [
      "PLUMBING_SCHEDULED", "ELECTRICAL_SCHEDULED", "AC_SERVICE_INSTALL", "APPLIANCE_SERVICE",
      "HANDYMAN", "WINDOWS_DOORS", "BLINDS_SCREENS", "PAINT_DRYWALL", "FLOORS_TILES",
      "HOME_UPHOLSTERY", "HOME_SMALL_APPL", "HOME_GYM_EQUIPMENT", "HOME_GLASS_MIRRORS",
      "IT_NETWORK", "SECURITY_SMART", "TECH_ANTENNA_SAT", "TECH_NETWORK_AUDIO",
    ],
  },
  {
    id: "yard",
    label: "DVORIŠTE I EKSTERIJER",
    hint: "Bašta, ograde, krov",
    codes: ["YARD_GARDEN", "GARDEN_IRRIGATION", "WELDING_FIELD", "HOME_ROOF_GUTTERS"],
  },
  {
    id: "clean",
    label: "ČIŠĆENJE I ODRŽAVANJE",
    hint: "Čišćenje, DDD, tekstil",
    codes: ["CLEANING_DEEP", "PEST_CONTROL", "PET_SERVICES", "TEXTILE_SHOE_REPAIR"],
  },
  {
    id: "move",
    label: "SELIDBE I TRANSPORT",
    hint: "Selidbe, događaji, nabavke",
    codes: ["MOVING_HELP", "EVENT_AV_STAGE", "EVENT_FIELD_SUPPORT", "AUTO_LOGISTICS"],
  },
];

function MegaDomainIcon({ id }: { id: HomeMegaDomainId }) {
  const props = {
    viewBox: "0 0 24 24",
    fill: "none",
    "aria-hidden": true as const,
  };
  switch (id) {
    case "urgent":
      return (
        <svg {...props}>
          <path d="M12 3 4.5 19h15L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M12 10v4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="17.2" r="1" fill="currentColor" />
        </svg>
      );
    case "auto":
      return (
        <svg {...props}>
          <path d="M4 16.5h16l-1.4-4.2a2 2 0 0 0-1.9-1.3H7.3a2 2 0 0 0-1.9 1.3L4 16.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="7.5" cy="17.8" r="1.6" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="16.5" cy="17.8" r="1.6" stroke="currentColor" strokeWidth="1.8" />
          <path d="M7 11V8.8A2.8 2.8 0 0 1 9.8 6h4.4A2.8 2.8 0 0 1 17 8.8V11" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "home":
      return (
        <svg {...props}>
          <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5.2v-5.2H10.2V21H5a1 1 0 0 1-1-1v-9.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case "yard":
      return (
        <svg {...props}>
          <path d="M12 21V10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 11c-3.2-1.2-5.2-3.4-6-6 2.8.4 5 2 6 4.2 1-2.2 3.2-3.8 6-4.2-.8 2.6-2.8 4.8-6 6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M7 21h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "clean":
      return (
        <svg {...props}>
          <path d="M8 21h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M9.5 21V10.5A2.5 2.5 0 0 1 12 8a2.5 2.5 0 0 1 2.5 2.5V21" stroke="currentColor" strokeWidth="1.8" />
          <path d="M7 8.5c1.2-2.4 2.8-3.8 5-4.5 2.2.7 3.8 2.1 5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "move":
      return (
        <svg {...props}>
          <rect x="3.5" y="8" width="11" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
          <path d="M14.5 11h3.2L20 13.4V17h-5.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="7.2" cy="17.8" r="1.5" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="16.8" cy="17.8" r="1.5" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    default:
      return null;
  }
}

function matchesCatalogQuery(query: string, ...parts: Array<string | null | undefined>) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  return parts.some((part) => (part ?? "").toLowerCase().includes(normalized));
}

function verticalMatchesSearch(vertical: CatalogVertical, jobs: CatalogJob[], query: string) {
  if (matchesCatalogQuery(query, vertical.label, vertical.hint, vertical.code)) return true;
  return jobs.some(
    (job) =>
      job.verticalCode === vertical.code &&
      matchesCatalogQuery(query, job.label, job.hint, job.code, job.value)
  );
}

function verticalTileHint(vertical: CatalogVertical, jobs: CatalogJob[], query: string) {
  const normalized = query.trim();
  if (normalized) {
    const matchedJobs = jobs.filter(
      (job) =>
        job.verticalCode === vertical.code &&
        matchesCatalogQuery(normalized, job.label, job.hint, job.code, job.value)
    );
    if (matchedJobs.length > 0) {
      return matchedJobs.slice(0, 2).map((job) => job.label).join(" · ");
    }
  }
  return vertical.hint ?? "";
}

function VerticalServiceIcon({ code }: { code: string }) {
  const props = {
    viewBox: "0 0 24 24",
    fill: "none",
    "aria-hidden": true as const,
  };
  switch (code) {
    case "ROADSIDE":
    case "ROAD_BATTERY":
    case "ROAD_TIRES":
    case "ROAD_FLUIDS":
    case "TOW_RECOVERY":
    case "AUTO_LOGISTICS":
    case "AUTO_CARE_FIELD":
      return (
        <svg {...props}>
          <path d="M4 16.5h16l-1.4-4.2a2 2 0 0 0-1.9-1.3H7.3a2 2 0 0 0-1.9 1.3L4 16.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="7.5" cy="17.8" r="1.6" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="16.5" cy="17.8" r="1.6" stroke="currentColor" strokeWidth="1.8" />
          <path d="M7 11V8.8A2.8 2.8 0 0 1 9.8 6h4.4A2.8 2.8 0 0 1 17 8.8V11" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "LOCKSMITH":
    case "AUTO_LOCKSMITH":
    case "LOCKSMITH_HOME":
    case "SECURITY_SMART":
      return (
        <svg {...props}>
          <rect x="7" y="11" width="10" height="9" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M9.5 11V8.5a2.5 2.5 0 0 1 5 0V11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="15.2" r="1.2" fill="currentColor" />
        </svg>
      );
    case "PLUMBING":
    case "PLUMBING_EMERGENCY":
    case "PLUMBING_SCHEDULED":
      return (
        <svg {...props}>
          <path d="M8 4.5h3.5v4.2H8V4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M9.8 8.7v3.2c0 2.4 1.6 3.6 3.7 3.6H16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16 13.5v5.2M14.2 18.7h3.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "ELECTRICAL_HOME":
    case "ELECTRICAL_EMERGENCY":
    case "ELECTRICAL_SCHEDULED":
      return (
        <svg {...props}>
          <path d="M11 3.5 6.5 13h4.2L9.8 20.5 17.5 10h-4.3L15.5 3.5H11Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case "HVAC":
    case "AC_EMERGENCY":
    case "AC_SERVICE_INSTALL":
    case "HEATING_GAS_EMERGENCY":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 3.5v3.2M12 17.3v3.2M3.5 12h3.2M17.3 12h3.2M6.2 6.2l2.3 2.3M15.5 15.5l2.3 2.3M17.8 6.2l-2.3 2.3M8.5 15.5l-2.3 2.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "CLEANING":
    case "CLEANING_DEEP":
      return (
        <svg {...props}>
          <path d="M8 20.5h8M9.2 20.5 10.5 9.5h3L14.8 20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9.8 9.5c0-2.2 1-4.5 2.2-5.8 1.2 1.3 2.2 3.6 2.2 5.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "HANDYMAN":
    case "WELDING_FIELD":
    case "B2B_EMERGENCY":
      return (
        <svg {...props}>
          <path d="M8.5 14.5 5 18l2.2.8L8 21l3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14 4.5 19.5 10l-7.8 7.8H6.2v-5.5L14 4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case "APPLIANCE":
    case "APPLIANCE_SERVICE":
      return (
        <svg {...props}>
          <rect x="5" y="3.5" width="14" height="17" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
          <path d="M5 8.5h14" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="14.5" r="2.4" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "PAINTING":
    case "PAINT_DRYWALL":
      return (
        <svg {...props}>
          <path d="M6 4.5h9.5a2 2 0 0 1 2 2V9H8.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M8.5 9v7.2a2.3 2.3 0 0 0 4.6 0V14H16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "CARPENTRY":
    case "WINDOWS_DOORS":
    case "BLINDS_SCREENS":
    case "FLOORS_TILES":
      return (
        <svg {...props}>
          <path d="M4.5 16.5 12 4.5l7.5 12H4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M9.2 16.5v3M14.8 16.5v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "MOVING":
    case "MOVING_HELP":
      return (
        <svg {...props}>
          <rect x="3.5" y="8" width="11" height="8.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
          <path d="M14.5 11.5h3.2l2.8 3v2H14.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="7.2" cy="17.8" r="1.5" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="16.5" cy="17.8" r="1.5" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "PEST_CONTROL":
    case "PET_SERVICES":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 5.5v2.2M12 16.3v2.2M5.5 12h2.2M16.3 12h2.2M7.2 7.2l1.6 1.6M15.2 15.2l1.6 1.6M16.8 7.2l-1.6 1.6M8.8 15.2l-1.6 1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "LANDSCAPING":
    case "YARD_GARDEN":
      return (
        <svg {...props}>
          <path d="M12 20.5V10.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 12.5c-3.2 0-5.5-2-5.5-4.5C9.2 8 11 9.4 12 11c1-1.6 2.8-3 5.5-3 0 2.5-2.3 4.5-5.5 4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M7 20.5h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "IT_HOME":
    case "IT_NETWORK":
      return (
        <svg {...props}>
          <rect x="3.5" y="5" width="17" height="11.5" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8.5 19.5h7M12 16.5v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "AUTO_SERVICE":
    case "FIELD_AUTO_TECH":
      return (
        <svg {...props}>
          <path d="M7 16.5h10M8.5 16.5l1-4.5h5l1 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="9.2" cy="17.8" r="1.4" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="14.8" cy="17.8" r="1.4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M10 7.5h4l1.2 4.5H8.8L10 7.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M4.5 11.5h3M16.5 11.5h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "GLASS":
      return (
        <svg {...props}>
          <rect x="4.5" y="4.5" width="15" height="15" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 4.5v15M4.5 12h15" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "TILE":
      return (
        <svg {...props}>
          <rect x="4" y="4" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.8" />
          <rect x="13" y="4" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.8" />
          <rect x="4" y="13" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.8" />
          <rect x="13" y="13" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "ROOFING":
      return (
        <svg {...props}>
          <path d="M3.5 12 12 4.5 20.5 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6.5 10.5V19.5h11V10.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case "DRYWALL":
      return (
        <svg {...props}>
          <rect x="4" y="5" width="16" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
          <path d="M4 10h16M4 15h16M9 5v14M15 5v14" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "FENCE":
      return (
        <svg {...props}>
          <path d="M4 19.5V8.5l2.5-3 2.5 3V19.5M11.5 19.5V8.5l2.5-3 2.5 3V19.5M19 19.5V10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 12.5h15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M14 4.5 19.5 10l-7.8 7.8H6.2v-5.5L14 4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
  }
}

type ProviderSort = "distance" | "price" | "rating";

function isValidSerbianPhone(raw: string): boolean {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  let normalized = digits;
  if (normalized.startsWith("0")) {
    normalized = `381${normalized.slice(1)}`;
  } else if (!normalized.startsWith("381") && !hasPlus && normalized.length === 9) {
    normalized = `381${normalized}`;
  }
  return /^381\d{8,9}$/.test(normalized);
}

function phoneFieldError(raw: string): string | null {
  if (!raw.trim()) return "Unesite broj telefona.";
  if (!isValidSerbianPhone(raw)) return "Format: 06x xxx xxxx ili +381…";
  return null;
}

/** Prikaz tipa 06x xxx xxxx / +381 6x xxx xxxx za navbar. */
function formatDisplayPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  let local = digits;
  if (local.startsWith("381")) local = `0${local.slice(3)}`;
  if (local.length === 9 || local.length === 10) {
    return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`.trim();
  }
  return raw.trim();
}

function passwordFieldError(raw: string): string | null {
  if (!raw) return "Unesite lozinku.";
  if (raw.length < 8) return "Lozinka mora imati najmanje 8 karaktera.";
  return null;
}

function nameFieldError(raw: string): string | null {
  if (raw.trim().length < 2) return "Unesite ime ili naziv (min. 2 karaktera).";
  return null;
}

type Mode = "driver" | "helper";
type DriverScreen = "home" | "quote" | "waiting" | "booked" | "tracking" | "complete";
type RequestFlowMode = "urgent" | "scheduled";
type HelperDashboardTab = "overview" | "requests" | "calendar" | "services" | "wallet" | "profile" | "plans";
type PaymentMethod = "CASH";
type TopupSimMethod = "CARD" | "IPS" | "BANK_TRANSFER";
type TopupSimStep = "pay" | "details" | "processing" | "success";

const TOPUP_PRESETS_RSD = [2000, 5000, 10000, 20000] as const;
type PaymentReservationStatus = "none" | "authorized" | "captured" | "failed";

type PersistedDriverRequest = {
  requestId: string;
  screen: "waiting" | "booked" | "tracking" | "complete";
  mode?: RequestFlowMode;
  scheduledAt?: string | null;
  bookingConfirmed?: boolean;
  serviceName?: string;
  servicePrice?: number;
  providerName?: string;
  providerId?: string;
  serviceId?: string;
  completionPin?: string | null;
  location?: { latitude: number; longitude: number };
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentReservationStatus;
};

function loadPersistedRequest(): PersistedDriverRequest | null {
  try {
    const raw = localStorage.getItem(ACTIVE_REQUEST_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedDriverRequest;
  } catch {
    return null;
  }
}

function savePersistedRequest(data: PersistedDriverRequest | null) {
  if (!data) {
    localStorage.removeItem(ACTIVE_REQUEST_KEY);
    return;
  }
  localStorage.setItem(ACTIVE_REQUEST_KEY, JSON.stringify(data));
}

interface HelperProfile {
  id: string;
  name: string;
  phone?: string;
  bio?: string;
  avatarUrl?: string | null;
  serviceArea?: string;
  type: string;
  tier?: string;
  verificationStatus: string;
  workStatus: string;
  acceptedCategories: string[];
  ratingAverage: number;
  ratingCount?: number;
  serviceRadiusKm: number;
  latitude?: number;
  longitude?: number;
  subscriptionPlan?: "FREE_CREDITS" | "PRO_MONTHLY" | "ZONE_PARTNER";
}

interface HelperRequest {
  id: string;
  category: string;
  status: string;
  quoteAmount: number;
  currency: string;
  latitude: number;
  longitude: number;
  scheduledAt?: string | null;
  proposedQuoteStatus?: "NONE" | "PENDING" | "ACCEPTED" | "DECLINED";
  proposedQuoteAmount?: number | null;
  createdAt: string;
}

interface AvailabilityWindowView {
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
}

interface CalendarAppointment {
  id: string;
  category: string;
  status: string;
  quoteAmount: number;
  currency: string;
  scheduledAt: string | null;
  createdAt: string;
}

const WEEKDAY_LABELS = ["Ned", "Pon", "Uto", "Sre", "Čet", "Pet", "Sub"] as const;
const WEEKDAY_FULL_LABELS = [
  "Nedelja",
  "Ponedeljak",
  "Utorak",
  "Sreda",
  "Četvrtak",
  "Petak",
  "Subota",
] as const;
const AVAILABILITY_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

function minutesToTimeInput(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function timeInputToMinutes(value: string) {
  const [hoursRaw, minutesRaw] = value.split(":");
  const hours = Number(hoursRaw);
  const minutes = Number(minutesRaw);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

function startOfWeek(date: Date) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = next.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  next.setDate(next.getDate() + diff);
  next.setHours(0, 0, 0, 0);
  return next;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

interface WalletView {
  availableCredits: number;
  reservedCredits: number;
}

interface WalletLedgerEntry {
  id: string;
  entryType: string;
  amountRsd: number;
  note?: string;
  createdAt: string;
}

function commissionEstimate(amountRsd: number) {
  if (!Number.isFinite(amountRsd) || amountRsd <= 0) return 0;
  return Math.max(200, Math.round(amountRsd * 0.15));
}

function paymentMethodLabel(_method: PaymentMethod) {
  return "Gotovina na licu mesta";
}

function paymentStatusLabel(_method: PaymentMethod, _status: PaymentReservationStatus) {
  return "Plaćanje majstoru po završetku";
}

function ledgerEntryLabel(entryType: string) {
  if (entryType === "TOPUP") return "Dopuna";
  if (entryType === "WELCOME_BONUS") return "Welcome bonus";
  if (entryType === "RESERVE") return "Rezervacija";
  if (entryType === "CAPTURE") return "Provizija";
  if (entryType === "REFUND") return "Povraćaj";
  if (entryType === "PENALTY") return "Penal";
  return entryType;
}

type ServicePricingModel = "FIXED" | "FROM" | "RANGE";

interface ProviderService {
  id: string;
  name: string;
  description?: string;
  priceRsd: number;
  priceToRsd?: number | null;
  pricingModel?: ServicePricingModel;
  includesNote?: string | null;
  excludesNote?: string | null;
  priceLabel?: string;
  active: boolean;
}

function formatServicePrice(service: Pick<ProviderService, "priceRsd" | "priceToRsd" | "pricingModel" | "priceLabel">) {
  if (service.priceLabel) return service.priceLabel;
  const model = service.pricingModel ?? "FIXED";
  const from = service.priceRsd.toLocaleString(APP_LOCALE);
  if (model === "FROM") return `od ${from} RSD`;
  if (model === "RANGE" && service.priceToRsd != null) {
    return `${from}–${service.priceToRsd.toLocaleString(APP_LOCALE)} RSD`;
  }
  return `${from} RSD`;
}

interface ProviderCatalogItem {
  provider: HelperProfile;
  services: ProviderService[];
}

interface SelectedProviderService {
  provider: HelperProfile;
  service: ProviderService;
}

interface QuoteView {
  amount: number;
  currency: string;
  etaMinutes: number;
  surchargeNote?: string | null;
  summary?: string;
}

interface ProviderView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  rating: number;
  etaMinutes: number;
}

interface TrackingView {
  latitude: number;
  longitude: number;
  heading?: number;
  etaMinutes: number;
  distanceKm?: number;
  status: string;
  updatedAt?: string;
  routeGeometry?: Array<[number, number]>;
}

interface OpenRequest {
  id: string;
  category: string;
  quoteAmount: number;
  currency?: string;
  etaMinutes?: number;
  latitude: number;
  longitude: number;
  scheduledAt?: string | null;
  intakePhotoCount?: number;
  intakePhotos?: string[];
  intakeAnswers?: Record<string, string> | null;
  proposedQuoteStatus?: "NONE" | "PENDING" | "ACCEPTED" | "DECLINED";
  proposedQuoteAmount?: number | null;
  createdAt?: string;
}

function intakeOfferBlurb(answers?: Record<string, string> | null): string {
  if (!answers) return "";
  return Object.values(answers)
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(" · ");
}

interface IntakeQuestion {
  id: string;
  label: string;
  required?: boolean;
}

interface RequestSnapshot {
  id: string;
  status: string;
  etaMinutes: number;
  completionPin?: string | null;
  scheduledAt?: string | null;
  mode?: RequestFlowMode | null;
  provider?: {
    id: string;
    name: string;
    avatarUrl?: string | null;
    ratingAverage: number;
    ratingCount?: number;
    latitude?: number;
    longitude?: number;
  } | null;
}

function isScheduledRequest(snapshot: {
  scheduledAt?: string | null;
  mode?: RequestFlowMode | null;
}): boolean {
  return snapshot.mode === "scheduled" || Boolean(snapshot.scheduledAt);
}

function compressAvatarToJpeg(file: File, maxSize = 512, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Čitanje slike nije uspelo."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Slika nije ispravna."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Obrada slike nije dostupna."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function ProfileAvatar({
  name,
  avatarUrl,
  className,
}: {
  name: string;
  avatarUrl?: string | null;
  className: string;
}) {
  if (avatarUrl) {
    return <img className={`${className} ${className}--photo`} src={avatarUrl} alt={name} />;
  }
  return (
    <span className={`${className} ${className}--placeholder`} aria-hidden="true" title={name}>
      <svg viewBox="0 0 24 24" className="avatar-placeholder-icon" focusable="false">
        <circle cx="12" cy="8" r="3.5" fill="currentColor" />
        <path
          d="M5.5 19.2c.6-3.2 3.2-5.2 6.5-5.2s5.9 2 6.5 5.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function categoryLabel(jobs: CatalogJob[], value: string) {
  return jobs.find((item) => item.value === value || item.code === value)?.label ?? value;
}

function providerRoleLabel(type: string, tier?: string) {
  if (tier === "PRO_PARTNER" || type === "PROFESSIONAL") return "Majstor";
  return "Putna pomoć";
}

function categoryFromServiceName(jobs: CatalogJob[], name: string) {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return null;
  const exact = jobs.find((item) =>
    item.label.toLowerCase() === normalized
    || item.hint.toLowerCase() === normalized
    || item.code.toLowerCase() === normalized
    || item.value.toLowerCase() === normalized
  );
  if (exact) return exact;
  return jobs.find((item) => {
    const label = item.label.toLowerCase();
    const hint = item.hint.toLowerCase();
    return normalized.includes(label)
      || label.includes(normalized)
      || normalized.includes(hint)
      || (label.length >= 4 && normalized.includes(label.slice(0, 4)));
  }) ?? null;
}

function pickOfferServiceForCategory(jobs: CatalogJob[], services: ProviderService[], categoryValue: string) {
  const selected = jobs.find((item) => item.value === categoryValue || item.code === categoryValue);
  if (!selected) return null;
  const matching = services.filter((service) => {
    if (!service.active) return false;
    const linked = categoryFromServiceName(jobs, service.name);
    return linked?.code === selected.code;
  });
  return [...matching].sort((left, right) => left.priceRsd - right.priceRsd)[0] ?? null;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function etaFromDistanceKm(distanceKm: number, status?: string) {
  if (status === "ON_SITE") return 0;
  if (!Number.isFinite(distanceKm) || distanceKm <= 0.05) return 1;
  return Math.max(1, Math.round((distanceKm / 28) * 60));
}

function formatDistanceKm(distanceKm: number) {
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} m`;
  return `${distanceKm.toFixed(1)} km`;
}

function formatRelativeShort(iso?: string, nowMs = Date.now()) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const diffSec = Math.max(0, Math.round((nowMs - then) / 1000));
  if (diffSec < 60) return `pre ${diffSec} s`;
  if (diffSec < 3600) return `pre ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `pre ${Math.floor(diffSec / 3600)} h`;
  return `pre ${Math.floor(diffSec / 86400)} d`;
}

function playNotifyBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.07;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.stop(ctx.currentTime + 0.24);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore audio failures (autoplay policy, unsupported).
  }
}

function showBrowserNewRequestNotification(title: string, body: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const options: NotificationOptions = {
    body,
    tag: "krecem-new-request",
    icon: "/apple-touch-icon.png",
    badge: "/apple-touch-icon.png",
    data: { url: "/dashboard" },
  };
  try {
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, options))
        .catch(() => {
          const notification = new Notification(title, options);
          notification.onclick = () => {
            window.focus();
            notification.close();
          };
        });
      return;
    }
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Ignore notification failures.
  }
}

async function ensureNotificationPermission() {
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "default") return;
  try {
    await Notification.requestPermission();
  } catch {
    // Ignore permission prompt failures.
  }
}

async function registerAppServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

async function registerHelperPushSubscription() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  if (typeof Notification === "undefined") return;
  try {
    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }
    if (Notification.permission !== "granted") return;
    const registration = await navigator.serviceWorker.ready;
    const vapidKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim();
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing
      ?? (vapidKey
        ? await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey),
          })
        : null);
    if (!subscription) return;
    const json = subscription.toJSON();
    if (!json.endpoint) return;
    await fetch(`${API_URL}/api/v1/providers/me/push-subscription`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: json.keys,
      }),
    });
  } catch {
    // Push subscribe je opciono — inbox/zvuk i dalje rade.
  }
}

function formatProviderRating(
  ratingAverage: number | null | undefined,
  ratingCount?: number | null
) {
  if (ratingCount != null) {
    if (ratingCount <= 0 || !ratingAverage || ratingAverage <= 0) {
      return "Nema ocena";
    }
    return `★ ${ratingAverage.toFixed(1)} (${ratingCount})`;
  }
  if (!ratingAverage || ratingAverage <= 0) {
    return "Nema ocena";
  }
  return `★ ${ratingAverage.toFixed(1)}`;
}

function requestStatusLabel(status: string) {
  switch (status) {
    case "ASSIGNED": return "Prihvaćen";
    case "EN_ROUTE": return "Na putu";
    case "ON_SITE": return "Na lokaciji";
    case "COMPLETED": return "Završeno";
    case "CANCELLED": return "Otkazan";
    case "MATCHING": return "Traženje";
    default: return status;
  }
}

function jobsForVerticals(jobs: CatalogJob[], verticalCodes: string[]) {
  if (!verticalCodes.length) return jobs;
  const allowed = new Set(verticalCodes);
  return jobs.filter((item) => allowed.has(item.verticalCode));
}

const ONBOARDING_DONE_KEY = "pnp.onboardingDone";

function loadOnboardingDone(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveOnboardingDone() {
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, "1");
  } catch {
    // Ignore storage failures.
  }
}

function SetupProgress({ step }: { step: 1 | 2 | 3 }) {
  const items = ["Delatnosti", "Cene", "Dostupnost"] as const;
  return (
    <ol className="setup-progress" aria-label="Koraci podešavanja">
      {items.map((label, index) => {
        const number = (index + 1) as 1 | 2 | 3;
        const state = number < step ? "done" : number === step ? "active" : "todo";
        return (
          <li key={label} className={`setup-progress__item setup-progress__item--${state}`}>
            <span>{number < step ? "✓" : number}</span>
            <em>{label}</em>
          </li>
        );
      })}
    </ol>
  );
}

function RequestStatusTimeline({
  phase,
}: {
  phase: "waiting" | "assigned" | "en_route" | "on_site" | "complete";
}) {
  const steps = [
    { id: "waiting", label: "Poslato" },
    { id: "assigned", label: "Prihvaćeno" },
    { id: "en_route", label: "Na putu" },
    { id: "on_site", label: "Na lokaciji" },
    { id: "complete", label: "Završeno" },
  ] as const;
  const activeIndex = steps.findIndex((item) => item.id === phase);
  return (
    <ol className="status-timeline" aria-label="Status zahteva">
      {steps.map((item, index) => {
        const state = index < activeIndex ? "done" : index === activeIndex ? "active" : "todo";
        return (
          <li key={item.id} className={`status-timeline__item status-timeline__item--${state}`}>
            <span className="status-timeline__dot" />
            <em>{item.label}</em>
          </li>
        );
      })}
    </ol>
  );
}

function timelinePhaseFromStatus(status?: string | null): "waiting" | "assigned" | "en_route" | "on_site" | "complete" {
  if (status === "COMPLETED") return "complete";
  if (status === "ON_SITE") return "on_site";
  if (status === "EN_ROUTE") return "en_route";
  if (status === "ASSIGNED") return "assigned";
  return "waiting";
}

type CatalogPickOption = {
  code: string;
  label: string;
  hint?: string | null;
  groupCode?: string;
  groupLabel?: string;
};

function CatalogSearchPicker({
  label,
  options,
  selected,
  onChange,
  disabled,
  emptyHint,
  disabledHint = "Najpre izaberite delatnost…",
  searchPlaceholder = "Pretraži…",
  className,
  resolveLabel,
}: {
  label: ReactNode;
  options: CatalogPickOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  emptyHint?: string;
  disabledHint?: string;
  searchPlaceholder?: string;
  className?: string;
  resolveLabel?: (code: string) => string;
}) {
  const [query, setQuery] = useState("");
  const labelByCode = new Map(options.map((item) => [item.code, item.label]));
  function chipLabel(code: string) {
    return labelByCode.get(code) ?? resolveLabel?.(code) ?? code;
  }
  const filtered = options.filter((item) =>
    matchesCatalogQuery(query, item.label, item.hint, item.code, item.groupLabel, item.groupCode)
  );
  const grouped = new Map<string, { title: string; items: CatalogPickOption[] }>();
  for (const item of filtered) {
    const key = item.groupCode ?? "__all__";
    const title = item.groupLabel ?? "";
    const bucket = grouped.get(key) ?? { title, items: [] };
    bucket.items.push(item);
    grouped.set(key, bucket);
  }
  const groups = [...grouped.entries()];

  function toggle(code: string) {
    if (disabled) return;
    if (selected.includes(code)) {
      onChange(selected.filter((item) => item !== code));
      return;
    }
    onChange([...selected, code]);
  }

  return (
    <div className={className ?? "field"}>
      <div className="catalog-picker__head">
        <span>{label}</span>
        <small className="catalog-picker__count">
          {selected.length}/{options.length}
        </small>
      </div>

      {selected.length > 0 && (
        <div className="pick-chips">
          {selected.map((code) => (
            <button
              key={code}
              type="button"
              className="pick-chip"
              disabled={disabled}
              onClick={() => onChange(selected.filter((item) => item !== code))}
            >
              <span>{chipLabel(code)}</span>
              <em aria-hidden="true">×</em>
            </button>
          ))}
        </div>
      )}

      <div className={disabled ? "catalog-picker catalog-picker--disabled" : "catalog-picker"}>
        <input
          type="search"
          className="catalog-picker__search"
          value={query}
          disabled={disabled}
          placeholder={disabled ? disabledHint : searchPlaceholder}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
        <div className="catalog-picker__panel" role="listbox" aria-multiselectable="true">
          {disabled ? (
            <p className="catalog-picker__empty">{disabledHint}</p>
          ) : filtered.length === 0 ? (
            <p className="catalog-picker__empty">Nema rezultata za „{query.trim()}“.</p>
          ) : (
            groups.map(([groupKey, group]) => (
              <div key={groupKey} className="catalog-picker__group">
                {group.title ? (
                  <div className="catalog-picker__group-title">
                    <strong>{group.title}</strong>
                    <span>{group.items.length}</span>
                  </div>
                ) : null}
                {group.items.map((item) => {
                  const active = selected.includes(item.code);
                  return (
                    <button
                      key={item.code}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={active ? "catalog-picker__option catalog-picker__option--on" : "catalog-picker__option"}
                      onClick={() => toggle(item.code)}
                    >
                      <span className="catalog-picker__check" aria-hidden="true">{active ? "✓" : ""}</span>
                      <span className="catalog-picker__option-text">
                        <strong>{item.label}</strong>
                        {item.hint ? <em>{item.hint}</em> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>

      {emptyHint && selected.length === 0 && !disabled && (
        <small className="note">{emptyHint}</small>
      )}
    </div>
  );
}

interface KrecemAppProps {
  route: "home" | "about" | "cookies" | "login" | "dashboard" | "requests" | "calendar" | "services" | "wallet" | "profile" | "plans";
}

export default function KrecemApp({ route }: KrecemAppProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("driver");
  const [screen, setScreen] = useState<DriverScreen>("home");
  const [homeVerticalCode, setHomeVerticalCode] = useState<string>("");
  const [homeSearch, setHomeSearch] = useState("");
  const [homeMegaDomain, setHomeMegaDomain] = useState<HomeMegaDomainId>("auto");
  const [homeDomainsOpen, setHomeDomainsOpen] = useState(false);
  const [theme, setTheme] = useState<AppTheme>(() => loadTheme());
  const [category, setCategory] = useState<string>("");
  const [locationBusy, setLocationBusy] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(() => loadOnboardingDone());
  const [providerSort, setProviderSort] = useState<ProviderSort>("distance");
  const [authErrors, setAuthErrors] = useState<{
    name?: string | null;
    phone?: string | null;
    password?: string | null;
  }>({});
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [requestFlowMode, setRequestFlowMode] = useState<RequestFlowMode>("urgent");
  const [bookedScheduledAt, setBookedScheduledAt] = useState<string | null>(null);
  const [bookingConfirmed, setBookingConfirmed] = useState(false);
  const [provider, setProvider] = useState<ProviderView | null>(null);
  const [tracking, setTracking] = useState<TrackingView | null>(null);
  const [completionPin, setCompletionPin] = useState<string | null>(null);
  const [customerUser, setCustomerUser] = useState<{ id: string; phone: string } | null>(null);
  const [customerOtpOpen, setCustomerOtpOpen] = useState(false);
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerOtpCode, setCustomerOtpCode] = useState("");
  const [customerOtpStep, setCustomerOtpStep] = useState<"phone" | "code">("phone");
  const [customerOtpBusy, setCustomerOtpBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [pendingSendAfterAuth, setPendingSendAfterAuth] = useState(false);
  const customerOtpOpenedAtRef = useRef(0);
  const [rating, setRating] = useState(0);
  const [ratingPersisted, setRatingPersisted] = useState(false);
  const [completedAmount, setCompletedAmount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [location, setLocation] = useState({ latitude: 44.8176, longitude: 20.4633 });
  const [locationLabel, setLocationLabel] = useState("Beograd · podrazumevana lokacija");

  const [helperProfile, setHelperProfile] = useState<HelperProfile | null>(null);
  const [helperOnline, setHelperOnline] = useState(false);
  const [helperScreen, setHelperScreen] = useState<"auth" | "dashboard" | "profile">("auth");
  const [dashboardTab, setDashboardTab] = useState<HelperDashboardTab>("overview");
  const [helperAuthMode, setHelperAuthMode] = useState<"login" | "register">("login");
  const [openRequests, setOpenRequests] = useState<OpenRequest[]>([]);
  const [freshRequestIds, setFreshRequestIds] = useState<string[]>([]);
  const [inboxClock, setInboxClock] = useState(() => Date.now());
  const [helperRequests, setHelperRequests] = useState<HelperRequest[]>([]);
  const [providerServices, setProviderServices] = useState<ProviderService[]>([]);
  const [providerCatalog, setProviderCatalog] = useState<ProviderCatalogItem[]>([]);
  const [selectedProviderService, setSelectedProviderService] = useState<SelectedProviderService | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [slotsBusy, setSlotsBusy] = useState(false);
  const [calendarWeekStart, setCalendarWeekStart] = useState(() => startOfWeek(new Date()));
  const [calendarAppointments, setCalendarAppointments] = useState<CalendarAppointment[]>([]);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState("");
  const [availabilityWindows, setAvailabilityWindows] = useState<AvailabilityWindowView[]>([
    { dayOfWeek: 1, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    { dayOfWeek: 2, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    { dayOfWeek: 3, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    { dayOfWeek: 4, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    { dayOfWeek: 5, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    { dayOfWeek: 6, startMinutes: 9 * 60, endMinutes: 17 * 60 },
  ]);
  const [availabilityDefault, setAvailabilityDefault] = useState(true);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [helperBusyId, setHelperBusyId] = useState<string | null>(null);
  const [catalogVerticals, setCatalogVerticals] = useState<CatalogVertical[]>(FALLBACK_VERTICALS);
  const [catalogJobs, setCatalogJobs] = useState<CatalogJob[]>(FALLBACK_CATEGORIES);
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regRadius, setRegRadius] = useState(15);
  const [regPassword, setRegPassword] = useState("");
  const [loginPhone, setLoginPhone] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [profileName, setProfileName] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileServiceArea, setProfileServiceArea] = useState("");
  const [profileRadius, setProfileRadius] = useState(15);
  const [profileVerticalCodes, setProfileVerticalCodes] = useState<string[]>([]);
  const [profileCategories, setProfileCategories] = useState<string[]>([]);
  const [serviceCategory, setServiceCategory] = useState("");
  const [serviceDescription, setServiceDescription] = useState("");
  const [servicePrice, setServicePrice] = useState<number | "">("");
  const [servicePriceTo, setServicePriceTo] = useState<number | "">("");
  const [servicePricingModel, setServicePricingModel] = useState<ServicePricingModel>("FIXED");
  const [serviceIncludesNote, setServiceIncludesNote] = useState("");
  const [serviceExcludesNote, setServiceExcludesNote] = useState("");
  const [intakeQuestions, setIntakeQuestions] = useState<IntakeQuestion[]>([]);
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string>>({});
  const [intakePhotos, setIntakePhotos] = useState<string[]>([]);
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [quoteProposal, setQuoteProposal] = useState<{
    amount: number;
    reason: string;
    status: "PENDING" | "ACCEPTED" | "DECLINED";
  } | null>(null);
  const [providerViewed, setProviderViewed] = useState(false);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [expandedInboxId, setExpandedInboxId] = useState<string | null>(null);
  const viewedRequestIdsRef = useRef<Set<string>>(new Set());
  const [helperCustomerPhones, setHelperCustomerPhones] = useState<Record<string, string>>({});
  const [subscriptionPlan, setSubscriptionPlan] = useState<"FREE_CREDITS" | "PRO_MONTHLY" | "ZONE_PARTNER">("FREE_CREDITS");
  const [subscriptionActiveTo, setSubscriptionActiveTo] = useState<string | null>(null);
  const [subscriptionUsage, setSubscriptionUsage] = useState<{ acceptedThisMonth: number; limit: number | null } | null>(null);
  const [proposeAmount, setProposeAmount] = useState<number | "">("");
  const [proposeReason, setProposeReason] = useState("");
  const [locationSource, setLocationSource] = useState<"gps" | "fallback" | "manual">("fallback");
  const manualLocationRef = useRef(false);
  const [bookedServiceName, setBookedServiceName] = useState("");
  const [wallet, setWallet] = useState<WalletView | null>(null);
  const [walletLedger, setWalletLedger] = useState<WalletLedgerEntry[]>([]);
  const [inboxPage, setInboxPage] = useState(1);
  const [helperRequestsPage, setHelperRequestsPage] = useState(1);
  const [servicesPage, setServicesPage] = useState(1);
  const [walletLedgerPage, setWalletLedgerPage] = useState(1);
  const [providersPage, setProvidersPage] = useState(1);
  const [inboxKindFilter, setInboxKindFilter] = useState<"all" | "urgent" | "scheduled">("all");
  const [helperRequestStatusFilter, setHelperRequestStatusFilter] = useState<"all" | "active" | "completed" | "cancelled">("all");
  const [servicesActiveFilter, setServicesActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [walletLedgerTypeFilter, setWalletLedgerTypeFilter] = useState<"all" | "TOPUP" | "RESERVE" | "CAPTURE" | "REFUND" | "WELCOME_BONUS" | "PENALTY">("all");
  const [providersSearch, setProvidersSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [paymentStatus, setPaymentStatus] = useState<PaymentReservationStatus>("none");
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupStep, setTopupStep] = useState<TopupSimStep>("pay");
  const [topupAmount, setTopupAmount] = useState<number>(5000);
  const [topupCustomAmount, setTopupCustomAmount] = useState("");
  const [topupSimMethod, setTopupSimMethod] = useState<TopupSimMethod>("CARD");
  const [topupCardNumber, setTopupCardNumber] = useState("");
  const [topupCardExpiry, setTopupCardExpiry] = useState("");
  const [topupCardCvc, setTopupCardCvc] = useState("");
  const [topupBusy, setTopupBusy] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editingServicePrice, setEditingServicePrice] = useState<number | "">("");
  const [cookieConsent, setCookieConsent] = useState<CookieConsent | null>(() => loadCookieConsent());

  const socketRef = useRef<Socket | null>(null);
  const requestIdRef = useRef<string | null>(null);
  const requestFlowModeRef = useRef<RequestFlowMode>("urgent");
  const handleAcceptedRef = useRef<(snapshot: RequestSnapshot) => void>(() => {});
  const helperProfileRef = useRef<HelperProfile | null>(null);
  const catalogJobsRef = useRef<CatalogJob[]>(catalogJobs);
  const openRequestsRef = useRef<OpenRequest[]>(openRequests);
  const notifyHelperRef = useRef<(message: string, requestId?: string) => void>(() => {});
  const sendRequestButtonRef = useRef<HTMLButtonElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    helperProfileRef.current = helperProfile;
  }, [helperProfile]);

  useEffect(() => {
    requestFlowModeRef.current = requestFlowMode;
  }, [requestFlowMode]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [route]);

  useEffect(() => {
    void refreshCustomerSession();
    void registerAppServiceWorker();
  }, []);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth > 640) setMobileNavOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    catalogJobsRef.current = catalogJobs;
  }, [catalogJobs]);

  useEffect(() => {
    openRequestsRef.current = openRequests;
  }, [openRequests]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    setInboxPage(1);
  }, [openRequests.length, helperOnline, inboxKindFilter]);

  useEffect(() => {
    setHelperRequestsPage(1);
  }, [helperRequests.length, helperRequestStatusFilter]);

  useEffect(() => {
    setServicesPage(1);
  }, [providerServices.length, servicesActiveFilter]);

  useEffect(() => {
    setWalletLedgerPage(1);
  }, [walletLedger.length, walletLedgerTypeFilter]);

  useEffect(() => {
    setProvidersPage(1);
  }, [category, providerSort, providersSearch]);

  useEffect(() => {
    setProvidersSearch("");
  }, [category]);

  useEffect(() => {
    notifyHelperRef.current = (message, requestId) => {
      toast.info(message);
      playNotifyBeep();
      showBrowserNewRequestNotification("Novi zahtev — Krećem", message);
      if (!requestId) return;
      setFreshRequestIds((prev) => (prev.includes(requestId) ? prev : [...prev, requestId]));
      window.setTimeout(() => {
        setFreshRequestIds((prev) => prev.filter((id) => id !== requestId));
      }, 4000);
    };
  }, [toast]);

  useEffect(() => {
    if (openRequests.length === 0) return;
    const tick = window.setInterval(() => setInboxClock(Date.now()), 10000);
    return () => window.clearInterval(tick);
  }, [openRequests.length]);

  useEffect(() => {
    let cancelled = false;
    async function loadCatalog() {
      try {
        const response = await fetch(`${API_URL}/api/v1/catalog`);
        if (!response.ok) return;
        const data = await response.json() as {
          verticals?: Array<{
            code: string;
            label: string;
            hint?: string | null;
            jobTypes?: Array<{
              code: string;
              label: string;
              hint?: string | null;
              legacyValue?: string | null;
              value?: string;
              verticalCode: string;
            }>;
          }>;
        };
        if (cancelled || !data.verticals?.length) return;
        const verticals = data.verticals.map((item) => ({
          code: item.code,
          label: item.label,
          hint: item.hint,
        }));
        const jobs = data.verticals.flatMap((vertical) =>
          (vertical.jobTypes ?? []).map((job) => ({
            value: job.value || job.legacyValue || job.code.toLowerCase(),
            label: job.label,
            hint: job.hint ?? "",
            code: job.code,
            verticalCode: job.verticalCode || vertical.code,
          }))
        );
        if (verticals.length) setCatalogVerticals(verticals);
        if (jobs.length) setCatalogJobs(jobs);
      } catch {
        // Keep fallback catalog when API is unavailable.
      }
    }
    void loadCatalog();
    return () => {
      cancelled = true;
    };
  }, []);

  const homeVertical = catalogVerticals.find((item) => item.code === homeVerticalCode) ?? null;
  const homeJobsAll = homeVerticalCode
    ? catalogJobs.filter((item) => item.verticalCode === homeVerticalCode)
    : [];
  const homeJobs = homeJobsAll.filter((item) =>
    matchesCatalogQuery(homeSearch, item.label, item.hint, item.code)
  );
  const filteredVerticals = catalogVerticals.filter((item) =>
    verticalMatchesSearch(item, catalogJobs, homeSearch)
  );
  const activeMegaDomain = HOME_MEGA_DOMAINS.find((item) => item.id === homeMegaDomain) ?? HOME_MEGA_DOMAINS[1];
  const homeRequestMode: RequestFlowMode = homeMegaDomain === "urgent" ? "urgent" : "scheduled";
  const megaDomainCodes = new Set(activeMegaDomain.codes);
  const visibleMegaVerticals = filteredVerticals.filter((item) => megaDomainCodes.has(item.code));
  const showVerticalSearchResults = homeSearch.trim().length > 0;
  const profileJobOptions = (() => {
    const filtered = jobsForVerticals(
      catalogJobs,
      profileVerticalCodes.length
        ? profileVerticalCodes
        : Array.from(new Set(
          catalogJobs
            .filter((job) => profileCategories.includes(job.code))
            .map((job) => job.verticalCode)
        ))
    );
    const byCode = new Map(filtered.map((job) => [job.code, job]));
    for (const code of profileCategories) {
      if (byCode.has(code)) continue;
      const job = catalogJobs.find((item) => item.code === code);
      if (job) byCode.set(code, job);
    }
    return Array.from(byCode.values());
  })();


  useEffect(() => {
    const confirmOpen = route === "home" && screen === "home" && Boolean(selectedProviderService);
    const providersOpen = route === "home" && screen === "home" && Boolean(category) && !selectedProviderService;
    if (!confirmOpen && !providersOpen && !customerOtpOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || loading || customerOtpBusy) return;
      if (customerOtpOpen) {
        setCustomerOtpOpen(false);
        setPendingSendAfterAuth(false);
        return;
      }
      if (confirmOpen) {
        setSelectedProviderService(null);
        return;
      }
      setCategory("");
    };
    window.addEventListener("keydown", onKeyDown);
    const focusTimer = window.setTimeout(() => {
      if (customerOtpOpen) return;
      if (confirmOpen) sendRequestButtonRef.current?.focus();
    }, 0);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [route, screen, selectedProviderService, category, loading, customerOtpOpen, customerOtpBusy]);

  useEffect(() => {
    const seo = ROUTE_SEO[route] ?? ROUTE_SEO.home;
    const path =
      route === "home" ? "/"
        : route === "requests" ? "/dashboard/requests"
          : route === "calendar" ? "/dashboard/calendar"
            : route === "services" ? "/dashboard/services"
              : route === "wallet" ? "/dashboard/wallet"
                : route === "profile" ? "/dashboard/profile"
                  : route === "plans" ? "/dashboard/plans"
                : route === "dashboard" ? "/dashboard"
                  : `/${route}`;
    const url = `${SITE_URL}${path}`;
    const isPrivate = PRIVATE_SEO_ROUTES.has(route);

    const applyTitle = () => {
      const count = openRequestsRef.current.length;
      const online = helperProfileRef.current?.workStatus === "ONLINE_AVAILABLE";
      if (online && count > 0 && document.hidden) {
        document.title = `(${count}) Novi zahtev | ${SITE_NAME}`;
      } else {
        document.title = seo.title;
      }
    };
    applyTitle();
    document.addEventListener("visibilitychange", applyTitle);

    upsertMeta('meta[name="description"]', "name", "description", seo.description);
    if (seo.keywords) {
      upsertMeta('meta[name="keywords"]', "name", "keywords", seo.keywords);
    }
    upsertMeta(
      'meta[name="robots"]',
      "name",
      "robots",
      isPrivate
        ? "noindex, nofollow"
        : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
    );
    upsertMeta('meta[property="og:type"]', "property", "og:type", seo.ogType ?? "website");
    upsertMeta('meta[property="og:locale"]', "property", "og:locale", "sr_RS");
    upsertMeta('meta[property="og:title"]', "property", "og:title", seo.title);
    upsertMeta('meta[property="og:description"]', "property", "og:description", seo.description);
    upsertMeta('meta[property="og:url"]', "property", "og:url", url);
    upsertMeta('meta[property="og:site_name"]', "property", "og:site_name", SITE_NAME);
    upsertMeta('meta[property="og:image"]', "property", "og:image", DEFAULT_OG_IMAGE);
    upsertMeta('meta[property="og:image:secure_url"]', "property", "og:image:secure_url", DEFAULT_OG_IMAGE);
    upsertMeta('meta[property="og:image:type"]', "property", "og:image:type", "image/jpeg");
    upsertMeta('meta[property="og:image:width"]', "property", "og:image:width", OG_IMAGE_WIDTH);
    upsertMeta('meta[property="og:image:height"]', "property", "og:image:height", OG_IMAGE_HEIGHT);
    upsertMeta('meta[property="og:image:alt"]', "property", "og:image:alt", DEFAULT_OG_IMAGE_ALT);
    upsertMeta('meta[name="twitter:card"]', "name", "twitter:card", "summary_large_image");
    upsertMeta('meta[name="twitter:title"]', "name", "twitter:title", seo.title);
    upsertMeta('meta[name="twitter:description"]', "name", "twitter:description", seo.description);
    upsertMeta('meta[name="twitter:image"]', "name", "twitter:image", DEFAULT_OG_IMAGE);
    upsertMeta('meta[name="twitter:image:alt"]', "name", "twitter:image:alt", DEFAULT_OG_IMAGE_ALT);

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;

    const jsonLd = buildRouteJsonLd(route, seo.title, seo.description, url);
    let script = document.getElementById("krecem-jsonld") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.type = "application/ld+json";
      script.id = "krecem-jsonld";
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(jsonLd);

    return () => document.removeEventListener("visibilitychange", applyTitle);
  }, [route, openRequests.length, helperOnline]);

  useEffect(() => {
    if (route === "home" || route === "about" || route === "cookies") {
      setMode("driver");
      if (route === "about" || route === "cookies") return;
      const persisted = loadPersistedRequest();
      if (persisted?.requestId && ["waiting", "booked", "tracking", "complete"].includes(persisted.screen)) {
        setRequestId(persisted.requestId);
        setScreen(persisted.screen);
        {
          const restoredMode = persisted.mode ?? (persisted.screen === "booked" ? "scheduled" : "urgent");
          requestFlowModeRef.current = restoredMode;
          setRequestFlowMode(restoredMode);
        }
        setBookedScheduledAt(persisted.scheduledAt ?? null);
        setBookingConfirmed(Boolean(persisted.bookingConfirmed));
        setCompletionPin(persisted.completionPin ?? null);
        setBookedServiceName(persisted.serviceName ?? "");
        if (persisted.location) setLocation(persisted.location);
        if (persisted.providerId && persisted.providerName) {
          setProvider({
            id: persisted.providerId,
            name: persisted.providerName,
            avatarUrl: null,
            rating: 0,
            etaMinutes: 0,
          });
          setSelectedProviderService({
            provider: {
              id: persisted.providerId,
              name: persisted.providerName,
              verificationStatus: "VERIFIED",
              workStatus: "ONLINE_AVAILABLE",
              type: "ROADSIDE_HELPER",
              acceptedCategories: [],
              ratingAverage: 0,
              serviceRadiusKm: 15,
            },
            service: {
              id: persisted.serviceId ?? "restored",
              name: persisted.serviceName ?? "Usluga",
              priceRsd: persisted.servicePrice ?? 0,
              active: true,
            },
          });
        }
        setPaymentMethod("CASH");
        setPaymentStatus("none");
        if (persisted.servicePrice) setCompletedAmount(persisted.servicePrice);
        return;
      }
      if (!requestIdRef.current) setScreen("home");
      return;
    }
    setMode("helper");
    setHelperScreen(route === "login" ? "auth" : "dashboard");
    setHelperAuthMode("login");
    setDashboardTab(
      route === "requests" ? "requests"
        : route === "calendar" ? "calendar"
          : route === "services" ? "services"
            : route === "wallet" ? "wallet"
              : route === "profile" ? "profile"
                : route === "plans" ? "plans"
                : "overview"
    );
  }, [route]);

  useEffect(() => {
    requestIdRef.current = requestId;
    if (requestId) {
      socketRef.current?.emit("tracking.subscribe", { requestId });
    }
  }, [requestId]);

  useEffect(() => {
    void restoreHelperSession();
    void refreshProviderCatalog();
    const persisted = loadPersistedRequest();
    if (persisted?.requestId && route === "home") {
      void pollRequest(persisted.requestId);
    }
  }, []);

  useEffect(() => {
    if (mode !== "driver" || screen !== "home") return;
    void refreshProviderCatalog(category || undefined);
  }, [category, mode, screen]);

  useEffect(() => {
    let cancelled = false;
    if (!navigator.geolocation) {
      setLocationSource("fallback");
      setLocationLabel("Beograd · ručna / podrazumevana lokacija");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (manualLocationRef.current) return;
        const next = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        setLocation(next);
        setLocationSource("gps");
        setLocationLabel("Tražim adresu…");
        void reverseGeocodeLabel(next.latitude, next.longitude).then((label) => {
          if (!cancelled) setLocationLabel(label);
        });
      },
      () => {
        if (cancelled) return;
        setLocationSource("fallback");
        setLocationLabel("Beograd · GPS nije dostupan");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function requestPreciseLocation() {
    if (!navigator.geolocation) {
      toast.error("GPS nije dostupan u ovom pregledaču.");
      return;
    }
    setLocationBusy(true);
    manualLocationRef.current = false;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
        });
      });
      const next = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setLocation(next);
      setLocationSource("gps");
      setLocationLabel("Tražim adresu…");
      const label = await reverseGeocodeLabel(next.latitude, next.longitude);
      setLocationLabel(label);
      toast.success("Lokacija je ažurirana.");
    } catch {
      setLocationSource("fallback");
      setLocationLabel("Beograd · GPS nije dostupan");
      toast.error("GPS nije odobren ili nije dostupan. Proverite dozvole u pregledaču.");
    } finally {
      setLocationBusy(false);
    }
  }

  useEffect(() => {
    socketRef.current?.emit("session.identify");
  }, [helperProfile?.id, customerUser?.id]);

  useEffect(() => {
    const socket = API_URL
      ? io(API_URL, { transports: ["websocket", "polling"], withCredentials: true })
      : io({ transports: ["websocket", "polling"], withCredentials: true });
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit("session.identify");
      if (requestIdRef.current) {
        socket.emit("tracking.subscribe", { requestId: requestIdRef.current });
      }
    });

    socket.on("request.accepted", (payload: {
      requestId: string;
      providerId: string;
      providerName: string;
      providerRating: number;
      etaMinutes: number | null;
      completionPin?: string | null;
      scheduledAt?: string | null;
      mode?: RequestFlowMode;
    }) => {
      if (payload.requestId !== requestIdRef.current) return;
      handleAcceptedRef.current({
        id: payload.requestId,
        status: "ASSIGNED",
        etaMinutes: payload.etaMinutes ?? 0,
        completionPin: payload.completionPin,
        scheduledAt: payload.scheduledAt,
        mode: payload.mode ?? (payload.scheduledAt ? "scheduled" : "urgent"),
        provider: {
          id: payload.providerId,
          name: payload.providerName,
          ratingAverage: payload.providerRating,
        },
      });
    });

    socket.on("tracking.location", (payload: {
      requestId: string;
      providerLocation: { latitude: number; longitude: number };
      heading?: number;
      etaMinutes: number;
      distanceKm?: number;
      status: string;
      updatedAt?: string;
      routeGeometry?: Array<[number, number]>;
    }) => {
      if (payload.requestId !== requestIdRef.current) return;
      setTracking({
        latitude: payload.providerLocation.latitude,
        longitude: payload.providerLocation.longitude,
        heading: payload.heading,
        etaMinutes: payload.etaMinutes,
        distanceKm: payload.distanceKm,
        status: payload.status,
        routeGeometry: payload.routeGeometry,
        updatedAt: payload.updatedAt ?? new Date().toISOString(),
      });
    });

    socket.on("request.cancelled", (payload: { requestId: string; reason?: string }) => {
      if (payload.requestId === requestIdRef.current) {
        toast.error(payload.reason === "MATCHING_TIMEOUT"
          ? "Nismo pronašli majstora na vreme. Pokušajte ponovo."
          : payload.reason === "PROVIDER_DECLINED"
            ? "Majstor nije prihvatio zahtev. Izaberite drugog."
            : "Zahtev je otkazan.");
        resetDriver(false);
        setScreen("home");
      }
      if (helperProfileRef.current) {
        void refreshHelperProfile();
        void refreshHelperRequests();
        void refreshOpenRequests();
        void refreshWallet(helperProfileRef.current.id);
      }
    });

    socket.on("request.completed", (payload: {
      requestId: string;
      capturedAmount?: number;
      ratingSaved?: boolean;
      ratingAverage?: number | null;
      ratingCount?: number | null;
    }) => {
      if (payload.requestId === requestIdRef.current) {
        if (typeof payload.capturedAmount === "number") setCompletedAmount(payload.capturedAmount);
        if (payload.ratingSaved) setRatingPersisted(true);
        setScreen("complete");
        savePersistedRequest(null);
      }
      if (helperProfileRef.current) {
        if (
          payload.ratingSaved
          && typeof payload.ratingAverage === "number"
          && typeof payload.ratingCount === "number"
        ) {
          const current = helperProfileRef.current;
          persistHelper({
            ...current,
            ratingAverage: payload.ratingAverage,
            ratingCount: payload.ratingCount,
          });
        }
        void refreshHelperProfile();
        void refreshHelperRequests();
        void refreshWallet(helperProfileRef.current.id);
      }
    });

    socket.on("request.rated", (payload: {
      requestId: string;
      ratingAverage?: number | null;
      ratingCount?: number | null;
    }) => {
      if (helperProfileRef.current
        && typeof payload.ratingAverage === "number"
        && typeof payload.ratingCount === "number"
      ) {
        persistHelper({
          ...helperProfileRef.current,
          ratingAverage: payload.ratingAverage,
          ratingCount: payload.ratingCount,
        });
        void refreshHelperProfile();
      }
    });

    socket.on("request.matching_failed", (payload: { requestId: string }) => {
      if (payload.requestId !== requestIdRef.current) return;
      toast.error("Trenutno nema dostupnih majstora za ovaj kvar.");
    });

    socket.on("request.viewed", (payload: {
      requestId: string;
      providerName?: string;
      viewedAt?: string;
    }) => {
      if (payload.requestId !== requestIdRef.current) return;
      setProviderViewed(true);
      toast.info(
        payload.providerName
          ? `${payload.providerName} je pregledao zahtev.`
          : "Majstor je pregledao zahtev."
      );
    });

    socket.on("request.quote_revision", (payload: {
      requestId: string;
      proposedAmount?: number;
      reason?: string;
      status: "PENDING" | "ACCEPTED" | "DECLINED";
      quoteAmount?: number;
      matching?: boolean;
    }) => {
      if (helperProfileRef.current) {
        if (payload.status === "PENDING") {
          setHelperCustomerPhones((prev) => {
            if (!prev[payload.requestId]) return prev;
            const next = { ...prev };
            delete next[payload.requestId];
            return next;
          });
        }
        void refreshHelperRequests();
        void refreshOpenRequests();
      }
      if (payload.requestId !== requestIdRef.current) return;
      if (payload.status === "PENDING" && payload.proposedAmount != null) {
        setQuoteProposal({
          amount: payload.proposedAmount,
          reason: payload.reason ?? "",
          status: "PENDING",
        });
        setContactPhone(null);
        setProviderViewed(true);
        toast.info("Majstor je predložio korekciju cene — potvrdite da biste nastavili.");
        return;
      }
      if (payload.status === "ACCEPTED" && payload.quoteAmount != null) {
        setCompletedAmount(payload.quoteAmount);
        setQuoteProposal(null);
        toast.success("Korekcija prihvaćena — majstor je dodeljen.");
        return;
      }
      if (payload.status === "DECLINED") {
        setQuoteProposal(null);
        toast.info("Korekcija odbijena — čekamo prihvatanje ili novi predlog.");
      }
    });

    socket.on("request.created", (payload: {
      requestId: string;
      category: string;
      quote?: { amount: number; currency: string; etaMinutes: number };
    }) => {
      if (helperProfileRef.current?.workStatus !== "ONLINE_AVAILABLE") return;
      void (async () => {
        const visible = await refreshOpenRequests();
        if (!visible.some((item) => item.id === payload.requestId)) return;
        const label = categoryLabel(catalogJobsRef.current, payload.category);
        const amount = payload.quote?.amount != null
          ? payload.quote.amount.toLocaleString(APP_LOCALE)
          : null;
        notifyHelperRef.current(
          amount ? `Novi zahtev: ${label} · ${amount} RSD` : `Novi zahtev: ${label}`,
          payload.requestId
        );
      })();
    });

    socket.on("request.offer", (payload: {
      providerId: string;
      requestId: string;
      scheduledAt?: string | null;
      service?: { id: string; name: string; priceRsd: number };
    }) => {
      if (!helperProfileRef.current || payload.providerId !== helperProfileRef.current.id) {
        return;
      }
      const scheduled = Boolean(payload.scheduledAt);
      if (!scheduled && helperProfileRef.current.workStatus !== "ONLINE_AVAILABLE") {
        return;
      }
      void (async () => {
      const visible = await refreshOpenRequests();
      if (!visible.some((item) => item.id === payload.requestId)) return;
      const serviceName = payload.service?.name?.trim() || "Zahtev";
      const price = payload.service?.priceRsd != null
        ? payload.service.priceRsd.toLocaleString(APP_LOCALE)
        : null;
      notifyHelperRef.current(
        scheduled
          ? (price ? `Novi termin: ${serviceName} · ${price} RSD` : `Novi termin: ${serviceName}`)
          : (price ? `Novi zahtev: ${serviceName} · ${price} RSD` : `Novi zahtev: ${serviceName}`),
        payload.requestId
      );
      })();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    if ((screen !== "waiting" && screen !== "booked") || !requestId) return;
    setWaitSeconds(0);
    const tick = setInterval(() => setWaitSeconds((value) => value + 1), 1000);
    const poll = setInterval(() => {
      void pollRequest(requestId);
    }, 1500);
    void pollRequest(requestId);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [screen, requestId]);

  useEffect(() => {
    if (screen !== "tracking" || !requestId) return;
    const poll = setInterval(async () => {
      try {
        void pollRequest(requestId);
        const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/location`, {
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json() as {
          latitude: number;
          longitude: number;
          heading?: number;
          etaMinutes: number;
          distanceKm?: number;
          status: string;
          updatedAt?: string | null;
          routeGeometry?: Array<[number, number]>;
        };
        if (data.status === "COMPLETED") {
          setScreen("complete");
          savePersistedRequest(null);
          return;
        }
        setTracking((prev) => {
          const heading = data.heading ?? prev?.heading;
          const updatedAt = data.updatedAt ?? prev?.updatedAt;
          if (
            prev
            && prev.latitude === data.latitude
            && prev.longitude === data.longitude
            && prev.status === data.status
            && prev.etaMinutes === data.etaMinutes
            && prev.heading === heading
            && prev.updatedAt === updatedAt
          ) {
            return prev;
          }
          return {
            latitude: data.latitude,
            longitude: data.longitude,
            heading,
            etaMinutes: data.etaMinutes,
            distanceKm: data.distanceKm,
            status: data.status,
            updatedAt: updatedAt ?? undefined,
            routeGeometry: data.routeGeometry,
          };
        });
      } catch {
        // Ignore transient errors
      }
    }, 4000);
    return () => clearInterval(poll);
  }, [screen, requestId]);

  useEffect(() => {
    if (mode !== "helper" || !helperProfile) return;
    void refreshOpenRequests();
    const poll = setInterval(() => {
      void refreshOpenRequests();
      void refreshSubscription();
    }, 2500);
    return () => clearInterval(poll);
  }, [mode, helperProfile?.id]);

  useEffect(() => {
    if (mode !== "helper" || !helperProfile) return;
    if (dashboardTab === "wallet" || dashboardTab === "overview") {
      void refreshWallet(helperProfile.id);
    }
    void refreshSubscription();
    if (dashboardTab === "calendar") {
      void refreshHelperCalendar();
      void refreshHelperAvailability();
    }
    if (dashboardTab === "profile") {
      void refreshHelperAvailability();
    }
  }, [mode, helperProfile?.id, dashboardTab, calendarWeekStart]);

  useEffect(() => {
    if (profileCategories.length === 0 || catalogJobs.length === 0) return;
    setProfileVerticalCodes((current) => {
      const needed = Array.from(new Set(
        catalogJobs
          .filter((job) => profileCategories.includes(job.code))
          .map((job) => job.verticalCode)
      ));
      if (needed.length === 0 || needed.every((code) => current.includes(code))) return current;
      return Array.from(new Set([...current, ...needed]));
    });
  }, [catalogJobs, profileCategories]);

  useEffect(() => {
    if (!selectedProviderService || homeRequestMode !== "scheduled") {
      setAvailableSlots([]);
      setSelectedSlot(null);
      return;
    }
    void refreshProviderSlots(selectedProviderService.provider.id);
  }, [selectedProviderService?.provider.id, homeRequestMode]);

  useEffect(() => {
    if (!selectedProviderService || !category) {
      setIntakeQuestions([]);
      setIntakeAnswers({});
      setIntakePhotos([]);
      return;
    }
    void (async () => {
      try {
        const res = await fetch(
          `${API_URL}/api/v1/requests/intake-questions?category=${encodeURIComponent(category)}`
        );
        if (!res.ok) return;
        const data = await res.json() as { questions: IntakeQuestion[] };
        setIntakeQuestions(data.questions ?? []);
        setIntakeAnswers({});
        setIntakePhotos([]);
      } catch {
        setIntakeQuestions([]);
      }
    })();
  }, [selectedProviderService?.provider.id, category]);

  useEffect(() => {
    if (!requestId || (screen !== "tracking" && !(screen === "booked" && bookingConfirmed))) {
      setContactPhone(null);
      return;
    }
    if (quoteProposal?.status === "PENDING") {
      setContactPhone(null);
      return;
    }
    void (async () => {
      try {
        const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/contacts`, {
          credentials: "include",
        });
        if (!res.ok) {
          setContactPhone(null);
          return;
        }
        const data = await res.json() as { providerPhone?: string | null };
        setContactPhone(data.providerPhone ?? null);
      } catch {
        setContactPhone(null);
      }
    })();
  }, [requestId, screen, bookingConfirmed, quoteProposal?.status]);

  useEffect(() => {
    if (mode !== "helper" || !helperProfile || helperRequests.length === 0) return;
    const unlocked = helperRequests.filter((item) =>
      ["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(item.status)
      && item.proposedQuoteStatus !== "PENDING"
    );
    const pendingIds = helperRequests
      .filter((item) => item.proposedQuoteStatus === "PENDING")
      .map((item) => item.id);
    if (pendingIds.length > 0) {
      setHelperCustomerPhones((prev) => {
        const next = { ...prev };
        for (const id of pendingIds) delete next[id];
        return next;
      });
    }
    if (unlocked.length === 0) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      await Promise.all(
        unlocked.map(async (item) => {
          try {
            const res = await fetch(`${API_URL}/api/v1/requests/${item.id}/contacts`, {
              credentials: "include",
            });
            if (!res.ok) return;
            const data = await res.json() as { customerPhone?: string | null };
            if (data.customerPhone) next[item.id] = data.customerPhone;
          } catch {
            // Ignore contact lookup failures.
          }
        })
      );
      if (!cancelled && Object.keys(next).length > 0) {
        setHelperCustomerPhones((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, helperProfile?.id, helperRequests]);

  useEffect(() => {
    if (mode !== "helper" || !helperProfile) return;
    if (!["EN_ROUTE", "ON_SITE", "ASSIGNED"].includes(helperProfile.workStatus)) return;
    const activeJob = helperRequests.find((item) =>
      !item.scheduledAt && ["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(item.status)
    );
    if (!activeJob || !navigator.geolocation) return;

    const publishLocation = (coords: GeolocationCoordinates) => {
      const heading =
        typeof coords.heading === "number" && Number.isFinite(coords.heading)
          ? coords.heading
          : undefined;
      socketRef.current?.emit("tracking.location", {
        requestId: activeJob.id,
        latitude: coords.latitude,
        longitude: coords.longitude,
        heading,
      });
      void fetch(`${API_URL}/api/v1/providers/${helperProfile.id}/location`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          latitude: coords.latitude,
          longitude: coords.longitude,
          heading,
        }),
      }).catch(() => undefined);
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => publishLocation(pos.coords),
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    const tick = setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (pos) => publishLocation(pos.coords),
        () => undefined,
        { enableHighAccuracy: true, timeout: 10000 }
      );
    }, 8000);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(tick);
    };
  }, [mode, helperProfile?.id, helperProfile?.workStatus, helperRequests]);

  function persistActiveRequest(partial: Partial<PersistedDriverRequest> & { requestId: string; screen: PersistedDriverRequest["screen"] }) {
    const current = loadPersistedRequest();
    savePersistedRequest({
      requestId: partial.requestId,
      screen: partial.screen,
      mode: partial.mode ?? current?.mode ?? requestFlowMode,
      scheduledAt: partial.scheduledAt !== undefined ? partial.scheduledAt : (current?.scheduledAt ?? bookedScheduledAt),
      bookingConfirmed: partial.bookingConfirmed !== undefined ? partial.bookingConfirmed : (current?.bookingConfirmed ?? bookingConfirmed),
      serviceName: partial.serviceName ?? current?.serviceName ?? selectedProviderService?.service.name,
      servicePrice: partial.servicePrice ?? current?.servicePrice ?? selectedProviderService?.service.priceRsd,
      providerName: partial.providerName ?? current?.providerName ?? selectedProviderService?.provider.name,
      providerId: partial.providerId ?? current?.providerId ?? selectedProviderService?.provider.id,
      serviceId: partial.serviceId ?? current?.serviceId ?? selectedProviderService?.service.id,
      completionPin: partial.completionPin !== undefined ? partial.completionPin : (current?.completionPin ?? completionPin),
      location: partial.location ?? current?.location ?? location,
      paymentMethod: partial.paymentMethod ?? current?.paymentMethod ?? paymentMethod,
      paymentStatus: partial.paymentStatus ?? current?.paymentStatus ?? paymentStatus,
    });
  }

  function applyBookingConfirmation(snapshot: RequestSnapshot) {
    if (!snapshot.provider) return;
    const slot = snapshot.scheduledAt ?? bookedScheduledAt;
    setQuoteProposal(null);
    setProviderViewed(true);
    requestFlowModeRef.current = "scheduled";
    setRequestFlowMode("scheduled");
    setBookingConfirmed(true);
    if (slot) setBookedScheduledAt(slot);
    setProvider({
      id: snapshot.provider.id,
      name: snapshot.provider.name,
      avatarUrl: snapshot.provider.avatarUrl ?? selectedProviderService?.provider.avatarUrl ?? null,
      rating: snapshot.provider.ratingAverage,
      etaMinutes: 0,
    });
    setTracking(null);
    setCompletionPin(null);
    setScreen("booked");
    persistActiveRequest({
      requestId: snapshot.id,
      screen: "booked",
      mode: "scheduled",
      scheduledAt: slot,
      bookingConfirmed: true,
      providerName: snapshot.provider.name,
      providerId: snapshot.provider.id,
      completionPin: null,
    });
  }

  function applyAssignment(snapshot: RequestSnapshot) {
    if (!snapshot.provider) return;
    const providerLat = snapshot.provider.latitude;
    const providerLng = snapshot.provider.longitude;
    const distanceKm = providerLat != null && providerLng != null
      ? Math.round(haversineKm(providerLat, providerLng, location.latitude, location.longitude) * 10) / 10
      : undefined;
    const etaMinutes = distanceKm != null
      ? etaFromDistanceKm(distanceKm, snapshot.status)
      : snapshot.etaMinutes;

    setQuoteProposal(null);
    setProviderViewed(true);
    requestFlowModeRef.current = "urgent";
    setRequestFlowMode("urgent");
    setBookingConfirmed(false);
    setProvider({
      id: snapshot.provider.id,
      name: snapshot.provider.name,
      avatarUrl: snapshot.provider.avatarUrl ?? selectedProviderService?.provider.avatarUrl ?? null,
      rating: snapshot.provider.ratingAverage,
      etaMinutes,
    });
    if (snapshot.completionPin) setCompletionPin(snapshot.completionPin);
    if (providerLat != null && providerLng != null) {
      setTracking({
        latitude: providerLat,
        longitude: providerLng,
        etaMinutes,
        distanceKm,
        status: snapshot.status,
        updatedAt: new Date().toISOString(),
      });
    }
    setScreen("tracking");
    persistActiveRequest({
      requestId: snapshot.id,
      screen: "tracking",
      mode: "urgent",
      scheduledAt: null,
      bookingConfirmed: false,
      providerName: snapshot.provider.name,
      providerId: snapshot.provider.id,
      completionPin: snapshot.completionPin ?? completionPin,
    });
    socketRef.current?.emit("tracking.subscribe", { requestId: snapshot.id });
  }

  handleAcceptedRef.current = (snapshot: RequestSnapshot) => {
    const scheduled =
      requestFlowModeRef.current === "scheduled"
      || isScheduledRequest(snapshot);
    if (scheduled) {
      applyBookingConfirmation(snapshot);
      return;
    }
    applyAssignment(snapshot);
  };

  async function refreshCustomerSession() {
    try {
      const res = await fetch(`${API_URL}/api/v1/auth/me`, { credentials: "include" });
      if (!res.ok) {
        setCustomerUser(null);
        return null;
      }
      const data = await res.json() as { user: { id: string; phone: string } };
      setCustomerUser({ id: data.user.id, phone: data.user.phone });
      return data.user;
    } catch {
      setCustomerUser(null);
      return null;
    }
  }

  async function logoutCustomer() {
    await fetch(`${API_URL}/api/v1/auth/session`, {
      method: "DELETE",
      credentials: "include",
    }).catch(() => undefined);
    setCustomerUser(null);
    setCustomerPhone("");
    setCustomerOtpCode("");
    setCustomerOtpStep("phone");
    setPendingSendAfterAuth(false);
    setCustomerOtpOpen(false);
    toast.success("Odjavljeni ste.");
  }

  async function sendCustomerOtp() {
    setCustomerOtpBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/auth/otp/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: customerPhone }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as { debugCode?: string };
      setCustomerOtpStep("code");
      // Simulacija: kod stiže u odgovoru (kao SMS). Za pravi SMS ostaje samo toast ispod.
      if (data.debugCode) {
        setCustomerOtpCode(data.debugCode);
        toast.success(`SMS kod (simulacija): ${data.debugCode}`);
      } else {
        toast.success("Kod je poslat SMS-om.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Slanje koda nije uspelo.");
    } finally {
      setCustomerOtpBusy(false);
    }
  }

  async function verifyCustomerOtp() {
    setCustomerOtpBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/auth/otp/verify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: customerPhone, code: customerOtpCode }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as { user: { id: string; phone: string } };
      setCustomerUser({ id: data.user.id, phone: data.user.phone });
      setCustomerOtpOpen(false);
      setCustomerOtpStep("phone");
      setCustomerOtpCode("");
      toast.success("Prijava uspešna.");
      if (pendingSendAfterAuth) {
        setPendingSendAfterAuth(false);
        await sendRequest(true);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Provera koda nije uspela.");
    } finally {
      setCustomerOtpBusy(false);
    }
  }

  async function pollRequest(id: string) {
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${id}`, { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json() as RequestSnapshot & {
        quoteAmount?: number;
        category?: string;
        providerViewedAt?: string | null;
        proposedQuoteAmount?: number | null;
        proposedQuoteReason?: string | null;
        proposedQuoteStatus?: "NONE" | "PENDING" | "ACCEPTED" | "DECLINED";
      };
      if (data.category) setBookedServiceName((current) => current || data.category || "");
      if (data.scheduledAt) setBookedScheduledAt(data.scheduledAt);
      if (data.mode === "scheduled" || data.scheduledAt) {
        requestFlowModeRef.current = "scheduled";
        setRequestFlowMode("scheduled");
      }
      if (typeof data.quoteAmount === "number") setCompletedAmount(data.quoteAmount);
      if (data.providerViewedAt) setProviderViewed(true);
      if (data.proposedQuoteStatus === "PENDING" && data.proposedQuoteAmount != null) {
        setQuoteProposal({
          amount: data.proposedQuoteAmount,
          reason: data.proposedQuoteReason ?? "",
          status: "PENDING",
        });
      } else if (
        data.proposedQuoteStatus === "ACCEPTED"
        || data.proposedQuoteStatus === "DECLINED"
        || data.proposedQuoteStatus === "NONE"
        || data.proposedQuoteStatus == null
      ) {
        setQuoteProposal(null);
      }
      if (["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(data.status)) {
        handleAcceptedRef.current(data);
      }
      if (data.status === "CANCELLED") {
        toast.error("Zahtev je otkazan.");
        resetDriver(false);
        setScreen("home");
      }
      if (data.status === "COMPLETED") {
        if (typeof data.quoteAmount === "number") setCompletedAmount(data.quoteAmount);
        setScreen("complete");
        savePersistedRequest(null);
      }
    } catch {
      // Keep waiting; next poll retries.
    }
  }

  async function refreshOpenRequests(): Promise<OpenRequest[]> {
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/me/offers`, {
        credentials: "include",
      });
      if (!res.ok) return openRequestsRef.current;
      const data = await res.json() as {
        offers: Array<{
          request: OpenRequest;
        }>;
      };
      const next = data.offers.map((offer) => offer.request);
      setOpenRequests(next);
      return next;
    } catch {
      return openRequestsRef.current;
    }
  }

  async function markInboxRequestViewed(requestItemId: string) {
    if (viewedRequestIdsRef.current.has(requestItemId)) return;
    viewedRequestIdsRef.current.add(requestItemId);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${requestItemId}/view`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) viewedRequestIdsRef.current.delete(requestItemId);
    } catch {
      viewedRequestIdsRef.current.delete(requestItemId);
    }
  }

  function openInboxRequest(requestItemId: string) {
    setExpandedInboxId(requestItemId);
    void markInboxRequestViewed(requestItemId);
  }

  async function refreshProviderCatalog(forCategory?: string) {
    try {
      const query = forCategory ? `?category=${encodeURIComponent(forCategory)}` : "";
      const response = await fetch(`${API_URL}/api/v1/providers/catalog${query}`);
      if (!response.ok) return;
      const data = await response.json() as { providers: ProviderCatalogItem[] };
      setProviderCatalog(data.providers);
    } catch {
      setProviderCatalog([]);
    }
  }

  function resetDriver(_clearError = true) {
    setQuote(null);
    setRequestId(null);
    requestFlowModeRef.current = "urgent";
    setRequestFlowMode("urgent");
    setBookedScheduledAt(null);
    setBookingConfirmed(false);
    setProvider(null);
    setTracking(null);
    setCompletionPin(null);
    setRating(0);
    setRatingPersisted(false);
    setCompletedAmount(0);
    setWaitSeconds(0);
    setProviderViewed(false);
    setQuoteProposal(null);
    setContactPhone(null);
    setBookedServiceName("");
    setSelectedProviderService(null);
    setSelectedSlot(null);
    setAvailableSlots([]);
    setHomeVerticalCode("");
    setHomeSearch("");
    setHomeMegaDomain("auto");
    setCategory("");
    setPaymentMethod("CASH");
    setPaymentStatus("none");
    savePersistedRequest(null);
  }

  async function getQuote() {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/quotes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, location }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      setQuote({
        amount: data.amount,
        currency: data.currency,
        etaMinutes: data.etaMinutes,
        surchargeNote: data.surchargeNote,
        summary: data.summary,
      });
      setScreen("quote");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Greška pri učitavanju cene.");
    } finally {
      setLoading(false);
    }
  }

  async function onIntakePhotosSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setIntakeBusy(true);
    try {
      const selected = Array.from(files).slice(0, 3);
      const compressed: string[] = [];
      for (const file of selected) {
        compressed.push(await compressAvatarToJpeg(file, 1280, 0.72));
      }
      setIntakePhotos(compressed);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fotografije nisu učitane.");
    } finally {
      setIntakeBusy(false);
    }
  }

  async function sendRequest(skipAuthCheck = false) {
    if (!selectedProviderService || !category) return;
    const requiresSlot = homeRequestMode === "scheduled";
    if (requiresSlot && !selectedSlot) {
      toast.error("Izaberite termin za zakazanu uslugu.");
      return;
    }
    if (!skipAuthCheck) {
      const session = customerUser ?? await refreshCustomerSession();
      if (!session) {
        setPendingSendAfterAuth(true);
        setCustomerOtpStep("phone");
        customerOtpOpenedAtRef.current = Date.now();
        setCustomerOtpOpen(true);
        return;
      }
    }
    if (intakePhotos.length < 1) {
      toast.error("Dodajte bar jednu fotografiju kvara.");
      return;
    }
    for (const question of intakeQuestions) {
      if (question.required === false) continue;
      if (!String(intakeAnswers[question.id] ?? "").trim()) {
        toast.error(`Odgovorite: ${question.label}`);
        return;
      }
    }
    const selectedCategory = catalogJobs.find((item) => item.value === category);
    const amount = selectedProviderService.service.priceRsd;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          category,
          location,
          providerId: selectedProviderService.provider.id,
          serviceId: selectedProviderService.service.id,
          paymentMethodId: "CASH",
          intakePhotos,
          intakeAnswers,
          ...(requiresSlot && selectedSlot ? { scheduledAt: selectedSlot } : {}),
        }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as {
        id: string;
        scheduledAt?: string | null;
        mode?: RequestFlowMode;
      };
      const serviceLabel = selectedCategory?.label ?? selectedProviderService.service.name;
      if (requiresSlot && !data.scheduledAt) {
        toast.error("Termin nije sačuvan na serveru. Potrebna je migracija baze (scheduledAt).");
        return;
      }
      const scheduled = requiresSlot || data.mode === "scheduled" || Boolean(data.scheduledAt);
      const slotIso = data.scheduledAt ?? selectedSlot ?? null;
      const flowMode: RequestFlowMode = scheduled ? "scheduled" : "urgent";

      setPaymentMethod("CASH");
      setPaymentStatus("none");
      setRequestId(data.id);
      socketRef.current?.emit("tracking.subscribe", { requestId: data.id });
      setBookedServiceName(serviceLabel);
      setCompletedAmount(amount);
      requestFlowModeRef.current = flowMode;
      setRequestFlowMode(flowMode);
      setBookedScheduledAt(scheduled ? slotIso : null);
      setBookingConfirmed(false);
      setProvider({
        id: selectedProviderService.provider.id,
        name: selectedProviderService.provider.name,
        avatarUrl: selectedProviderService.provider.avatarUrl ?? null,
        rating: selectedProviderService.provider.ratingAverage,
        etaMinutes: 0,
      });
      setSelectedProviderService(null);
      setScreen(scheduled ? "booked" : "waiting");
      persistActiveRequest({
        requestId: data.id,
        screen: scheduled ? "booked" : "waiting",
        mode: flowMode,
        scheduledAt: scheduled ? slotIso : null,
        bookingConfirmed: false,
        serviceName: serviceLabel,
        servicePrice: amount,
        providerName: selectedProviderService.provider.name,
        providerId: selectedProviderService.provider.id,
        serviceId: selectedProviderService.service.id,
        location,
        paymentMethod: "CASH",
        paymentStatus: "none",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Greška pri slanju zahteva.");
    } finally {
      setLoading(false);
    }
  }

  async function declineAsHelper(id: string) {
    if (!helperProfile) return;
    setHelperBusyId(id);
    try {
      const response = await fetch(`${API_URL}/api/v1/requests/${id}/decline`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ providerId: helperProfile.id }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setOpenRequests((list) => list.filter((item) => item.id !== id));
      toast.success("Zahtev je odbijen.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Odbijanje zahteva nije uspelo.");
    } finally {
      setHelperBusyId(null);
    }
  }

  async function cancelRequest() {
    if (!requestId) {
      resetDriver();
      setScreen("home");
      return;
    }
    if (screen === "tracking" && ["EN_ROUTE", "ON_SITE"].includes(tracking?.status ?? "")) {
      toast.error("Otkaz više nije moguć — majstor je već krenuo.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/cancel`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error(await readError(res));
      resetDriver();
      setScreen("home");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Otkazivanje nije uspelo. Zahtev je možda već u toku.");
    } finally {
      setLoading(false);
    }
  }

  function applyProviderRatingToUi(nextAverage: number, nextCount: number) {
    setSelectedProviderService((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        provider: {
          ...prev.provider,
          ratingAverage: nextAverage,
          ratingCount: nextCount,
        },
      };
    });
    setProvider((prev) => (prev ? { ...prev, rating: nextAverage } : prev));
    if (helperProfile && selectedProviderService?.provider.id === helperProfile.id) {
      persistHelper({
        ...helperProfile,
        ratingAverage: nextAverage,
        ratingCount: nextCount,
      });
    }
    void refreshProviderCatalog(category || undefined);
    if (helperProfileRef.current) void refreshHelperProfile();
  }

  async function submitCompletedRating() {
    if (!requestId) return;
    if (rating < 1 || rating > 5) {
      toast.error("Izaberite ocenu od 1 do 5.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/rate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ rating, comment: "" }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as {
        ratingSaved?: boolean;
        ratingAverage?: number | null;
        ratingCount?: number | null;
      };
      if (!data.ratingSaved) {
        throw new Error("Ocena nije sačuvana.");
      }
      setRatingPersisted(true);
      applyProviderRatingToUi(
        typeof data.ratingAverage === "number" ? data.ratingAverage : rating,
        typeof data.ratingCount === "number" ? data.ratingCount : 1
      );
      toast.success(`Ocena ${rating}/5 je sačuvana.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ocena nije sačuvana.");
    } finally {
      setLoading(false);
    }
  }

  async function completeRequest() {
    if (!requestId || !completionPin) return;
    if (rating < 1 || rating > 5) {
      toast.error("Izaberite ocenu od 1 do 5 pre potvrde završetka.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ pin: completionPin, rating, comment: "" }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as {
        capturedAmount?: number;
        ratingSaved?: boolean;
        ratingAverage?: number | null;
        ratingCount?: number | null;
        ratingError?: string | null;
      };
      setCompletedAmount(data.capturedAmount ?? selectedProviderService?.service.priceRsd ?? completedAmount);
      setPaymentStatus("none");
      setScreen("complete");
      persistActiveRequest({
        requestId,
        screen: "complete",
        paymentMethod: "CASH",
        paymentStatus: "none",
        completionPin,
      });
      if (helperProfileRef.current) void refreshWallet(helperProfileRef.current.id);

      if (data.ratingSaved) {
        setRatingPersisted(true);
        applyProviderRatingToUi(
          typeof data.ratingAverage === "number" ? data.ratingAverage : rating,
          typeof data.ratingCount === "number" ? data.ratingCount : 1
        );
        toast.success(`Usluga završena. Ocena ${rating}/5 je sačuvana.`);
      } else {
        setRatingPersisted(false);
        toast.error(
          data.ratingError
            ? `Usluga je završena, ali ocena nije sačuvana: ${data.ratingError}`
            : "Usluga je završena, ali ocena nije sačuvana. Pošaljite je sa završnog ekrana."
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Greška pri završetku.");
    } finally {
      setLoading(false);
    }
  }

  function persistHelper(profile: HelperProfile) {
    setHelperProfile(profile);
    setProfileName(profile.name);
    setProfileBio(profile.bio ?? "");
    setProfileServiceArea(profile.serviceArea ?? "");
    setProfileRadius(profile.serviceRadiusKm);
    setProfileCategories(profile.acceptedCategories);
    const jobs = catalogJobsRef.current.length ? catalogJobsRef.current : catalogJobs;
    const verticalsFromSkills = Array.from(new Set(
      jobs
        .filter((job) => profile.acceptedCategories.includes(job.code))
        .map((job) => job.verticalCode)
    ));
    setProfileVerticalCodes(verticalsFromSkills);
  }

  async function restoreHelperSession() {
    const onHelperRoute = route !== "home" && route !== "about" && route !== "cookies";
    try {
      const profileResponse = await fetch(`${API_URL}/api/v1/providers/me`, {
        credentials: "include",
      });
      if (!profileResponse.ok) throw new Error("Sesija je istekla.");
      const profile = await profileResponse.json() as HelperProfile;
      persistHelper(profile);
      setHelperOnline(profile.workStatus === "ONLINE_AVAILABLE");
      await Promise.all([
        refreshHelperRequests(),
        refreshProviderServices(),
        refreshWallet(profile.id),
        refreshSubscription(),
      ]);
      if (profile.workStatus === "ONLINE_AVAILABLE") {
        void ensureNotificationPermission();
        void registerHelperPushSubscription();
      }
      if (route === "home") {
        navigate(profile.acceptedCategories.length === 0 ? "/dashboard/profile" : "/dashboard", { replace: true });
        return;
      }
      if (onHelperRoute && route !== "login") {
        setHelperScreen("dashboard");
      }
    } catch {
      setHelperProfile(null);
      setHelperScreen("auth");
      if (route !== "home" && route !== "about" && route !== "cookies" && route !== "login") {
        navigate("/login", { replace: true });
      }
    }
  }

  async function refreshSubscription() {
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/me/subscription`, { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json() as {
        plan?: "FREE_CREDITS" | "PRO_MONTHLY" | "ZONE_PARTNER";
        activeTo?: string | null;
        acceptedThisMonth?: number;
        limit?: number | null;
      };
      if (data.plan) setSubscriptionPlan(data.plan);
      setSubscriptionActiveTo(data.activeTo ?? null);
      if (typeof data.acceptedThisMonth === "number") {
        setSubscriptionUsage({ acceptedThisMonth: data.acceptedThisMonth, limit: data.limit ?? null });
      }
    } catch {
      // keep current
    }
  }

  async function refreshHelperProfile() {
    try {
      const response = await fetch(`${API_URL}/api/v1/providers/me`, {
        credentials: "include",
      });
      if (!response.ok) return;
      const profile = await response.json() as HelperProfile;
      persistHelper(profile);
      setHelperOnline(profile.workStatus === "ONLINE_AVAILABLE");
    } catch {
      // Keep the current dashboard state when a refresh fails.
    }
  }

  async function refreshHelperRequests() {
    const response = await fetch(`${API_URL}/api/v1/providers/me/requests`, {
      credentials: "include",
    });
    if (!response.ok) return;
    const data = await response.json() as { requests: HelperRequest[] };
    setHelperRequests(data.requests);
  }

  async function refreshProviderSlots(providerId: string) {
    setSlotsBusy(true);
    try {
      const from = new Date();
      const to = addDays(from, 14);
      const response = await fetch(
        `${API_URL}/api/v1/providers/${providerId}/availability?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
      );
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as { slots: string[] };
      setAvailableSlots(data.slots);
      setSelectedSlot((current) => (current && data.slots.includes(current) ? current : null));
    } catch (error) {
      setAvailableSlots([]);
      setSelectedSlot(null);
      toast.error(error instanceof Error ? error.message : "Slotovi nisu dostupni.");
    } finally {
      setSlotsBusy(false);
    }
  }

  async function refreshHelperCalendar(weekStart = calendarWeekStart) {
    setCalendarBusy(true);
    try {
      const from = weekStart;
      const to = addDays(weekStart, 7);
      const response = await fetch(
        `${API_URL}/api/v1/providers/me/calendar?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
        { credentials: "include" }
      );
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as { appointments: CalendarAppointment[] };
      setCalendarAppointments(data.appointments);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kalendar nije učitan.");
    } finally {
      setCalendarBusy(false);
    }
  }

  async function refreshHelperAvailability() {
    try {
      const response = await fetch(`${API_URL}/api/v1/providers/me/availability`, {
        credentials: "include",
      });
      if (!response.ok) return;
      const data = await response.json() as {
        windows: AvailabilityWindowView[];
        isDefault: boolean;
      };
      setAvailabilityWindows(data.windows);
      setAvailabilityDefault(data.isDefault);
    } catch {
      // Keep local defaults when refresh fails.
    }
  }

  async function saveHelperAvailability() {
    setAvailabilityBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/providers/me/availability`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ windows: availabilityWindows }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as {
        windows: AvailabilityWindowView[];
        isDefault: boolean;
      };
      setAvailabilityWindows(data.windows);
      setAvailabilityDefault(data.isDefault);
      setHoursOpen(false);
      toast.success("Radno vreme je sačuvano.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Čuvanje radnog vremena nije uspelo.");
    } finally {
      setAvailabilityBusy(false);
    }
  }

  async function rescheduleAppointment(requestId: string) {
    if (!rescheduleValue) return;
    setHelperBusyId(requestId);
    try {
      const scheduledAt = new Date(rescheduleValue);
      if (Number.isNaN(scheduledAt.getTime())) {
        throw new Error("Neispravan termin");
      }
      const response = await fetch(`${API_URL}/api/v1/requests/${requestId}/schedule`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ scheduledAt: scheduledAt.toISOString() }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setRescheduleId(null);
      setRescheduleValue("");
      await refreshHelperCalendar();
      await refreshHelperRequests();
      toast.success("Termin je pomeren.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pomeranje termina nije uspelo.");
    } finally {
      setHelperBusyId(null);
    }
  }

  async function syncProfileCategoriesFromServices(services: ProviderService[]) {
    const codesFromServices = services
      .filter((service) => service.active)
      .map((service) => categoryFromServiceName(catalogJobs, service.name)?.code)
      .filter((code): code is string => Boolean(code));
    if (codesFromServices.length === 0) return;

    let currentCategories = helperProfileRef.current?.acceptedCategories ?? [];
    try {
      const meResponse = await fetch(`${API_URL}/api/v1/providers/me`, { credentials: "include" });
      if (meResponse.ok) {
        const me = await meResponse.json() as HelperProfile;
        currentCategories = me.acceptedCategories ?? currentCategories;
      }
    } catch {
      // Keep local categories if profile refresh fails.
    }

    const missing = codesFromServices.filter((code) => !currentCategories.includes(code));
    if (missing.length === 0) return;

    const merged = Array.from(new Set([...currentCategories, ...codesFromServices]));
    const response = await fetch(`${API_URL}/api/v1/providers/me`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ categories: merged }),
    });
    if (!response.ok) return;
    const updated = await response.json() as HelperProfile;
    persistHelper(updated);
  }

  async function refreshProviderServices() {
    const response = await fetch(`${API_URL}/api/v1/providers/me/services`, {
      credentials: "include",
    });
    if (!response.ok) return;
    const data = await response.json() as { services: ProviderService[] };
    setProviderServices(data.services);
    await syncProfileCategoriesFromServices(data.services);
  }

  async function refreshWallet(providerId?: string) {
    const id = providerId ?? helperProfile?.id;
    if (!id) return;
    try {
      const response = await fetch(`${API_URL}/api/v1/wallet/${id}`, {
        credentials: "include",
      });
      if (!response.ok) return;
      const data = await response.json() as WalletView;
      setWallet({
        availableCredits: data.availableCredits,
        reservedCredits: data.reservedCredits,
      });
      const ledgerResponse = await fetch(`${API_URL}/api/v1/wallet/${id}/ledger`, {
        credentials: "include",
      });
      if (ledgerResponse.ok) {
        const ledgerData = await ledgerResponse.json() as { entries?: WalletLedgerEntry[] };
        const entries = ledgerData.entries ?? [];
        setWalletLedger(entries.slice(-5).reverse());
      }
    } catch {
      // Keep last known wallet snapshot.
    }
  }

  function openTopupSim() {
    setTopupStep("pay");
    setTopupAmount(5000);
    setTopupCustomAmount("");
    setTopupSimMethod("CARD");
    setTopupCardNumber("");
    setTopupCardExpiry("");
    setTopupCardCvc("");
    setTopupBusy(false);
    setTopupOpen(true);
  }

  function closeTopupSim() {
    if (topupBusy) return;
    setTopupOpen(false);
  }

  function resolvedTopupAmount(): number {
    if (topupCustomAmount.trim()) {
      const parsed = Number(topupCustomAmount.replace(/\s/g, "").replace(",", "."));
      return Number.isFinite(parsed) ? Math.round(parsed) : 0;
    }
    return topupAmount;
  }

  async function confirmTopupSimulation() {
    if (!helperProfile) return;
    const amount = resolvedTopupAmount();
    if (!Number.isFinite(amount) || amount < 500 || amount > 100_000) {
      toast.error("Unesite iznos između 500 i 100.000 RSD.");
      return;
    }
    if (topupSimMethod === "CARD") {
      const digits = topupCardNumber.replace(/\D/g, "");
      if (digits.length < 12 || topupCardExpiry.trim().length < 4 || topupCardCvc.trim().length < 3) {
        toast.error("Unesite podatke kartice (simulacija).");
        return;
      }
    }

    setTopupBusy(true);
    setTopupStep("processing");
    await new Promise((resolve) => window.setTimeout(resolve, 1400));
    try {
      const response = await fetch(`${API_URL}/api/v1/wallet/me/topup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          amountRsd: amount,
          method: topupSimMethod,
          idempotencyKey: `topup-${helperProfile.id}-${Date.now()}`,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      await refreshWallet(helperProfile.id);
      setTopupStep("success");
      toast.success(`Novčanik dopunjen: +${amount.toLocaleString(APP_LOCALE)} RSD`);
    } catch (error) {
      setTopupStep("details");
      toast.error(error instanceof Error ? error.message : "Simulacija dopune nije uspela.");
    } finally {
      setTopupBusy(false);
    }
  }

  async function updateServicePrice(service: ProviderService, nextPrice: number) {
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
      toast.error("Unesite ispravnu cenu usluge.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/providers/me/services/${service.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ priceRsd: nextPrice }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setEditingServiceId(null);
      setEditingServicePrice("");
      await refreshProviderServices();
      toast.success(`Cena za „${service.name}“ je ažurirana.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Izmena cene nije uspela.");
    } finally {
      setLoading(false);
    }
  }

  async function registerHelper() {
    const nextErrors = {
      name: nameFieldError(regName),
      phone: phoneFieldError(regPhone),
      password: passwordFieldError(regPassword),
    };
    setAuthErrors(nextErrors);
    if (nextErrors.name || nextErrors.phone || nextErrors.password) {
      toast.error("Proverite polja u formi.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: regName.trim(),
          phone: regPhone.trim(),
          type: "ROADSIDE_HELPER",
          latitude: location.latitude,
          longitude: location.longitude,
          serviceRadiusKm: regRadius,
          password: regPassword,
        }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as {
        id: string;
        welcomeBonusRsd?: number;
        message?: string;
        workStatus?: HelperProfile["workStatus"];
      } & HelperProfile;
      persistHelper(data);
      setHelperScreen("dashboard");
      setHelperOnline(false);
      await Promise.all([
        refreshHelperRequests(),
        refreshProviderServices(),
        refreshWallet(data.id),
      ]);
      setOnboardingDone(false);
      try {
        localStorage.removeItem(ONBOARDING_DONE_KEY);
      } catch {
        // Ignore storage failures.
      }
      toast.success(
        (data.welcomeBonusRsd ?? 0) > 0
          ? `Nalog je kreiran. Welcome bonus: ${data.welcomeBonusRsd!.toLocaleString(APP_LOCALE)} RSD.`
          : (data.message ?? "Nalog je kreiran. Hajde da završimo podešavanje.")
      );
      navigate("/dashboard");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Registracija nije uspela.");
    } finally {
      setLoading(false);
    }
  }

  async function loginHelper() {
    const nextErrors = {
      phone: phoneFieldError(loginPhone),
      password: passwordFieldError(loginPassword),
    };
    setAuthErrors(nextErrors);
    if (nextErrors.phone || nextErrors.password) {
      toast.error("Proverite telefon i lozinku.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: loginPhone.trim(), password: loginPassword }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      persistHelper(data.provider);
      setHelperScreen("dashboard");
      setHelperOnline(data.provider.workStatus === "ONLINE_AVAILABLE");
      await Promise.all([
        refreshHelperRequests(),
        refreshProviderServices(),
        refreshWallet(data.provider.id),
      ]);
      if (data.provider.workStatus === "ONLINE_AVAILABLE") {
        void ensureNotificationPermission();
        void registerHelperPushSubscription();
      }
      toast.success("Uspešna prijava.");
      navigate(data.provider.acceptedCategories?.length ? "/dashboard" : "/dashboard/profile");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Prijava nije uspela.");
    } finally {
      setLoading(false);
    }
  }

  async function saveHelperProfile() {
    if (profileVerticalCodes.length === 0) {
      toast.error("Izaberite bar jednu delatnost na profilu.");
      return;
    }
    if (profileCategories.length === 0) {
      toast.error("Izaberite bar jedan posao na profilu.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: profileName.trim(),
          bio: profileBio.trim(),
          serviceArea: profileServiceArea.trim(),
          serviceRadiusKm: profileRadius,
          verticalCodes: profileVerticalCodes,
          categories: profileCategories,
        }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const profile = await res.json() as HelperProfile;
      persistHelper(profile);
      await refreshWallet(profile.id);
      toast.success("Profil je sačuvan.");
      const hasActiveService = providerServices.some((item) => item.active);
      navigate(hasActiveService ? "/dashboard" : "/dashboard/services");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Čuvanje profila nije uspelo.");
    } finally {
      setLoading(false);
    }
  }

  async function uploadHelperAvatar(file: File) {
    if (!helperProfile) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Izaberite sliku (JPG, PNG ili WebP).");
      return;
    }
    setLoading(true);
    try {
      const avatarUrl = await compressAvatarToJpeg(file);
      if (avatarUrl.length > 480_000) {
        throw new Error("Slika je prevelika. Probajte manju fotografiju.");
      }
      const res = await fetch(`${API_URL}/api/v1/providers/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ avatarUrl }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const profile = await res.json() as HelperProfile;
      persistHelper({ ...profile, avatarUrl: profile.avatarUrl ?? avatarUrl });
      toast.success("Profilna slika je sačuvana.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload slike nije uspeo.");
    } finally {
      setLoading(false);
    }
  }

  async function removeHelperAvatar() {
    if (!helperProfile?.avatarUrl) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ avatarUrl: null }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const profile = await res.json() as HelperProfile;
      persistHelper(profile);
      toast.success("Profilna slika je uklonjena.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Uklanjanje slike nije uspelo.");
    } finally {
      setLoading(false);
    }
  }

  async function decideQuoteRevision(decision: "accept" | "decline") {
    if (!requestId) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${requestId}/quote-revision/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ decision }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as {
        quoteAmount?: number;
        status?: string;
        completionPin?: string | null;
      };
      if (decision === "accept" && typeof data.quoteAmount === "number") {
        setCompletedAmount(data.quoteAmount);
        setQuoteProposal(null);
        toast.success("Korekcija prihvaćena.");
      } else {
        setQuoteProposal(null);
        toast.success("Korekcija odbijena. Čekamo prihvatanje ili novi predlog.");
      }
      // request.accepted socket prebacuje ekran posle potvrde korekcije
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Odluka o korekciji nije sačuvana.");
    } finally {
      setLoading(false);
    }
  }

  async function proposeQuoteRevision(requestItemId: string, currentAmount?: number) {
    const amount = typeof proposeAmount === "number" ? proposeAmount : Number(String(proposeAmount).replace(",", "."));
    const reason = proposeReason.trim();
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Unesite novi iznos.");
      return;
    }
    if (currentAmount != null && amount <= currentAmount) {
      toast.error(`Novi iznos mora biti veći od ${currentAmount.toLocaleString(APP_LOCALE)} RSD.`);
      return;
    }
    if (!reason) {
      toast.error("Unesite razlog korekcije.");
      return;
    }
    setHelperBusyId(requestItemId);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${requestItemId}/quote-revision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ proposedAmount: amount, reason }),
      });
      if (!res.ok) throw new Error(await readError(res));
      setProposeAmount("");
      setProposeReason("");
      setHelperCustomerPhones((prev) => {
        const next = { ...prev };
        delete next[requestItemId];
        return next;
      });
      await refreshHelperRequests();
      await refreshOpenRequests();
      toast.success("Korekcija poslata klijentu. Kontakt se otključava posle potvrde.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Slanje korekcije nije uspelo.");
    } finally {
      setHelperBusyId(null);
    }
  }

  async function saveSubscriptionPlan(
    plan: "FREE_CREDITS" | "PRO_MONTHLY" | "ZONE_PARTNER",
    paymentMethod?: "CARD" | "IPS" | "BANK_TRANSFER"
  ): Promise<boolean> {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/providers/me/subscription`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(paymentMethod ? { plan, paymentMethod } : { plan }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json() as { plan: typeof plan; activeTo?: string | null };
      setSubscriptionPlan(data.plan);
      setSubscriptionActiveTo(data.activeTo ?? null);
      if (helperProfile) await refreshWallet(helperProfile.id);
      toast.success(
        plan === "FREE_CREDITS"
          ? "Plan: besplatni krediti."
          : plan === "PRO_MONTHLY"
            ? "PRO mesečni plan aktiviran (bonus krediti + bolji rang)."
            : "Zone partner plan aktiviran (bonus krediti + prioritet u zoni)."
      );
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Aktivacija plana nije uspela.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function addProviderService() {
      const selectedService = catalogJobs.find((item) => item.value === serviceCategory);
      const priceValue = typeof servicePrice === "number" ? servicePrice : Number(servicePrice);
      const priceToValue = typeof servicePriceTo === "number" ? servicePriceTo : Number(servicePriceTo);
      if (!selectedService || !serviceDescription.trim() || !Number.isFinite(priceValue) || priceValue <= 0) return;
      if (servicePricingModel === "RANGE" && (!Number.isFinite(priceToValue) || priceToValue < priceValue)) {
        toast.error("Za raspon unesite gornju cenu ≥ donje.");
        return;
      }
      const alreadyOffered = providerServices.some((service) => {
        if (!service.active) return false;
        return categoryFromServiceName(catalogJobs, service.name)?.code === selectedService.code;
      });
      if (alreadyOffered) {
        toast.error(`Već imate aktivnu uslugu za „${selectedService.label}“. Izmenite postojeću ili je deaktivirajte.`);
        return;
      }
      if (!profileCategories.includes(selectedService.code) && !(helperProfile?.acceptedCategories.includes(selectedService.code))) {
        toast.error(`Prvo označite veštinu „${selectedService.label}“ na profilu, pa objavite uslugu sa cenom.`);
        return;
      }
      setLoading(true);
      try {
        const response = await fetch(`${API_URL}/api/v1/providers/me/services`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            name: selectedService.label,
            description: serviceDescription.trim(),
            priceRsd: priceValue,
            priceToRsd: servicePricingModel === "RANGE" ? priceToValue : undefined,
            pricingModel: servicePricingModel,
            includesNote: serviceIncludesNote.trim() || undefined,
            excludesNote: serviceExcludesNote.trim() || undefined,
            jobTypeCode: selectedService.code,
          }),
        });
        if (!response.ok) throw new Error(await readError(response));
        setServiceCategory("");
        setServiceDescription("");
        setServicePrice("");
        setServicePriceTo("");
        setServicePricingModel("FIXED");
        setServiceIncludesNote("");
        setServiceExcludesNote("");
        await refreshProviderServices();
        toast.success(`Usluga „${selectedService.label}“ je objavljena.`);
        if (providerServices.filter((item) => item.active).length === 0) {
          navigate("/dashboard");
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Dodavanje usluge nije uspelo.");
      } finally {
        setLoading(false);
      }
  }

  async function toggleProviderService(service: ProviderService) {
      try {
        const response = await fetch(`${API_URL}/api/v1/providers/me/services/${service.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ active: !service.active }),
        });
        if (!response.ok) throw new Error(await readError(response));
        await refreshProviderServices();
        toast.success(service.active ? `„${service.name}“ je deaktivirana.` : `„${service.name}“ je aktivirana.`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Promena usluge nije uspela.");
      }
  }

  async function deleteProviderService(serviceId: string) {
      try {
        const response = await fetch(`${API_URL}/api/v1/providers/me/services/${serviceId}`, {
          method: "DELETE",
          credentials: "include",
        });
        if (!response.ok) throw new Error(await readError(response));
        await refreshProviderServices();
        toast.success("Usluga je obrisana.");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Brisanje usluge nije uspelo.");
    }
  }

  async function toggleHelperOnline() {
    if (!helperProfile) return;
    if (!["OFFLINE", "ONLINE_AVAILABLE"].includes(helperProfile.workStatus)) return;
    const next = helperOnline ? "OFFLINE" : "ONLINE_AVAILABLE";

    if (next === "ONLINE_AVAILABLE" && helperProfile.acceptedCategories.length === 0) {
      toast.error("Prvo dopunite profil sa bar jednom veštinom.");
      navigate("/dashboard/profile");
      return;
    }

    if (next === "ONLINE_AVAILABLE") {
      await fetch(`${API_URL}/api/v1/providers/${helperProfile.id}/location`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(location),
      });
    }

    const res = await fetch(`${API_URL}/api/v1/providers/${helperProfile.id}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      if (res.status === 404) {
        logoutHelper();
        toast.error("Sačuvani nalog više ne postoji na serveru (npr. posle restarta). Registrujte se ponovo.");
        return;
      }
      toast.error(await readError(res));
      return;
    }
    const updated = await res.json();
    const profile = {
      ...helperProfile,
      workStatus: updated.workStatus,
      verificationStatus: updated.verificationStatus ?? helperProfile.verificationStatus,
    };
    persistHelper(profile);
    setHelperOnline(next === "ONLINE_AVAILABLE");
    if (next === "ONLINE_AVAILABLE") {
      finishOnboarding();
      void ensureNotificationPermission();
      void registerHelperPushSubscription();
      void refreshOpenRequests();
    }
    toast.success(next === "ONLINE_AVAILABLE" ? "Sada ste dostupni za nove zahteve." : "Status: nedostupan.");
  }

  async function acceptAsHelper(id: string) {
    if (!helperProfile) return;
    const offered = openRequests.find((item) => item.id === id);
    setHelperBusyId(id);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${id}/accept`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ providerId: helperProfile.id }),
      });
      if (!res.ok) {
        const message = await readError(res);
        if (res.status === 402) {
          toast.error(message);
          await refreshWallet(helperProfile.id);
          setDashboardTab("profile");
          navigate("/dashboard/profile");
          return;
        }
        throw new Error(message);
      }
      const accepted = await res.json() as {
        mode?: RequestFlowMode;
        scheduledAt?: string | null;
        trackingEnabled?: boolean;
      };
      const isScheduled =
        accepted.trackingEnabled === false
        || accepted.mode === "scheduled"
        || Boolean(accepted.scheduledAt)
        || Boolean(offered?.scheduledAt);
      setOpenRequests((list) => list.filter((item) => item.id !== id));
      await refreshHelperRequests();
      await refreshWallet(helperProfile.id);

      if (isScheduled) {
        toast.success("Termin je potvrđen. Klijent vidi potvrdu bez live praćenja.");
        void refreshHelperCalendar();
        navigate("/dashboard/calendar");
        return;
      }

      persistHelper({ ...helperProfile, workStatus: "EN_ROUTE" });
      setHelperOnline(false);

      const publish = (coords: { latitude: number; longitude: number; heading?: number | null }) => {
        socketRef.current?.emit("tracking.location", {
          requestId: id,
          latitude: coords.latitude,
          longitude: coords.longitude,
          heading: coords.heading ?? undefined,
        });
        void fetch(`${API_URL}/api/v1/providers/${helperProfile.id}/location`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            latitude: coords.latitude,
            longitude: coords.longitude,
          }),
        }).catch(() => undefined);
      };

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => publish(pos.coords),
          () => publish(location),
          { enableHighAccuracy: true, timeout: 8000 }
        );
      } else {
        publish(location);
      }

      await fetch(`${API_URL}/api/v1/requests/${id}/en-route`, {
        method: "POST",
        credentials: "include",
      }).catch(() => undefined);
      toast.success("Zahtev je prihvaćen. Lokacija se šalje vozaču uživo.");
      navigate("/dashboard/requests");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Prihvatanje nije uspelo.");
    } finally {
      setHelperBusyId(null);
    }
  }

  async function selfCompleteRequest(id: string) {
    if (!helperProfile) return;
    const item = helperRequests.find((entry) => entry.id === id);
    const scheduled = Boolean(item?.scheduledAt);
    let pin: string | null = null;
    if (!scheduled) {
      pin = window.prompt("Unesite PIN završetka koji vidi korisnik:");
      if (!pin) return;
    }
    setHelperBusyId(id);
    try {
      const res = await fetch(`${API_URL}/api/v1/requests/${id}/provider-complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(scheduled ? {} : { pin }),
      });
      if (!res.ok) throw new Error(await readError(res));
      persistHelper({ ...helperProfile, workStatus: "ONLINE_AVAILABLE" });
      setHelperOnline(true);
      await refreshHelperRequests();
      await refreshHelperProfile();
      toast.success(
        scheduled
          ? "Termin je završen. Ponovo ste dostupni."
          : "Posao je označen kao završen. Ponovo ste dostupni."
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Završetak nije uspeo.");
    } finally {
      setHelperBusyId(null);
    }
  }

  async function logoutHelper() {
    await fetch(`${API_URL}/api/v1/providers/session`, {
      method: "DELETE",
      credentials: "include",
    }).catch(() => undefined);
    setHelperProfile(null);
    setHelperOnline(false);
    setHelperScreen("auth");
    setOpenRequests([]);
    setHelperRequests([]);
    setWallet(null);
    navigate("/login", { replace: true });
  }

  const selected = homeJobsAll.find((item) => item.value === category || item.code === category);
  const qualifiedProviders = selected
    ? providerCatalog
      .map((item) => {
        const hasSkill = item.provider.acceptedCategories.includes(selected.code);
        const service = pickOfferServiceForCategory(catalogJobs, item.services, selected.value);
        // Show only when majstor is qualified AND has a priced service for THIS category.
        if (!hasSkill || !service) return null;
        const distanceKm = item.provider.latitude != null && item.provider.longitude != null
          ? haversineKm(location.latitude, location.longitude, item.provider.latitude, item.provider.longitude)
          : null;
        return {
          provider: item.provider,
          service,
          distanceKm,
          etaMinutes: distanceKm != null ? etaFromDistanceKm(distanceKm) : null,
        };
      })
      .filter((item): item is SelectedProviderService & { distanceKm: number | null; etaMinutes: number | null } => item !== null)
      .sort((left, right) => {
        if (providerSort === "price") {
          return left.service.priceRsd - right.service.priceRsd;
        }
        if (providerSort === "rating") {
          const leftCount = left.provider.ratingCount ?? 0;
          const rightCount = right.provider.ratingCount ?? 0;
          if (leftCount <= 0 && rightCount <= 0) return 0;
          if (leftCount <= 0) return 1;
          if (rightCount <= 0) return -1;
          return right.provider.ratingAverage - left.provider.ratingAverage;
        }
        const leftDistance = left.distanceKm ?? Number.POSITIVE_INFINITY;
        const rightDistance = right.distanceKm ?? Number.POSITIVE_INFINITY;
        return leftDistance - rightDistance;
      })
    : [];

  const monthlyLimitReached =
    subscriptionPlan === "FREE_CREDITS"
    && subscriptionUsage?.limit != null
    && subscriptionUsage.acceptedThisMonth >= subscriptionUsage.limit;
  const inboxList = (monthlyLimitReached
    ? []
    : helperOnline
      ? openRequests
      : openRequests.filter((item) => Boolean(item.scheduledAt))
  ).filter((item) => {
    if (inboxKindFilter === "urgent") return !item.scheduledAt;
    if (inboxKindFilter === "scheduled") return Boolean(item.scheduledAt);
    return true;
  });
  const helperRequestsFiltered = helperRequests.filter((item) => {
    if (helperRequestStatusFilter === "active") {
      return !["COMPLETED", "CANCELLED"].includes(item.status);
    }
    if (helperRequestStatusFilter === "completed") return item.status === "COMPLETED";
    if (helperRequestStatusFilter === "cancelled") return item.status === "CANCELLED";
    return true;
  });
  const servicesFiltered = providerServices.filter((service) => {
    if (servicesActiveFilter === "active") return service.active;
    if (servicesActiveFilter === "inactive") return !service.active;
    return true;
  });
  const walletLedgerFiltered = walletLedger.filter((entry) =>
    walletLedgerTypeFilter === "all" || entry.entryType === walletLedgerTypeFilter
  );
  const providersSearchNeedle = providersSearch.trim().toLowerCase();
  const providersFiltered = providersSearchNeedle
    ? qualifiedProviders.filter(({ provider }) => {
      const name = provider.name.toLowerCase();
      const area = (provider.serviceArea ?? "").toLowerCase();
      const phone = (provider.phone ?? "").toLowerCase();
      return name.includes(providersSearchNeedle)
        || area.includes(providersSearchNeedle)
        || phone.includes(providersSearchNeedle);
    })
    : qualifiedProviders;

  const inboxPaged = paginateItems(inboxList, inboxPage);
  const helperRequestsPaged = paginateItems(helperRequestsFiltered, helperRequestsPage);
  const servicesPaged = paginateItems(servicesFiltered, servicesPage);
  const walletLedgerPaged = paginateItems(walletLedgerFiltered, walletLedgerPage);
  const providersPaged = paginateItems(providersFiltered, providersPage);

  const nowForStats = new Date();
  const helperStats = {
    active: helperRequests.filter((item) => !["COMPLETED", "CANCELLED"].includes(item.status)).length,
    completed: helperRequests.filter((item) => item.status === "COMPLETED").length,
    cancelled: helperRequests.filter((item) => item.status === "CANCELLED").length,
    thisMonth: helperRequests.filter((item) => {
      const created = new Date(item.createdAt);
      return created.getMonth() === nowForStats.getMonth()
        && created.getFullYear() === nowForStats.getFullYear();
    }).length,
  };

  const selectedOfferDistanceKm = selectedProviderService?.provider.latitude != null
    && selectedProviderService.provider.longitude != null
    ? haversineKm(
      location.latitude,
      location.longitude,
      selectedProviderService.provider.latitude,
      selectedProviderService.provider.longitude
    )
    : null;
  const selectedOfferEtaMinutes = selectedOfferDistanceKm != null
    ? etaFromDistanceKm(selectedOfferDistanceKm)
    : null;

  function goHome() {
    if (helperProfile && route !== "home") {
      navigate("/dashboard");
      return;
    }
    if (requestId && (screen === "waiting" || screen === "booked" || screen === "tracking" || screen === "complete")) {
      navigate("/");
      return;
    }
    navigate("/");
  }

  const activeServiceLabel = bookedServiceName || selected?.label || selectedProviderService?.service.name || "Usluga";
  const needsSkillsSetup = Boolean(helperProfile && helperProfile.acceptedCategories.length === 0);
  const needsHelperSetup = helperProfile
    ? providerServices.filter((item) => item.active).length === 0
    : false;
  const onboardingStep: 1 | 2 | 3 | null = !helperProfile
    ? null
    : needsSkillsSetup
      ? 1
      : needsHelperSetup
        ? 2
        : (!helperOnline && !onboardingDone)
          ? 3
          : null;
  const trackingTimelinePhase = timelinePhaseFromStatus(
    screen === "waiting" ? "MATCHING" : tracking?.status ?? "ASSIGNED"
  );

  function finishOnboarding() {
    saveOnboardingDone();
    setOnboardingDone(true);
  }
  const skillsMissingService = helperProfile
    ? helperProfile.acceptedCategories.filter((code) =>
      !providerServices.some((service) =>
        service.active && categoryFromServiceName(catalogJobs, service.name)?.code === code
      )
    )
    : [];
  const missingServiceLabels = skillsMissingService
    .map((code) => catalogJobs.find((item) => item.code === code)?.label ?? code)
    .filter(Boolean);
  const loggedInAsMaster = Boolean(helperProfile);
  const liveEta = tracking?.etaMinutes
    ?? (tracking
      ? etaFromDistanceKm(
          tracking.distanceKm
            ?? haversineKm(tracking.latitude, tracking.longitude, location.latitude, location.longitude),
          tracking.status
        )
      : provider?.etaMinutes);
  const liveDistanceKm = tracking?.distanceKm
    ?? (tracking
      ? Math.round(haversineKm(tracking.latitude, tracking.longitude, location.latitude, location.longitude) * 10) / 10
      : undefined);

  function closeMobileNav() {
    setMobileNavOpen(false);
  }

  const hasActiveCustomerRequest = Boolean(requestId && route === "home" && screen !== "home");
  const homeNavLabel = hasActiveCustomerRequest ? "Moj zahtev" : "Početna";
  const masterNavActive = route === "login" || (loggedInAsMaster && route !== "about" && route !== "cookies");
  const masterNavLabel = helperProfile ? "Radni prostor" : "Prijava";
  const showCustomerSession = Boolean(customerUser && !loggedInAsMaster);

  return (
    <div className={`app app--${mode}${mobileNavOpen ? " app--nav-open" : ""}`}>
      <header className="topbar">
        <div className="topbar__inner">
          <button className="brand" onClick={() => { closeMobileNav(); goHome(); }} aria-label="Krećem početna">
            <img className="brand-logo" src="/logo-main.webp" alt="" width={58} height={58} />
            <span className="brand__copy">
              <span className="brand__text">Krećem</span>
              <span className="brand__tagline">Lokalne usluge</span>
            </span>
          </button>

          <nav className="top-nav" aria-label="Glavna navigacija">
            {!loggedInAsMaster && (
              <button
                className={route === "home" ? "top-nav__link top-nav__link--active" : "top-nav__link"}
                onClick={goHome}
              >
                {homeNavLabel}
              </button>
            )}
            {!loggedInAsMaster && (
              <button
                className={route === "about" ? "top-nav__link top-nav__link--active" : "top-nav__link"}
                onClick={() => navigate("/about")}
              >
                O nama
              </button>
            )}
          </nav>

          <div className="topbar__end">
            <button
              type="button"
              className={masterNavActive ? "topbar-master topbar-master--icon topbar-master--active" : "topbar-master topbar-master--icon"}
              aria-label={helperProfile ? "Radni prostor" : "Prijava za majstore"}
              title={masterNavLabel}
              onClick={() => {
                closeMobileNav();
                navigate(helperProfile ? "/dashboard" : "/login");
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.8" />
                <path d="M5.2 19.4c1.2-3.3 3.6-4.9 6.8-4.9s5.6 1.6 6.8 4.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
            {showCustomerSession && customerUser && (
              <div className="topbar-session">
                <div className="topbar-session__chip" title={`Prijavljeni: ${customerUser.phone}`}>
                  <span className="topbar-session__dot" aria-hidden="true" />
                  <span className="topbar-session__meta">
                    <em>Prijavljeni</em>
                    <strong className="topbar-session__phone">{formatDisplayPhone(customerUser.phone)}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  className="topbar-logout topbar-logout--customer"
                  onClick={() => void logoutCustomer()}
                  aria-label="Odjava"
                  title="Odjava"
                >
                  <LogoutIcon />
                </button>
              </div>
            )}
            {loggedInAsMaster && (
              <button
                type="button"
                className="topbar-logout"
                onClick={() => {
                  closeMobileNav();
                  logoutHelper();
                }}
                aria-label="Odjava"
                title="Odjava"
              >
                <LogoutIcon />
              </button>
            )}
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
              className={mobileNavOpen ? "topbar-menu-btn topbar-menu-btn--open" : "topbar-menu-btn"}
              aria-label={mobileNavOpen ? "Zatvori meni" : "Otvori meni"}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-nav"
              onClick={() => setMobileNavOpen((open) => !open)}
            >
              <span />
              <span />
              <span />
            </button>
          </div>
        </div>
      </header>

      {mobileNavOpen && (
        <>
          <button
            type="button"
            className="top-nav-backdrop"
            aria-label="Zatvori meni"
            onClick={closeMobileNav}
          />
          <nav id="mobile-nav" className="top-nav-drawer anim-enter" aria-label="Mobilna navigacija">
            {!loggedInAsMaster && (
              <button
                className={route === "home" ? "top-nav__link top-nav__link--active" : "top-nav__link"}
                onClick={() => { closeMobileNav(); goHome(); }}
              >
                {homeNavLabel}
              </button>
            )}
            {!loggedInAsMaster && (
              <button
                className={route === "about" ? "top-nav__link top-nav__link--active" : "top-nav__link"}
                onClick={() => { closeMobileNav(); navigate("/about"); }}
              >
                O nama
              </button>
            )}
            <button
              className={masterNavActive ? "top-nav__link top-nav__link--active top-nav-drawer__master" : "top-nav__link top-nav-drawer__master"}
              aria-label={helperProfile ? "Radni prostor" : "Prijava za majstore"}
              onClick={() => { closeMobileNav(); navigate(helperProfile ? "/dashboard" : "/login"); }}
            >
              {masterNavLabel}
            </button>
            {showCustomerSession && customerUser && (
              <div className="top-nav-drawer__session">
                <div className="topbar-session__chip topbar-session__chip--drawer">
                  <span className="topbar-session__dot" aria-hidden="true" />
                  <span className="topbar-session__meta">
                    <em>Prijavljeni</em>
                    <strong className="topbar-session__phone">{formatDisplayPhone(customerUser.phone)}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    closeMobileNav();
                    void logoutCustomer();
                  }}
                  aria-label="Odjava"
                  title="Odjava"
                >
                  <LogoutIcon />
                </button>
              </div>
            )}
            <div className="top-nav-drawer__trust">
              <span className="trust-dot" />
              Dostupno 24/7
            </div>
          </nav>
        </>
      )}

      {route === "home" && mode === "driver" && screen === "home" && (
        <section className="home-hero home-hero--driver home-hero--catalog home-page anim-enter">
          <div className="home-hero__glow" aria-hidden="true" />
          <div className="hero-orb hero-orb--one" />
          <div className="hero-orb hero-orb--two" />
          <div className="home-layout">
            <header className="home-intro anim-enter anim-enter--delay-1">
              <div className="home-intro__copy">
                <p className="hero-kicker">Lokalne usluge u Srbiji</p>
                <h1>Mirna glava, <em>Usluga stiže</em></h1>
                <p className="hero-lead">
                  Izaberite uslugu, vidite majstore u okolini i pošaljite zahtev. Cena je poznata unapred.
                </p>
              </div>

              <div className="home-intro__side">
                <div className="home-availability">
                  <span className="trust-dot" aria-hidden="true" />
                  Dostupno 24/7
                </div>
              <div className="home-intro__tools">
                {!homeVertical && (
                  <div className="home-search-row home-intro__search">
                    <div className="home-search home-search--inline">
                      <label className="sr-only" htmlFor="home-service-search">Pretraga delatnosti</label>
                      <input
                        id="home-service-search"
                        value={homeSearch}
                        onChange={(event) => setHomeSearch(event.target.value)}
                        placeholder="Pretraži uslugu…"
                        autoComplete="off"
                      />
                      {homeSearch.trim() ? (
                        <button
                          type="button"
                          className="home-search-clear"
                          aria-label="Obriši pretragu"
                          onClick={() => setHomeSearch("")}
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="btn btn--primary home-search-go"
                      onClick={() => {
                        if (!homeSearch.trim()) return;
                        const first = filteredVerticals[0];
                        if (!first) return;
                        setHomeVerticalCode(first.code);
                        setHomeSearch("");
                        setCategory("");
                        setSelectedProviderService(null);
                      }}
                    >
                      Traži
                    </button>
                  </div>
                )}

                <div className="home-location">
                  <div className="quick-request__head home-location__head">
                    <div>
                      <span className="form-kicker">Vaša lokacija</span>
                      <strong>{locationLabel}</strong>
                    </div>
                    <span className={locationSource === "fallback" ? "location-badge location-badge--muted" : "location-badge"}>
                      {locationSource === "gps" ? "GPS" : locationSource === "manual" ? "Ručno uneto" : "Podrazumevano"}
                    </span>
                  </div>
                  <ManualLocationPicker
                    latitude={location.latitude}
                    longitude={location.longitude}
                    onSelect={(place) => {
                      manualLocationRef.current = true;
                      setLocation({ latitude: place.latitude, longitude: place.longitude });
                      setLocationSource("manual");
                      setLocationLabel(place.label);
                    }}
                  />
                  {locationSource === "fallback" && (
                    <div className="location-cta home-location__cta">
                      <div>
                        <strong>Uključite tačnu lokaciju</strong>
                        <p>Bez GPS-a udaljenosti i ETA mogu biti netačni.</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => void requestPreciseLocation()}
                        disabled={locationBusy}
                      >
                        {locationBusy ? "Tražim…" : "Uključi GPS"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
              </div>
            </header>

            <div className="quick-request quick-request--home anim-enter anim-enter--delay-2" id="request-panel">
              {!homeVertical && (
                <div className="home-catalog-body">
                  <p className="quick-request__title">Šta vam treba?</p>

                  {showVerticalSearchResults ? (
                    filteredVerticals.length === 0 ? (
                      <div className="empty-state empty-state--actions">
                        <p>Nema delatnosti za „{homeSearch.trim()}“.</p>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setHomeSearch("")}
                        >
                          Obriši pretragu
                        </button>
                      </div>
                    ) : (
                      <div className="home-result-list" role="list">
                        {filteredVerticals.map((vertical) => {
                          const tileHint = verticalTileHint(vertical, catalogJobs, homeSearch);
                          const jobCount = catalogJobs.filter((job) => job.verticalCode === vertical.code).length;
                          return (
                            <button
                              key={vertical.code}
                              type="button"
                              className="home-result-row"
                              role="listitem"
                              onClick={() => {
                                setHomeVerticalCode(vertical.code);
                                setHomeSearch("");
                                setCategory("");
                                setSelectedProviderService(null);
                              }}
                            >
                              <span className="home-result-row__icon">
                                <VerticalServiceIcon code={vertical.code} />
                              </span>
                              <span className="home-result-row__copy">
                                <strong>{vertical.label}</strong>
                                {tileHint ? <small>{tileHint}</small> : null}
                              </span>
                              {jobCount > 0 && <em className="home-result-row__count">{jobCount}</em>}
                              <span className="home-result-row__chevron" aria-hidden="true">›</span>
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    <div id="home-mega-menu" className="mega-menu" role="navigation" aria-label="Kategorije usluga">
                      <aside
                        className={homeDomainsOpen ? "mega-menu__domains mega-menu__domains--open" : "mega-menu__domains"}
                        aria-label="Glavne kategorije"
                      >
                        <p className="mega-menu__section-label">Glavne kategorije</p>
                        <button
                          type="button"
                          className={
                            activeMegaDomain.tone === "urgent"
                              ? "mega-menu__domains-toggle mega-menu__domains-toggle--urgent"
                              : "mega-menu__domains-toggle"
                          }
                          aria-expanded={homeDomainsOpen}
                          aria-controls="home-mega-domain-list"
                          onClick={() => setHomeDomainsOpen((open) => !open)}
                        >
                          <span className="mega-menu__domain-icon">
                            <MegaDomainIcon id={activeMegaDomain.id} />
                          </span>
                          <span className="mega-menu__domain-copy">
                            <strong>{activeMegaDomain.label}</strong>
                            <small>{activeMegaDomain.hint}</small>
                          </span>
                          <span className="mega-menu__domains-chevron" aria-hidden="true">
                            {homeDomainsOpen ? "▴" : "▾"}
                          </span>
                        </button>
                        <div id="home-mega-domain-list" className="mega-menu__domain-list" role="list">
                          {HOME_MEGA_DOMAINS.map((domain) => {
                            const active = homeMegaDomain === domain.id;
                            return (
                              <button
                                key={domain.id}
                                type="button"
                                role="listitem"
                                className={
                                  active
                                    ? domain.tone === "urgent"
                                      ? "mega-menu__domain mega-menu__domain--active mega-menu__domain--urgent"
                                      : "mega-menu__domain mega-menu__domain--active"
                                    : domain.tone === "urgent"
                                      ? "mega-menu__domain mega-menu__domain--urgent"
                                      : "mega-menu__domain"
                                }
                                onClick={() => {
                                  setHomeMegaDomain(domain.id);
                                  setHomeDomainsOpen(false);
                                }}
                              >
                                <span className="mega-menu__domain-icon">
                                  <MegaDomainIcon id={domain.id} />
                                </span>
                                <span className="mega-menu__domain-copy">
                                  <strong>{domain.label}</strong>
                                  <small>{domain.hint}</small>
                                </span>
                                {active && <span className="mega-menu__domain-arrow" aria-hidden="true">›</span>}
                              </button>
                            );
                          })}
                        </div>
                      </aside>
                      <div className="mega-menu__panel" aria-label={`${activeMegaDomain.label} — podkategorije`}>
                        <p className="mega-menu__section-label">{activeMegaDomain.label} — Podkategorije</p>
                        {visibleMegaVerticals.length === 0 ? (
                          <div className="empty-state empty-state--actions">
                            <p>Nema usluga u ovoj kategoriji.</p>
                          </div>
                        ) : (
                          <div className="mega-menu__grid" role="list">
                            {visibleMegaVerticals.map((vertical) => {
                              const jobCount = catalogJobs.filter((job) => job.verticalCode === vertical.code).length;
                              return (
                                <button
                                  key={vertical.code}
                                  type="button"
                                  className="mega-menu__card"
                                  role="listitem"
                                  onClick={() => {
                                    setHomeVerticalCode(vertical.code);
                                    setCategory("");
                                    setSelectedProviderService(null);
                                  }}
                                >
                                  <span className="mega-menu__card-icon">
                                    <VerticalServiceIcon code={vertical.code} />
                                  </span>
                                  <span className="mega-menu__card-copy">
                                    <strong>{vertical.label}</strong>
                                    {vertical.hint ? <small>{vertical.hint}</small> : null}
                                    {jobCount > 0 ? <em>{jobCount} usluga</em> : null}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {homeVertical && (
                <>
                  <div className="home-step-bar">
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => {
                        setHomeVerticalCode("");
                        setHomeSearch("");
                        setCategory("");
                        setSelectedProviderService(null);
                      }}
                    >
                      ← Sve delatnosti
                    </button>
                    <span className="home-step-bar__current">{homeVertical.label}</span>
                  </div>
                  <p className="quick-request__title">Koji posao vam treba?</p>
                  <label className="field home-search">
                    <span className="sr-only">Pretraga poslova</span>
                    <input
                      value={homeSearch}
                      onChange={(event) => setHomeSearch(event.target.value)}
                      placeholder={`Pretraži u „${homeVertical.label}“…`}
                      autoComplete="off"
                    />
                  </label>
                  {homeJobs.length === 0 ? (
                    <div className="empty-state empty-state--actions">
                      <p>
                        {homeJobsAll.length === 0
                          ? "Za ovu delatnost još nema poslova u katalogu."
                          : `Nema poslova za „${homeSearch.trim()}“.`}
                      </p>
                      <div className="empty-state__actions">
                        {homeSearch.trim() && (
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setHomeSearch("")}>
                            Obriši pretragu
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => {
                            setHomeVerticalCode("");
                            setHomeSearch("");
                            setCategory("");
                          }}
                        >
                          Druga delatnost
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="job-row-list stagger-in" role="list">
                      {homeJobs.map((item) => {
                        const active = category === item.value || category === item.code;
                        return (
                          <button
                            key={item.value}
                            type="button"
                            role="listitem"
                            className={active ? "job-row job-row--active" : "job-row"}
                            onClick={() => {
                              setCategory(item.value);
                              setSelectedProviderService(null);
                            }}
                          >
                            <span className="job-row__copy">
                              <strong>{item.label}</strong>
                              {item.hint ? <small>{item.hint}</small> : null}
                            </span>
                            <span className="job-row__mark" aria-hidden="true">{active ? "✓" : "›"}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {selected && (
                <div className="selected-job-summary anim-enter">
                  <div>
                    <span className="form-kicker">Izabrani posao</span>
                    <strong>{selected.label}</strong>
                    <small>
                      {qualifiedProviders.length === 0
                        ? "Nema dostupnih majstora"
                        : `${qualifiedProviders.length} ${qualifiedProviders.length === 1 ? "dostupan majstor" : "dostupnih majstora"}`}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => {
                      setCategory("");
                      setSelectedProviderService(null);
                    }}
                  >
                    Promeni
                  </button>
                </div>
              )}
              <p className="secure-note">Majstor mora da prihvati zahtev pre nego što krene ka vama.</p>
            </div>

            <section className="home-how anim-enter anim-enter--delay-2" aria-labelledby="home-how-title">
              <div className="home-how__head">
                <span className="form-kicker">Od zahteva do dolaska</span>
                <h2 id="home-how-title">Kako funkcioniše</h2>
                <p>Četiri koraka od izbora usluge do praćenja majstora na putu.</p>
              </div>
              <ol className="home-how__steps">
                <li>
                  <span className="home-how__n">1</span>
                  <div>
                    <strong>Izaberite uslugu</strong>
                    <span>Delatnost i konkretan posao</span>
                  </div>
                </li>
                <li>
                  <span className="home-how__n">2</span>
                  <div>
                    <strong>Izaberite majstora</strong>
                    <span>Cena i ocena unapred</span>
                  </div>
                </li>
                <li>
                  <span className="home-how__n">3</span>
                  <div>
                    <strong>Pošaljite zahtev</strong>
                    <span>Čekate potvrdu majstora</span>
                  </div>
                </li>
                <li>
                  <span className="home-how__n">4</span>
                  <div>
                    <strong>Pratite dolazak</strong>
                    <span>Mapa, ETA i status</span>
                  </div>
                </li>
              </ol>
            </section>
          </div>
        </section>
      )}

      {route === "home" && screen === "home" && selected && !selectedProviderService && (
        <div
          className="request-modal-backdrop"
          role="presentation"
          onClick={() => setCategory("")}
        >
          <div
            className="request-modal request-modal--providers anim-pop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="providers-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="providers-sheet__grab" aria-hidden="true" />
            <div className="request-modal__head request-modal__head--bar providers-sheet__head">
              <div>
                <span className="form-kicker">{homeVertical?.label || "Usluga"}</span>
                <h2 id="providers-modal-title">Dostupni majstori</h2>
                <p>
                  {selected.label}
                  {qualifiedProviders.length > 0 ? ` · ${qualifiedProviders.length} dostupno` : ""}
                </p>
              </div>
              <button
                type="button"
                className="icon-button request-modal__close"
                aria-label="Zatvori listu majstora"
                onClick={() => setCategory("")}
              >
                ×
              </button>
            </div>

            {qualifiedProviders.length > 1 && (
              <div className="provider-sort provider-sort--sheet" role="group" aria-label="Sortiranje majstora">
                {([
                  ["distance", "Najbliži"],
                  ["price", "Najjeftiniji"],
                  ["rating", "Najbolje ocenjeni"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={providerSort === value ? "provider-sort__btn provider-sort__btn--active" : "provider-sort__btn"}
                    onClick={() => setProviderSort(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {qualifiedProviders.length > 0 && (
              <label className="list-search">
                <span className="sr-only">Pretraži majstore</span>
                <input
                  type="search"
                  value={providersSearch}
                  onChange={(event) => setProvidersSearch(event.target.value)}
                  placeholder="Pretraži ime, oblast…"
                />
              </label>
            )}

            <div className="providers-sheet__list">
              {qualifiedProviders.length === 0 ? (
                <div className="empty-state empty-state--actions">
                  <p>Trenutno nema dostupnih majstora za ovaj posao.</p>
                  <div className="empty-state__actions">
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        setCategory("");
                        setSelectedProviderService(null);
                      }}
                    >
                      Drugi posao
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        setHomeVerticalCode("");
                        setHomeSearch("");
                        setCategory("");
                        setSelectedProviderService(null);
                      }}
                    >
                      Druga delatnost
                    </button>
                    {locationSource !== "gps" && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => void requestPreciseLocation()}
                        disabled={locationBusy}
                      >
                        {locationBusy ? "Tražim…" : "Uključi GPS"}
                      </button>
                    )}
                  </div>
                </div>
              ) : providersFiltered.length === 0 ? (
                <div className="empty-state empty-state--premium">
                  <strong>Nema rezultata</strong>
                  <p>Nijedan majstor ne odgovara pretrazi „{providersSearch.trim()}“.</p>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setProvidersSearch("")}>
                    Obriši pretragu
                  </button>
                </div>
              ) : (
                <>
                  {providersPaged.items.map(({ provider, service, distanceKm, etaMinutes }) => (
                    <button
                      key={provider.id}
                      type="button"
                      className="provider-choice provider-choice--sheet"
                      onClick={() => setSelectedProviderService({ provider, service })}
                    >
                      <ProfileAvatar
                        name={provider.name}
                        avatarUrl={provider.avatarUrl}
                        className="provider-choice__avatar"
                      />
                      <span className="provider-choice__copy">
                        <strong>
                          {provider.name}
                          {provider.subscriptionPlan === "ZONE_PARTNER" && (
                            <span className="zone-partner-badge">Zone partner</span>
                          )}
                        </strong>
                        <small>
                          {providerRoleLabel(provider.type, provider.tier)}
                          {provider.serviceArea ? ` · ${provider.serviceArea}` : ""}
                          {distanceKm != null ? ` · ${formatDistanceKm(distanceKm)}` : ""}
                          {etaMinutes != null ? ` · ~${etaMinutes} min` : ""}
                          {" · "}
                          {formatProviderRating(provider.ratingAverage, provider.ratingCount)}
                        </small>
                      </span>
                      <b>{formatServicePrice(service)}</b>
                    </button>
                  ))}
                  <ListPager
                    page={providersPaged.page}
                    totalPages={providersPaged.totalPages}
                    total={providersPaged.total}
                    onChange={setProvidersPage}
                    label="Stranice majstora"
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {route === "home" && selectedProviderService && screen === "home" && (
        <div
          className="request-modal-backdrop"
          role="presentation"
          onClick={() => !loading && setSelectedProviderService(null)}
        >
          <div
            className="request-modal anim-pop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="request-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="request-modal__head request-modal__head--bar">
              <div className="request-modal__identity">
                <ProfileAvatar
                  name={selectedProviderService.provider.name}
                  avatarUrl={selectedProviderService.provider.avatarUrl}
                  className="request-modal__avatar"
                />
                <div>
                  <span className="form-kicker">Profil majstora</span>
                  <h2 id="request-modal-title">
                    {selectedProviderService.provider.name}
                    {selectedProviderService.provider.subscriptionPlan === "ZONE_PARTNER" && (
                      <span className="zone-partner-badge">Zone partner</span>
                    )}
                  </h2>
                  <p>
                    {providerRoleLabel(selectedProviderService.provider.type, selectedProviderService.provider.tier)}
                    {selectedProviderService.provider.serviceArea ? ` · ${selectedProviderService.provider.serviceArea}` : ""}
                    {" · ★ "}
                    {formatProviderRating(
                      selectedProviderService.provider.ratingAverage,
                      selectedProviderService.provider.ratingCount
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-button request-modal__close"
                aria-label="Zatvori"
                disabled={loading}
                onClick={() => {
                  setSelectedProviderService(null);
                  setSelectedSlot(null);
                }}
              >
                ×
              </button>
            </div>

            <div className="provider-preview">
              {selectedProviderService.provider.bio?.trim() ? (
                <p className="provider-preview__bio">{selectedProviderService.provider.bio.trim()}</p>
              ) : (
                <p className="provider-preview__bio provider-preview__bio--muted">
                  Majstor još nije dodao opis profila.
                </p>
              )}
              <div className="provider-preview__meta">
                <span>Radijus {selectedProviderService.provider.serviceRadiusKm} km</span>
                {selectedProviderService.provider.serviceArea?.trim() && (
                  <span>{selectedProviderService.provider.serviceArea.trim()}</span>
                )}
                <span>
                  {formatProviderRating(
                    selectedProviderService.provider.ratingAverage,
                    selectedProviderService.provider.ratingCount
                  )}
                </span>
              </div>
            </div>

            <div className="request-modal__stats">
              <article>
                <span>Usluga</span>
                <strong>{selectedProviderService.service.name}</strong>
              </article>
              <article>
                <span>Cena</span>
                <strong>{formatServicePrice(selectedProviderService.service)}</strong>
              </article>
              <article>
                <span>Udaljenost</span>
                <strong>{selectedOfferDistanceKm != null ? formatDistanceKm(selectedOfferDistanceKm) : "—"}</strong>
              </article>
              <article>
                <span>Procena dolaska</span>
                <strong>{selectedOfferEtaMinutes != null ? `${selectedOfferEtaMinutes} min` : "—"}</strong>
              </article>
            </div>

            {selectedProviderService.service.description && (
              <p className="request-modal__note">{selectedProviderService.service.description}</p>
            )}
            {(selectedProviderService.service.includesNote || selectedProviderService.service.excludesNote || (selectedProviderService.service.pricingModel ?? "FIXED") !== "FIXED") && (
              <div className="pricing-disclaimer">
                <p className="form-kicker">Cenovnik</p>
                <p>
                  {(selectedProviderService.service.pricingModel ?? "FIXED") === "FIXED"
                    ? "Fiksna cena za dolazak i osnovni zahvat."
                    : (selectedProviderService.service.pricingModel ?? "FIXED") === "FROM"
                      ? "Cena „od“ — osnovni izlazak; dodatni rad se potvrđuje u aplikaciji."
                      : "Okvirni raspon — delovi i dodatni radovi se potvrđuju pre većeg troška."}
                </p>
                {selectedProviderService.service.includesNote && (
                  <small>Uključeno: {selectedProviderService.service.includesNote}</small>
                )}
                {selectedProviderService.service.excludesNote && (
                  <small>Doplata: {selectedProviderService.service.excludesNote}</small>
                )}
              </div>
            )}

            <div className="intake-block">
              <span className="form-kicker">Pre polaska · obavezno</span>
              <p className="note">
                Dodajte fotografiju kvara i odgovorite na pitanja — majstor ide spremniji, manje iznenađenja na terenu.
              </p>
              {intakeQuestions.map((question) => (
                <label className="field" key={question.id}>
                  <span>
                    {question.label}
                    {question.required === false ? "" : <em> (obavezno)</em>}
                  </span>
                  <input
                    value={intakeAnswers[question.id] ?? ""}
                    onChange={(event) =>
                      setIntakeAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                    }
                    placeholder="Kratak odgovor"
                    required={question.required !== false}
                  />
                </label>
              ))}
              <label className="field">
                <span>Fotografije (1–3) <em>(obavezno)</em></span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(event) => void onIntakePhotosSelected(event.target.files)}
                />
              </label>
              {intakePhotos.length > 0 && (
                <div className="intake-thumbs">
                  {intakePhotos.map((photo, index) => (
                    <button
                      key={index}
                      type="button"
                      className="intake-thumbs__item"
                      aria-label={`Ukloni fotografiju ${index + 1}`}
                      onClick={() =>
                        setIntakePhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))
                      }
                    >
                      <img src={photo} alt={`Kvar ${index + 1}`} />
                      <span>Ukloni</span>
                    </button>
                  ))}
                </div>
              )}
              {intakeBusy && <p className="note">Pripremam fotografije…</p>}
              {!intakeBusy && intakePhotos.length === 0 && (
                <p className="note note--warn">Bez fotografije ne možete poslati zahtev.</p>
              )}
            </div>

            {homeRequestMode === "scheduled" && (
              <div className="schedule-picker">
                <span className="form-kicker">Termin</span>
                <p className="note">Izaberite slobodan termin u naredne dve nedelje.</p>
                {slotsBusy ? (
                  <p className="note">Učitavam termine…</p>
                ) : availableSlots.length === 0 ? (
                  <p className="note">Nema slobodnih termina u narednom periodu.</p>
                ) : (
                  <div className="schedule-picker__slots">
                    {availableSlots.slice(0, 24).map((slot) => {
                      const date = new Date(slot);
                      const label = date.toLocaleString(APP_LOCALE, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      });
                      return (
                        <button
                          key={slot}
                          type="button"
                          className={selectedSlot === slot ? "schedule-slot schedule-slot--active" : "schedule-slot"}
                          onClick={() => setSelectedSlot(slot)}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="payment-method">
              <span className="form-kicker">Plaćanje</span>
              <div className="payment-info">
                <strong>Gotovina majstoru</strong>
                <small>
                  Vi plaćate dogovorenu cenu na licu mesta. Kontakt (telefon) se otključava tek kad majstor
                  prihvati zahtev. Veći trošak od okvira mora da potvrdite u aplikaciji pre nastavka rada.
                </small>
                <p className="payment-info__warn">
                  Dogovor van aplikacije nije dozvoljen — gubite garanciju ocene i podrške.
                </p>
              </div>
            </div>

            <div className="request-modal__actions">
              <button
                className="btn btn--ghost btn--block"
                onClick={() => {
                  setSelectedProviderService(null);
                  setSelectedSlot(null);
                }}
                disabled={loading}
              >
                Nazad
              </button>
              <button
                ref={sendRequestButtonRef}
                className="btn btn--primary btn--block"
                onClick={() => void sendRequest()}
                disabled={loading || (homeRequestMode === "scheduled" && !selectedSlot)}
              >
                {loading
                  ? "Šaljem zahtev..."
                  : homeRequestMode === "scheduled"
                    ? "Zakaži termin"
                    : "Pošalji zahtev"}
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === "helper" && helperScreen === "auth" && (
        <section className="home-hero home-hero--helper auth-split anim-enter">
          <div className="home-hero__glow" aria-hidden="true" />
          <div className="hero-orb hero-orb--one" />
          <div className="hero-orb hero-orb--two" />
          <div className="auth-split__grid">
            <div className="auth-split__brand hero-copy anim-enter anim-enter--delay-1">
              <img className="hero-brand-logo" src="/logo-main.webp" alt="Krećem" width={132} height={132} />
              <p className="hero-kicker">Za majstore i pružaoce usluga</p>
              <h1>Vaš zanat.<br /><em>Vaša zona.</em></h1>
              <p className="hero-lead">
                Otvorite nalog, objavite usluge i prihvatajte zahteve u svom radijusu — kada vama odgovara.
              </p>
              <ul className="auth-split__benefits" aria-label="Prednosti za majstore">
                <li>
                  <strong>Zahtevi u svojoj zoni</strong>
                  <span>Primajte poslove u radijusu koji sami odredite.</span>
                </li>
                <li>
                  <strong>Sopstveni cenovnik</strong>
                  <span>Dodajte usluge i objavite cene koje klijenti vide unapred.</span>
                </li>
                <li>
                  <strong>Kontrola dostupnosti</strong>
                  <span>Uključite primanje zahteva kada ste spremni za posao.</span>
                </li>
                <li>
                  <strong>Novčanik</strong>
                  <span>Pratite kredite i proviziju za prihvaćene poslove.</span>
                </li>
              </ul>
              <ol className="hero-steps" aria-label="Kako početi">
                <li><strong>1</strong><span>Profil</span></li>
                <li><strong>2</strong><span>Usluge</span></li>
                <li><strong>3</strong><span>Zahtevi</span></li>
              </ol>
            </div>

            <div className="auth-split__form">
            <div className="auth-panel anim-enter anim-enter--delay-2">
              <div className="auth-panel__head">
                <span className="form-kicker">Nalog majstora</span>
                <h2>{helperAuthMode === "login" ? "Prijavite se" : "Kreirajte nalog"}</h2>
                <p>
                  {helperAuthMode === "login"
                    ? "Unesite telefon i lozinku da otvorite dashboard."
                    : "Posle registracije birate delatnosti i objavljujete cene."}
                </p>
              </div>

              <div className="auth-tabs">
                <button
                  className={helperAuthMode === "login" ? "auth-tab auth-tab--active" : "auth-tab"}
                  onClick={() => {
                    setHelperAuthMode("login");
                    setAuthErrors({});
                  }}
                >
                  Prijava
                </button>
                <button
                  className={helperAuthMode === "register" ? "auth-tab auth-tab--active" : "auth-tab"}
                  onClick={() => {
                    setHelperAuthMode("register");
                    setAuthErrors({});
                  }}
                >
                  Registracija
                </button>
              </div>

              {helperAuthMode === "login" && (
                <div className="auth-panel__form">
                  <label className={authErrors.phone ? "field field--invalid" : "field"}>
                    <span>Telefon</span>
                    <input
                      value={loginPhone}
                      onChange={(e) => {
                        setLoginPhone(e.target.value);
                        setAuthErrors((current) => ({ ...current, phone: null }));
                      }}
                      onBlur={() => setAuthErrors((current) => ({ ...current, phone: phoneFieldError(loginPhone) }))}
                      placeholder="06x xxx xxxx"
                      inputMode="tel"
                      autoComplete="tel"
                    />
                    {authErrors.phone && <small className="field-error">{authErrors.phone}</small>}
                  </label>
                  <label className={authErrors.password ? "field field--invalid" : "field"}>
                    <span>Lozinka</span>
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        setAuthErrors((current) => ({ ...current, password: null }));
                      }}
                      onBlur={() => setAuthErrors((current) => ({ ...current, password: passwordFieldError(loginPassword) }))}
                      placeholder="Minimum 8 karaktera"
                      autoComplete="current-password"
                    />
                    {authErrors.password && <small className="field-error">{authErrors.password}</small>}
                  </label>
                  <button
                    className="btn btn--primary btn--block"
                    onClick={loginHelper}
                    disabled={loading}
                  >
                    {loading ? "Prijavljujem..." : "Prijavi se"}
                  </button>
                </div>
              )}

              {helperAuthMode === "register" && (
                <div className="auth-panel__form">
                  <label className={authErrors.name ? "field field--invalid" : "field"}>
                    <span>Ime / naziv</span>
                    <input
                      value={regName}
                      onChange={(e) => {
                        setRegName(e.target.value);
                        setAuthErrors((current) => ({ ...current, name: null }));
                      }}
                      onBlur={() => setAuthErrors((current) => ({ ...current, name: nameFieldError(regName) }))}
                      placeholder="npr. Marko Pomoć"
                      maxLength={80}
                      autoComplete="name"
                    />
                    {authErrors.name && <small className="field-error">{authErrors.name}</small>}
                  </label>
                  <label className={authErrors.phone ? "field field--invalid" : "field"}>
                    <span>Telefon</span>
                    <input
                      value={regPhone}
                      onChange={(e) => {
                        setRegPhone(e.target.value);
                        setAuthErrors((current) => ({ ...current, phone: null }));
                      }}
                      onBlur={() => setAuthErrors((current) => ({ ...current, phone: phoneFieldError(regPhone) }))}
                      placeholder="06x xxx xxxx"
                      inputMode="tel"
                      autoComplete="tel"
                    />
                    {authErrors.phone && <small className="field-error">{authErrors.phone}</small>}
                  </label>
                  <label className={authErrors.password ? "field field--invalid" : "field"}>
                    <span>Lozinka</span>
                    <input
                      type="password"
                      value={regPassword}
                      onChange={(e) => {
                        setRegPassword(e.target.value);
                        setAuthErrors((current) => ({ ...current, password: null }));
                      }}
                      onBlur={() => setAuthErrors((current) => ({ ...current, password: passwordFieldError(regPassword) }))}
                      placeholder="Minimum 8 karaktera"
                      autoComplete="new-password"
                    />
                    {authErrors.password && <small className="field-error">{authErrors.password}</small>}
                  </label>
                  <label className="field">
                    <span>Radijus usluge (km)</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={regRadius}
                      onChange={(e) => setRegRadius(Number(e.target.value) || 15)}
                    />
                  </label>
                  <p className="note">
                    Lokacija: {locationLabel}. Delatnosti i poslove birate posle registracije na profilu.
                  </p>
                  <button
                    className="btn btn--primary btn--block"
                    onClick={registerHelper}
                    disabled={loading}
                  >
                    {loading ? "Kreiram nalog..." : "Registruj se kao majstor"}
                  </button>
                </div>
              )}
            </div>
            </div>
          </div>
        </section>
      )}

      {route === "about" && (
        <section className="about-page anim-enter">
          <div className="about-page__glow" aria-hidden="true" />
          <div className="hero-orb hero-orb--one" />
          <div className="hero-orb hero-orb--two" />

          <header className="about-hero">
            <img className="about-logo" src="/logo-main.webp" alt="Krećem — majstori i lokalne usluge" width={152} height={152} />
            <p className="hero-kicker">O projektu</p>
            <h1>Majstori kad treba</h1>
            <p className="hero-lead">
              Marketplace lokalnih usluga u Srbiji — cena unapred, praćenje dolaska i jasan završetak posla.
            </p>
          </header>

          <section className="about-section about-section--intro">
            <div className="about-section__head">
              <span className="about-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><path d="M4 7.5h16M4 12h10M4 16.5h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><circle cx="18" cy="16" r="3.2" stroke="currentColor" strokeWidth="1.8"/></svg>
              </span>
              <div>
                <span className="form-kicker">Šta je Krećem</span>
                <h2>Marketplace lokalnih usluga</h2>
              </div>
            </div>
            <p>
              Klijent bira delatnost i posao — od putne pomoći i auto servisa, preko vodoinstalatera,
              električara, klime i bravara, do čišćenja, selidbi i radova u dvorištu — i vidi samo
              majstore kvalifikovane za taj zahtev. Majstor vodi profil, cenovnik i dostupnost,
              prima poslove u radijusu i završava ih kroz dashboard — od zahteva do ocene.
            </p>
          </section>

          <div className="about-split">
            <section className="about-section about-section--flow">
              <div className="about-section__head">
                <span className="about-icon about-icon--driver" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8"/><path d="M5 19.5c1.2-3.2 3.6-4.8 7-4.8s5.8 1.6 7 4.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
                </span>
                <div>
                  <span className="form-kicker">Tok za klijenta</span>
                  <h2>Od potrebe do majstora</h2>
                </div>
              </div>
              <ol className="about-steps">
                <li><span className="about-steps__n">1</span><div><strong>Izaberite uslugu</strong><span>delatnost i konkretan posao</span></div></li>
                <li><span className="about-steps__n">2</span><div><strong>Izaberite majstora</strong><span>cena i ocena unapred</span></div></li>
                <li><span className="about-steps__n">3</span><div><strong>Pošaljite zahtev</strong><span>čekate potvrdu majstora</span></div></li>
                <li><span className="about-steps__n">4</span><div><strong>Pratite dolazak</strong><span>mapa, ETA, status</span></div></li>
                <li><span className="about-steps__n">5</span><div><strong>Potvrdite završetak</strong><span>PIN i ocena usluge</span></div></li>
              </ol>
            </section>

            <section className="about-section about-section--flow">
              <div className="about-section__head">
                <span className="about-icon about-icon--helper" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M8.5 14.5 5 18l2.2.8L8 21l3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M14 4.5 19.5 10l-7.8 7.8H6.2v-5.5L14 4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>
                </span>
                <div>
                  <span className="form-kicker">Tok za majstora</span>
                  <h2>Od naloga do posla</h2>
                </div>
              </div>
              <ol className="about-steps">
                <li><span className="about-steps__n">1</span><div><strong>Registrujte se</strong><span>profil, veštine, radijus</span></div></li>
                <li><span className="about-steps__n">2</span><div><strong>Objavite usluge</strong><span>cenovnik vidljiv vozačima</span></div></li>
                <li><span className="about-steps__n">3</span><div><strong>Uključite dostupnost</strong><span>primajte zahteve u zoni</span></div></li>
                <li><span className="about-steps__n">4</span><div><strong>Prihvatite posao</strong><span>ili odbijte ako ne možete</span></div></li>
                <li><span className="about-steps__n">5</span><div><strong>Završite posao</strong><span>novčanik prati kredite</span></div></li>
              </ol>
            </section>
          </div>

          <section className="about-section">
            <div className="about-section__head">
              <span className="about-icon about-icon--driver" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><path d="M4 16.5h16l-1.4-4.2a2 2 0 0 0-1.9-1.3H7.3a2 2 0 0 0-1.9 1.3L4 16.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><circle cx="7.5" cy="17.8" r="1.6" stroke="currentColor" strokeWidth="1.8"/><circle cx="16.5" cy="17.8" r="1.6" stroke="currentColor" strokeWidth="1.8"/><path d="M7 11V8.8A2.8 2.8 0 0 1 9.8 6h4.4A2.8 2.8 0 0 1 17 8.8V11" stroke="currentColor" strokeWidth="1.8"/></svg>
              </span>
              <div>
                <span className="form-kicker">Za klijente</span>
                <h2>Šta dobijate</h2>
              </div>
            </div>
            <ul className="about-feature-grid">
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8"/><path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></span>
                <strong>Širok katalog usluga</strong>
                <span>Intervencije, majstori za kuću i radovi u dvorištu — kvalifikovani po poslu.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 21s6.5-5.2 6.5-10.2A6.5 6.5 0 0 0 12 4.3a6.5 6.5 0 0 0-6.5 6.5C5.5 15.8 12 21 12 21Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="10.8" r="2.2" stroke="currentColor" strokeWidth="1.8"/></svg></span>
                <strong>GPS lokacija</strong>
                <span>Zahtev ide sa vaše lokacije da majstor tačno zna gde da stigne.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8"/><path d="M12 8v4.5l3 1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></span>
                <strong>Praćenje uživo</strong>
                <span>Mapa, udaljenost i ETA dok majstor ide ka vama.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="m7 12 3.2 3.2L17 8.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><rect x="3.5" y="3.5" width="17" height="17" rx="4" stroke="currentColor" strokeWidth="1.8"/></svg></span>
                <strong>Završetak i ocena</strong>
                <span>PIN potvrda i ocena majstora posle obavljenog posla.</span>
              </li>
            </ul>
          </section>

          <section className="about-section">
            <div className="about-section__head">
              <span className="about-icon about-icon--helper" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><path d="M8.5 14.5 5 18l2.2.8L8 21l3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M14 4.5 19.5 10l-7.8 7.8H6.2v-5.5L14 4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>
              </span>
              <div>
                <span className="form-kicker">Za majstore</span>
                <h2>Šta dobijate na terenu</h2>
              </div>
            </div>
            <ul className="about-feature-grid about-feature-grid--3">
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8"/><path d="M5 19.5c1.2-3.2 3.6-4.8 7-4.8s5.8 1.6 7 4.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></span>
                <strong>Profil i veštine</strong>
                <span>Bio, područje, radijus i delatnosti — klijenti vide ko ste.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M7 8h10M7 12h10M7 16h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.8"/></svg></span>
                <strong>Cenovnik usluga</strong>
                <span>Dodajte, menjajte i aktivirajte usluge sa cenom u RSD.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M7 12h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8"/><circle cx="16.5" cy="12" r="2.2" fill="currentColor"/></svg></span>
                <strong>Dostupnost</strong>
                <span>Uključite primanje zahteva kad ste spremni za posao.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8"/><path d="M3.5 9.5h17" stroke="currentColor" strokeWidth="1.8"/></svg></span>
                <strong>Radni prostor</strong>
                <span>Inbox, metrike, prihvatanje i istorija poslova.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="6" width="17" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.8"/><path d="M3.5 10h17" stroke="currentColor" strokeWidth="1.8"/><circle cx="16.5" cy="14.2" r="1.3" fill="currentColor"/></svg></span>
                <strong>Novčanik</strong>
                <span>Krediti, provizija pri prihvatanju i welcome bonus.</span>
              </li>
              <li>
                <span className="about-icon about-icon--sm" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 21s6.5-5.2 6.5-10.2A6.5 6.5 0 0 0 12 4.3a6.5 6.5 0 0 0-6.5 6.5C5.5 15.8 12 21 12 21Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="10.8" r="2.2" stroke="currentColor" strokeWidth="1.8"/></svg></span>
                <strong>Lokacija na terenu</strong>
                <span>Delite GPS dok ste na poslu — klijent prati dolazak.</span>
              </li>
            </ul>
          </section>

          <section className="about-section about-section--pay">
            <div className="about-section__head">
              <span className="about-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="6" width="17" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.8"/><path d="M3.5 10h17" stroke="currentColor" strokeWidth="1.8"/><circle cx="16.5" cy="14.2" r="1.3" fill="currentColor"/></svg>
              </span>
              <div>
                <span className="form-kicker">Plaćanje</span>
                <h2>Jasna cena, bez iznenađenja</h2>
              </div>
            </div>
            <p>
              Cena je fiksna pre slanja zahteva. Klijent plaća majstoru gotovinom na licu mesta;
              na besplatnom planu platforma skida proviziju sa majstorskih kredita kad se usluga završi. PRO i Zone partner nemaju proviziju.
            </p>
            <ul className="about-pay-grid">
              <li>
                <strong>Gotovina</strong>
                <span>Plaćanje majstoru na licu mesta posle PIN potvrde, po prikazanoj ceni.</span>
              </li>
              <li>
                <strong>Krediti majstora</strong>
                <span>Na besplatnom planu pri prihvatanju se rezerviše provizija (15%, najmanje 200 RSD); po završetku se skida. PRO i Zone partner nemaju proviziju.</span>
              </li>
              <li>
                <strong>Bez zaobilaženja</strong>
                <span>Dogovor van aplikacije nije dozvoljen — posle match-a otkaz ne vraća rezervisanu proviziju.</span>
              </li>
            </ul>
          </section>

          <section className="about-section about-section--goal">
            <div className="about-section__head">
              <span className="about-icon about-icon--goal" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><path d="M12 3v18M12 5.5c3.5 0 6 1.6 6 3.5S15.5 12.5 12 12.5 6 10.9 6 9 8.5 5.5 12 5.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </span>
              <div>
                <span className="form-kicker">Cilj</span>
                <h2>Manje stresa. Pošteniji rad za majstore.</h2>
              </div>
            </div>
            <p>
              Usluga treba da stigne brže i predvidljivije: klijent zna cenu i vidi ko dolazi;
              majstor bira usluge, zonu i vreme rada — bez nejasnih posrednika.
            </p>
            <ul className="about-goal-points">
              <li>Transparentne cene pre zahteva</li>
              <li>Kvalifikovani majstori po usluzi</li>
              <li>Praćenje u realnom vremenu</li>
              <li>Kontrola rada i zarade</li>
            </ul>
          </section>

          <div className="about-cta">
            <div className="about-cta__copy">
              <span className="form-kicker">Sledeći korak</span>
              <strong>Spreman da kreneš?</strong>
            </div>
            <div className="about-cta__actions">
              <button className="btn btn--primary" onClick={() => navigate("/")}>Pošalji zahtev</button>
              <button className="btn btn--secondary" onClick={() => navigate(helperProfile ? "/dashboard" : "/login")}>
                {helperProfile ? "Otvori dashboard" : "Prijava za majstore"}
              </button>
            </div>
          </div>
        </section>
      )}

      {route === "cookies" && (
        <section className="about-page anim-enter">
          <div className="about-page__glow" aria-hidden="true" />
          <div className="hero-orb hero-orb--one" />
          <div className="hero-orb hero-orb--two" />

          <header className="about-hero">
            <img className="about-logo about-logo--sm" src="/logo-main.webp" alt="Krećem" width={100} height={100} />
            <p className="hero-kicker">Privatnost</p>
            <h1>Kolačići</h1>
            <p className="hero-lead">
              Kolačići i lokalno skladište da sajt radi ispravno — sesija majstora i vaš izbor saglasnosti.
            </p>
          </header>

          <section className="about-section">
            <span className="form-kicker">Neophodni</span>
            <h2>Šta je obavezno</h2>
            <ul className="about-capability-list">
              <li>
                <strong>provider_session</strong>
                <span>
                  HTTP kolačić sesije majstora nakon prijave ili registracije. Omogućava bezbedan
                  pristup dashboardu. Traje do isteka sesije ili odjave.
                </span>
              </li>
              <li>
                <strong>pnp.cookieConsent</strong>
                <span>
                  Lokalna preferenca (localStorage) da zapamtimo da li ste prihvatili sve kolačiće
                  ili samo neophodne. Čuva se dok je ne obrišete u pregledaču.
                </span>
              </li>
              <li>
                <strong>pnp.activeRequest</strong>
                <span>
                  Lokalni snimak aktivnog zahteva vozača (ID, status, PIN) da se tok ne izgubi pri
                  osvežavanju stranice. Briše se kada se zahtev završi ili otkaže.
                </span>
              </li>
            </ul>
          </section>

          <section className="about-section">
            <span className="form-kicker">Opciono</span>
            <h2>Dodatni kolačići</h2>
            <p>
              Trenutno ne koristimo marketinške ni analiticke kolačiće trećih strana. Ako ih uvedemo,
              pojaviće se u ovoj politici i u baneru za saglasnost.
            </p>
          </section>

          <section className="about-section">
            <span className="form-kicker">Vaš izbor</span>
            <h2>Kako menjate saglasnost</h2>
            <p>
              Pri prvoj poseti birate „Prihvati sve“ ili „Samo neophodni“. Izbor se pamti lokalno.
              Brisanjem podataka sajta u pregledaču baner se ponovo prikazuje.
            </p>
            <div className="about-cta">
              <button
                className="btn btn--primary"
                onClick={() => {
                  saveCookieConsent("all");
                  setCookieConsent("all");
                }}
              >
                Prihvati sve
              </button>
              <button
                className="btn btn--ghost"
                onClick={() => {
                  saveCookieConsent("essential");
                  setCookieConsent("essential");
                }}
              >
                Samo neophodni
              </button>
            </div>
          </section>
        </section>
      )}

      <main
        className={`shell shell--${mode}${
          route === "about" ||
          route === "cookies" ||
          (mode === "helper" && helperScreen === "auth") ||
          (mode === "driver" && screen === "home")
            ? " shell--plain"
            : ""
        }${
          mode === "driver" &&
          (screen === "waiting" ||
            screen === "booked" ||
            screen === "tracking" ||
            screen === "complete" ||
            screen === "quote")
            ? " shell--flow"
            : ""
        }`}
      >

        {mode === "driver" && screen === "quote" && quote && (
          <section className="panel panel--narrow">
            <button className="linkish" onClick={() => setScreen("home")}>Nazad</button>
            <h2>Potvrda zahteva</h2>
            <p className="muted">{selected?.label} · {selected?.hint}</p>
            {customerUser ? (
              <p className="muted">Prijavljeni: {customerUser.phone}</p>
            ) : (
              <p className="muted">Pre slanja zahteva potrebna je prijava SMS kodom.</p>
            )}
            <div className="quote-grid">
              <div>
                <div className="mega">{quote.amount.toLocaleString(APP_LOCALE)} RSD</div>
                <div className="muted">Fiksna cena</div>
              </div>
              <div>
                <div className="mega">{quote.etaMinutes} min</div>
                <div className="muted">Procenjeni dolazak</div>
              </div>
            </div>
            {quote.surchargeNote && <p className="note">{quote.surchargeNote}</p>}
            <button className="btn btn--primary btn--block" onClick={() => void sendRequest()} disabled={loading}>
              {loading ? "Šaljem..." : "Pošalji zahtev"}
            </button>
            <button className="btn btn--ghost btn--block" onClick={() => setScreen("home")}>Otkaži</button>
          </section>
        )}

        {mode === "driver" && screen === "waiting" && (
          <section className="panel panel--waiting anim-enter">
            <header className="waiting-head">
              <div className="radar" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <div className="waiting-head__copy">
                <p className="form-kicker">Hitna pomoć</p>
                <h2>
                  {quoteProposal?.status === "PENDING"
                    ? "Predložena korekcija cene"
                    : providerViewed
                      ? "Majstor je pregledao zahtev"
                      : "Čekamo potvrdu majstora"}
                </h2>
                <p className="waiting-head__status">
                  <span className="waiting-pulse" />
                  {quoteProposal?.status === "PENDING"
                    ? "Potvrdite ili odbijte novi iznos — kontakt ostaje sakriven"
                    : providerViewed
                      ? `${provider?.name ?? selectedProviderService?.provider.name ?? "Majstor"} razmatra zahtev · ${waitSeconds}s`
                      : `${provider?.name ?? selectedProviderService?.provider.name ?? "Majstor"} je obavešten · ${waitSeconds}s`}
                </p>
              </div>
            </header>

            <RequestStatusTimeline phase="waiting" />

            <div className="detail-table" role="table" aria-label="Pregled zahteva">
              <div className="detail-table__row" role="row">
                <span role="cell">Usluga</span>
                <strong role="cell">{activeServiceLabel}</strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Majstor</span>
                <strong role="cell" className="detail-table__person">
                  {(provider || selectedProviderService) ? (
                    <ProfileAvatar
                      name={provider?.name ?? selectedProviderService!.provider.name}
                      avatarUrl={provider?.avatarUrl ?? selectedProviderService?.provider.avatarUrl}
                      className="detail-table__avatar"
                    />
                  ) : null}
                  {provider?.name ?? selectedProviderService?.provider.name ?? "—"}
                </strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Cena</span>
                <strong role="cell">
                  {(selectedProviderService?.service.priceRsd ?? completedAmount).toLocaleString(APP_LOCALE)} RSD
                </strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Plaćanje</span>
                <strong role="cell">{paymentMethodLabel(paymentMethod)}</strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Status plaćanja</span>
                <strong role="cell">{paymentStatusLabel(paymentMethod, paymentStatus)}</strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Lokacija</span>
                <strong role="cell">{locationLabel}</strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Broj zahteva</span>
                <strong role="cell" className="detail-table__mono">{requestId?.slice(0, 8) ?? "—"}</strong>
              </div>
            </div>

            {quoteProposal?.status === "PENDING" && (
              <div className="quote-revision quote-revision--panel">
                <div className="quote-revision__head">
                  <span className="form-kicker">Korekcija cene</span>
                  <strong className="quote-revision__amount">
                    {quoteProposal.amount.toLocaleString(APP_LOCALE)} RSD
                  </strong>
                </div>
                <p className="quote-revision__reason">
                  {quoteProposal.reason || "Majstor predlaže drugačiji iznos pre prihvatanja."}
                </p>
                <p className="quote-revision__hint">Broj telefona se prikazuje tek posle vaše potvrde.</p>
                <div className="quote-revision__actions">
                  <button className="btn btn--primary" disabled={loading} onClick={() => void decideQuoteRevision("accept")}>
                    Prihvati korekciju
                  </button>
                  <button className="btn btn--ghost" disabled={loading} onClick={() => void decideQuoteRevision("decline")}>
                    Odbij
                  </button>
                </div>
              </div>
            )}

            <p className="note cancel-policy-note">
              Otkaz je moguć dok majstor ne krene ka vama. Broj telefona se otključava posle prihvatanja cene.
              Plaćanje: gotovina na licu mesta.
            </p>
            <div className="waiting-actions">
              <button
                className="btn btn--ghost btn--block"
                onClick={() => void cancelRequest()}
                disabled={loading}
              >
                Otkaži zahtev
              </button>
            </div>
          </section>
        )}

        {mode === "driver" && screen === "booked" && (
          <section className="panel panel--waiting panel--booked anim-enter">
            <header className="waiting-head">
              <div className={`booked-seal${bookingConfirmed ? " booked-seal--ok" : ""}`} aria-hidden="true">
                {bookingConfirmed ? "✓" : "…"}
              </div>
              <div className="waiting-head__copy">
                <p className="form-kicker">Zakazana usluga</p>
                <h2>{bookingConfirmed ? "Termin je potvrđen" : "Čekamo potvrdu termina"}</h2>
                <p className="waiting-head__status">
                  {bookingConfirmed ? (
                    <>Bez live praćenja · potvrda je dovoljna</>
                  ) : (
                    <>
                      <span className="waiting-pulse" />
                      Majstor još nije potvrdio · {waitSeconds}s
                    </>
                  )}
                </p>
              </div>
            </header>

            <div className="detail-table" role="table" aria-label="Potvrda termina">
              <div className="detail-table__row" role="row">
                <span role="cell">Usluga</span>
                <strong role="cell">{activeServiceLabel}</strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Termin</span>
                <strong role="cell">
                  {bookedScheduledAt
                    ? new Date(bookedScheduledAt).toLocaleString(APP_LOCALE, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "—"}
                </strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Majstor</span>
                <strong role="cell" className="detail-table__person">
                  {provider ? (
                    <ProfileAvatar
                      name={provider.name}
                      avatarUrl={provider.avatarUrl}
                      className="detail-table__avatar"
                    />
                  ) : null}
                  {provider?.name ?? "—"}
                </strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Cena</span>
                <strong role="cell">{completedAmount.toLocaleString(APP_LOCALE)} RSD</strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Adresa</span>
                <strong role="cell">{locationLabel}</strong>
              </div>
              <div className="detail-table__row" role="row">
                <span role="cell">Status</span>
                <strong role="cell">{bookingConfirmed ? "Potvrđeno" : "Na čekanju"}</strong>
              </div>
            </div>

            <p className="note booked-note">
              Za zakazane termine nema mape ni ETA — dobijate potvrdu termina. Kontakt se otključava posle potvrde majstora.
            </p>

            {bookingConfirmed && contactPhone && (
              <div className="contact-unlock">
                <a className="btn btn--secondary btn--block" href={`tel:${contactPhone}`}>
                  Pozovi majstora · {contactPhone}
                </a>
              </div>
            )}

            <div className="waiting-actions">
              <button
                className="btn btn--ghost btn--block"
                onClick={() => void cancelRequest()}
                disabled={loading}
              >
                Otkaži zahtev
              </button>
              {bookingConfirmed && (
                <button
                  className="btn btn--primary btn--block"
                  onClick={() => {
                    resetDriver(false);
                    setScreen("home");
                    navigate("/");
                  }}
                >
                  Nazad na početnu
                </button>
              )}
            </div>
          </section>
        )}

        {mode === "driver" && screen === "tracking" && provider && (
          <section className="panel panel--tracking anim-enter">
            <header className="tracking-head">
              <div className="provider-row">
                <ProfileAvatar name={provider.name} avatarUrl={provider.avatarUrl} className="avatar" />
                <div className="provider-row__copy">
                  <strong>{provider.name}</strong>
                  <div className="muted">
                    {formatProviderRating(provider.rating)} · {requestStatusLabel(tracking?.status ?? "ASSIGNED")}
                  </div>
                </div>
                <div className="eta-pill">
                  <strong>{liveEta ?? "—"}</strong>
                  <span>{(liveEta ?? 0) === 0 ? "stigao" : "min"}</span>
                </div>
              </div>
              <RequestStatusTimeline phase={trackingTimelinePhase} />
              <div className="tracking-stats" role="group" aria-label="Detalji praćenja">
                <article>
                  <span>Udaljenost</span>
                  <strong>{liveDistanceKm != null ? formatDistanceKm(liveDistanceKm) : "—"}</strong>
                </article>
                <article>
                  <span>Status</span>
                  <strong>{requestStatusLabel(tracking?.status ?? "ASSIGNED")}</strong>
                </article>
                <article>
                  <span>Plaćanje</span>
                  <strong>Gotovina</strong>
                </article>
                <article>
                  <span>Ažurirano</span>
                  <strong>
                    {tracking?.updatedAt
                      ? new Date(tracking.updatedAt).toLocaleTimeString(APP_LOCALE, { hour: "2-digit", minute: "2-digit" })
                      : "čeka GPS"}
                  </strong>
                </article>
              </div>
              <p className="tracking-pay-note">{paymentStatusLabel(paymentMethod, paymentStatus)}</p>
            </header>

            <div className="map-frame map-frame--tracking">
              {tracking ? (
                <MapView
                  userLat={location.latitude}
                  userLng={location.longitude}
                  providerLat={tracking.latitude}
                  providerLng={tracking.longitude}
                  providerHeading={tracking.heading}
                  etaMinutes={liveEta}
                  routeGeometry={tracking.routeGeometry}
                />
              ) : (
                <div className="map-placeholder">
                  <p>Čekamo lokaciju majstora…</p>
                  <small>Mapa će se pojaviti čim majstor krene ka vama.</small>
                </div>
              )}
            </div>

            {completionPin && (
              <div className="pin-box">
                <div className="pin-box__copy">
                  <span>PIN za završetak</span>
                  <p>Potvrdite kad je usluga gotova. Majstor takođe može da završi posao.</p>
                </div>
                <strong>{completionPin}</strong>
              </div>
            )}

            {contactPhone && (
              <div className="contact-unlock">
                <span className="form-kicker">Kontakt otključan</span>
                <a className="btn btn--secondary btn--block" href={`tel:${contactPhone}`}>
                  Pozovi majstora · {contactPhone}
                </a>
                <small>Broj je dostupan posle prihvatanja zahteva.</small>
              </div>
            )}

            <div className="tracking-footer">
              <p className="tracking-footer__label">Ocena usluge <em>(obavezno)</em></p>
              <div className="stars" role="group" aria-label="Ocena od 1 do 5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={rating >= value ? "star star--on" : "star"}
                    onClick={() => setRating(value)}
                    aria-label={`Ocena ${value}`}
                    aria-pressed={rating === value}
                  >
                    ★
                  </button>
                ))}
              </div>
              <p className="tracking-footer__hint">
                {rating > 0 ? `Izabrano: ${rating}/5` : "Dodirnite zvezde da ocenite majstora."}
              </p>
              <div className="tracking-actions">
                <button
                  className="btn btn--primary btn--block"
                  onClick={() => void completeRequest()}
                  disabled={loading || !completionPin || rating < 1}
                >
                  {loading ? "Završavam..." : "Potvrdi završetak"}
                </button>
                {!["EN_ROUTE", "ON_SITE"].includes(tracking?.status ?? "ASSIGNED") && (
                  <button
                    className="btn btn--ghost btn--block"
                    onClick={() => void cancelRequest()}
                    disabled={loading}
                  >
                    Otkaži zahtev
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {mode === "driver" && screen === "complete" && (
          <section className="panel panel--narrow panel--center">
            <RequestStatusTimeline phase="complete" />
            <p className="eyebrow">Završeno</p>
            <h2>Hvala</h2>
            <p className="muted">Usluga {activeServiceLabel} je uspešno završena.</p>
            {completedAmount > 0 && (
              <div className="mega">{completedAmount.toLocaleString(APP_LOCALE)} RSD</div>
            )}
            {ratingPersisted && rating > 0 ? (
              <p className="complete-rating-note">Vaša ocena: {"★".repeat(rating)}{"☆".repeat(5 - rating)} ({rating}/5)</p>
            ) : (
              <div className="tracking-footer">
                <p className="tracking-footer__label">Ocena usluge <em>(obavezno)</em></p>
                <div className="stars" role="group" aria-label="Ocena od 1 do 5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={rating >= value ? "star star--on" : "star"}
                      onClick={() => setRating(value)}
                      aria-label={`Ocena ${value}`}
                      aria-pressed={rating === value}
                    >
                      ★
                    </button>
                  ))}
                </div>
                <p className="tracking-footer__hint">
                  {rating > 0 ? `Izabrano: ${rating}/5` : "Dodirnite zvezde da ocenite majstora."}
                </p>
                <button
                  className="btn btn--primary btn--block"
                  onClick={() => void submitCompletedRating()}
                  disabled={loading || rating < 1}
                >
                  {loading ? "Čuvam ocenu..." : "Pošalji ocenu"}
                </button>
              </div>
            )}
            <p className="complete-pay-note">
              {paymentMethodLabel(paymentMethod)} · {paymentStatusLabel(paymentMethod, paymentStatus)}
            </p>
            <button className="btn btn--primary btn--block" onClick={() => { resetDriver(); setScreen("home"); }}>
              Novi zahtev
            </button>
          </section>
        )}

        {mode === "helper" && helperScreen === "profile" && helperProfile && (
          <section className="panel panel--narrow">
            <button className="linkish" onClick={() => setHelperScreen("dashboard")}>Nazad na dashboard</button>
            <div className="panel-head">
              <h2>Uredi profil</h2>
              <p>Ovi podaci se prikazuju vozačima i koriste za pronalaženje usluga u okolini.</p>
            </div>
            <label className="field">
              <span>Ime / naziv</span>
              <input value={profileName} onChange={(e) => setProfileName(e.target.value)} maxLength={80} />
            </label>
            <label className="field">
              <span>O meni</span>
              <textarea value={profileBio} onChange={(e) => setProfileBio(e.target.value)} maxLength={1000} rows={5} />
            </label>
            <label className="field">
              <span>Područje rada</span>
              <input value={profileServiceArea} onChange={(e) => setProfileServiceArea(e.target.value)} maxLength={120} />
            </label>
            <label className="field">
              <span>Radijus usluge (km)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={profileRadius}
                onChange={(e) => setProfileRadius(Number(e.target.value) || 15)}
              />
            </label>
            <CatalogSearchPicker
              label={<>Delatnosti <em>(obavezno)</em></>}
              options={catalogVerticals}
              selected={profileVerticalCodes}
              searchPlaceholder="Pretraži delatnosti…"
              emptyHint="Izaberite bar jednu delatnost."
              resolveLabel={(code) => catalogVerticals.find((item) => item.code === code)?.label ?? code}
              onChange={(next) => {
                setProfileVerticalCodes(next);
                setProfileCategories((current) =>
                  current.filter((code) =>
                    catalogJobs.some((job) => job.code === code && next.includes(job.verticalCode))
                  )
                );
              }}
            />
            <CatalogSearchPicker
              label={<>Poslovi koje nudite <em>(obavezno)</em></>}
              options={profileJobOptions.map((job) => ({
                code: job.code,
                label: job.label,
                hint: job.hint,
                groupCode: job.verticalCode,
                groupLabel: catalogVerticals.find((item) => item.code === job.verticalCode)?.label ?? job.verticalCode,
              }))}
              selected={profileCategories}
              disabled={profileVerticalCodes.length === 0}
              searchPlaceholder="Pretraži poslove…"
              emptyHint="Izaberite bar jedan posao."
              resolveLabel={(code) => categoryLabel(catalogJobs, code)}
              onChange={setProfileCategories}
            />
            <button
              className="btn btn--primary btn--block"
              onClick={saveHelperProfile}
              disabled={loading || profileName.trim().length < 2 || profileVerticalCodes.length === 0 || profileCategories.length === 0}
            >
              {loading ? "Čuvam..." : "Sačuvaj profil"}
            </button>
          </section>
        )}

        {mode === "helper" && helperScreen === "dashboard" && helperProfile && (
          <section className="dashboard anim-enter">
            <aside className="dashboard-sidebar">
              <div className="dashboard-person">
                <ProfileAvatar
                  name={helperProfile.name}
                  avatarUrl={helperProfile.avatarUrl}
                  className="dashboard-avatar"
                />
                <div>
                  <strong>{helperProfile.name}</strong>
                  <span>{providerRoleLabel(helperProfile.type, helperProfile.tier)}</span>
                </div>
              </div>
              <nav className="dashboard-nav" aria-label="Navigacija radnog prostora">
                {([
                  ["overview", "Pregled poslova", "01"],
                  ["requests", "Moji zahtevi", "02"],
                  ["calendar", "Kalendar", "03"],
                  ["services", "Usluge", "04"],
                  ["wallet", "Novčanik", "05"],
                  ["profile", "Profil", "06"],
                  ["plans", "Planovi", "07"],
                ] as const).map(([tab, label, number]) => (
                  <button
                    key={tab}
                    className={dashboardTab === tab ? "dashboard-nav__item dashboard-nav__item--active" : "dashboard-nav__item"}
                    onClick={() => navigate(tab === "overview" ? "/dashboard" : `/dashboard/${tab}`)}
                  >
                    <span>{number}</span>
                    <em>{label}</em>
                    {tab === "overview" && !monthlyLimitReached && openRequests.length > 0 && (
                      <b className="dashboard-nav__badge" aria-label={`${openRequests.length} novih poslova`}>
                        {openRequests.length > 9 ? "9+" : openRequests.length}
                      </b>
                    )}
                  </button>
                ))}
              </nav>
              <button className="dashboard-logout" onClick={logoutHelper} aria-label="Odjava" title="Odjava"><LogoutIcon /></button>
            </aside>

            <div className="dashboard-main">
              <header className="dashboard-header">
                <div className="dashboard-header__title">
                  <span className="form-kicker">Vaš radni prostor</span>
                  <h2>{dashboardTab === "overview" ? "Pregled poslova" : ({
                    requests: "Moji zahtevi",
                    calendar: "Kalendar",
                    services: "Usluge i cene",
                    wallet: "Novčanik",
                    profile: "Profil",
                    plans: "Planovi",
                  } as const)[dashboardTab]}</h2>
                  <button
                    type="button"
                    className="dashboard-header__plan"
                    onClick={() => navigate("/dashboard/plans")}
                  >
                    Trenutni plan: {subscriptionPlan === "PRO_MONTHLY" ? "PRO" : subscriptionPlan === "ZONE_PARTNER" ? "Zone partner" : "Besplatni"}
                  </button>
                </div>
                <div className="dashboard-header__actions">
                  <button
                    className={helperOnline ? "availability availability--on" : "availability"}
                    onClick={toggleHelperOnline}
                    disabled={!["OFFLINE", "ONLINE_AVAILABLE"].includes(helperProfile.workStatus)}
                  >
                    <span />
                    {["EN_ROUTE", "ON_SITE"].includes(helperProfile.workStatus)
                      ? "Na poslu"
                      : helperOnline ? "Dostupan" : "Nedostupan"}
                  </button>
                </div>
              </header>

              {helperOnline && !monthlyLimitReached && openRequests.length > 0 && dashboardTab !== "overview" && (
                <div className="inbox-alert-banner" role="status">
                  <div>
                    <strong>
                      Imate {openRequests.length} {openRequests.length === 1 ? "novi posao" : "novih poslova"}
                    </strong>
                    <small>Otvorite „Pregled poslova“ da pregledate oglas i odlučite.</small>
                  </div>
                  <button className="btn btn--primary btn--sm" onClick={() => navigate("/dashboard")}>
                    Pregled poslova
                  </button>
                </div>
              )}

              {dashboardTab === "overview" && (
                <>
                  {onboardingStep && (
                    <section className="onboarding-card">
                      <div className="onboarding-card__head">
                        <div>
                          <span className="form-kicker">Brzo podešavanje</span>
                          <h3>
                            {onboardingStep === 1 && "Izaberite šta radite"}
                            {onboardingStep === 2 && "Objavite bar jednu cenu"}
                            {onboardingStep === 3 && "Uključite dostupnost"}
                          </h3>
                        </div>
                      </div>
                      <SetupProgress step={onboardingStep} />
                      <p className="onboarding-card__copy">
                        {onboardingStep === 1 && "Delatnosti i poslovi određuju koje zahteve vidite."}
                        {onboardingStep === 2 && "Bez aktivne usluge sa cenom nećete biti vidljivi korisnicima."}
                        {onboardingStep === 3 && "Kad ste dostupni, primáte nove zahteve u svom radijusu."}
                      </p>
                      <div className="onboarding-card__actions">
                        {onboardingStep === 1 && (
                          <button className="btn btn--primary" onClick={() => navigate("/dashboard/profile")}>
                            Nastavi na delatnosti
                          </button>
                        )}
                        {onboardingStep === 2 && (
                          <button className="btn btn--primary" onClick={() => navigate("/dashboard/services")}>
                            Nastavi na cene
                          </button>
                        )}
                        {onboardingStep === 3 && (
                          <>
                            <button className="btn btn--primary" onClick={() => void toggleHelperOnline()}>
                              Uključi dostupnost
                            </button>
                            <button className="btn btn--ghost" onClick={finishOnboarding}>
                              Kasnije
                            </button>
                          </>
                        )}
                      </div>
                    </section>
                  )}
                  {!onboardingStep && missingServiceLabels.length > 0 && (
                    <div className="setup-banner setup-banner--info">
                      <div>
                        <strong>Nedostaje cena za neke poslove</strong>
                        <p>
                          Imate poslove bez objavljene usluge: {missingServiceLabels.join(", ")}.
                          Objavite cenu da budete vidljivi za te zahteve.
                        </p>
                      </div>
                      <button className="btn btn--primary" onClick={() => navigate("/dashboard/services")}>
                        Objavi cene
                      </button>
                    </div>
                  )}
                  <div className="metric-grid metric-grid--stats">
                    <article>
                      <span>Aktivni</span>
                      <strong>{helperStats.active}</strong>
                      <small>Trenutno u radu</small>
                    </article>
                    <article>
                      <span>Završeni</span>
                      <strong>{helperStats.completed}</strong>
                      <small>Uspešno zatvoreni</small>
                    </article>
                    <article>
                      <span>Otkazani</span>
                      <strong>{helperStats.cancelled}</strong>
                      <small>Prekinuti poslovi</small>
                    </article>
                    <article>
                      <span>Ovaj mesec</span>
                      <strong>{helperStats.thisMonth}</strong>
                      <small>Prihvaćeno u mesecu</small>
                    </article>
                    <article>
                      <span>Ocena</span>
                      <strong>
                        {formatProviderRating(helperProfile.ratingAverage, helperProfile.ratingCount)}
                      </strong>
                      <small>Prosek od klijenata</small>
                    </article>
                    <button
                      type="button"
                      className="metric-grid__action"
                      onClick={() => navigate("/dashboard/services")}
                    >
                      <span>Usluge</span>
                      <strong>{providerServices.filter((item) => item.active).length}</strong>
                      <small>Aktivne · otvori</small>
                    </button>
                    <button
                      type="button"
                      className="metric-grid__action"
                      onClick={() => navigate("/dashboard/wallet")}
                    >
                      <span>Novčanik</span>
                      <strong>{wallet ? wallet.availableCredits.toLocaleString(APP_LOCALE) : "—"}</strong>
                      <small>RSD · otvori</small>
                    </button>
                  </div>

                  <section className="dashboard-card dashboard-card--inbox">
                    <div className="dashboard-card__head">
                      <div>
                        <span className="form-kicker">Stižu vam</span>
                        <h3>Oglasi klijenata</h3>
                        <p className="dashboard-card__lede">
                          Pregledajte opis i fotografije, pa prihvatite ili predložite korekciju.
                          {subscriptionPlan === "FREE_CREDITS"
                            ? " Na besplatnom planu prihvatanje rezerviše proviziju iz kredita."
                            : " Na vašem planu nema provizije na poslove."}
                        </p>
                      </div>
                      <button className="icon-button" onClick={() => void refreshOpenRequests()} aria-label="Osveži nove poslove">↻</button>
                    </div>
                    {(helperOnline ? openRequests.length > 0 : openRequests.some((item) => Boolean(item.scheduledAt)))
                      || inboxKindFilter !== "all" ? (
                      <ListFilterBar
                        label="Tip oglasa"
                        value={inboxKindFilter}
                        onChange={setInboxKindFilter}
                        options={[
                          { value: "all", label: "Svi" },
                          { value: "urgent", label: "Hitno" },
                          { value: "scheduled", label: "Zakazano" },
                        ]}
                      />
                    ) : null}
                    {!helperOnline && (
                      <div className="empty-state empty-state--premium">
                        <strong>Hitni poslovi su pauzirani</strong>
                        <p>Uključite dostupnost za hitne pozive. Zakazane termine i dalje možete potvrditi.</p>
                      </div>
                    )}
                    {helperOnline && needsHelperSetup && (
                      <div className="empty-state empty-state--premium">
                        <strong>Nedostaje usluga</strong>
                        <p>Objavite bar jednu aktivnu uslugu da vas klijenti vide.</p>
                      </div>
                    )}
                    {monthlyLimitReached ? (
                      <div className="empty-state empty-state--premium">
                        <strong>Dostignuto je mesečno ograničenje besplatnog plana</strong>
                        <p>
                          Ovog meseca ste prihvatili {subscriptionUsage.acceptedThisMonth} od {subscriptionUsage.limit} poslova.
                          Novi oglasi su skriveni do sledećeg meseca. Za neograničeno primanje zahteva izaberite PRO ili Zone partner.
                        </p>
                        <button className="btn btn--primary" onClick={() => navigate("/dashboard/plans")}>
                          Pogledaj planove
                        </button>
                      </div>
                    ) : helperOnline && !needsHelperSetup && openRequests.length === 0 && (
                      <div className="empty-state empty-state--premium">
                        <strong>Nema novih oglasa</strong>
                        <p>Ostanite dostupni — novi poslovi će se pojaviti ovde.</p>
                      </div>
                    )}
                    {openRequests.length > 0 && inboxList.length === 0 && (
                      <div className="empty-state empty-state--premium">
                        <strong>Nema oglasa za filter</strong>
                        <p>Promenite tip (hitno / zakazano) da vidite ostale oglase.</p>
                      </div>
                    )}
                    <div className="offer-stack">
                      {inboxPaged.items.map((item) => {
                        const distanceKm = haversineKm(
                          location.latitude,
                          location.longitude,
                          item.latitude,
                          item.longitude
                        );
                        const relative = formatRelativeShort(item.createdAt, inboxClock);
                        const isFresh = freshRequestIds.includes(item.id);
                        const photos = item.intakePhotos?.length
                          ? item.intakePhotos
                          : [];
                        const blurb = intakeOfferBlurb(item.intakeAnswers);
                        return (
                          <article
                            className={isFresh ? "offer-card offer-card--new" : "offer-card"}
                            key={item.id}
                          >
                            <div className="offer-card__media" aria-hidden={photos.length === 0}>
                              {photos[0] ? (
                                <img src={photos[0]} alt="" />
                              ) : (
                                <div className="offer-card__placeholder">
                                  <span>{categoryLabel(catalogJobs, item.category).slice(0, 1)}</span>
                                  <small>Bez fotografije</small>
                                </div>
                              )}
                              {photos.length > 1 && (
                                <em className="offer-card__photo-count">+{photos.length - 1}</em>
                              )}
                            </div>
                            <div className="offer-card__body">
                              <div className="offer-card__topline">
                                <div>
                                  <strong>{categoryLabel(catalogJobs, item.category)}</strong>
                                  <small>
                                    {formatDistanceKm(distanceKm)}
                                    {relative ? ` · ${relative}` : ""}
                                    {item.scheduledAt
                                      ? ` · termin ${new Date(item.scheduledAt).toLocaleString(APP_LOCALE, {
                                          day: "numeric",
                                          month: "short",
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })}`
                                      : item.etaMinutes != null
                                        ? ` · ETA ${item.etaMinutes} min`
                                        : " · hitno"}
                                  </small>
                                </div>
                                <div className="offer-card__price">
                                  <strong>{item.quoteAmount.toLocaleString(APP_LOCALE)}</strong>
                                  <small>{item.currency || "RSD"}</small>
                                </div>
                              </div>
                              {blurb ? (
                                <p className="offer-card__blurb">{blurb}</p>
                              ) : (
                                <p className="offer-card__blurb offer-card__blurb--muted">
                                  Klijent nije ostavio dodatni opis.
                                </p>
                              )}
                              {item.proposedQuoteStatus === "PENDING" && (
                                <p className="note note--warn">
                                  Korekcija poslata
                                  {item.proposedQuoteAmount != null
                                    ? ` (${item.proposedQuoteAmount.toLocaleString(APP_LOCALE)} RSD)`
                                    : ""}
                                  . Čeka se odgovor klijenta.
                                </p>
                              )}
                              <button
                                type="button"
                                className="btn btn--secondary btn--block"
                                onClick={() => openInboxRequest(item.id)}
                              >
                                Pregledaj oglas
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    <ListPager
                      page={inboxPaged.page}
                      totalPages={inboxPaged.totalPages}
                      total={inboxPaged.total}
                      onChange={setInboxPage}
                      label="Stranice oglasa"
                    />
                  </section>
                </>
              )}

              {dashboardTab === "calendar" && (
                <section className="dashboard-card dashboard-card--calendar">
                  <div className="dashboard-card__head dashboard-card__head--stack">
                    <div>
                      <span className="form-kicker">Zakazano</span>
                      <h3>Nedeljni kalendar</h3>
                      <p className="dashboard-card__lede">
                        Termini koje ste potvrdili. Pomeranje menja vreme; novi termini stižu u „Pregled poslova“.
                      </p>
                    </div>
                    <div className="calendar-nav" role="group" aria-label="Nedelja">
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => setCalendarWeekStart((current) => addDays(current, -7))}
                      >
                        ←
                      </button>
                      <strong className="calendar-nav__range">
                        {calendarWeekStart.toLocaleDateString(APP_LOCALE, { day: "numeric", month: "short" })}
                        {" – "}
                        {addDays(calendarWeekStart, 6).toLocaleDateString(APP_LOCALE, { day: "numeric", month: "short" })}
                      </strong>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => setCalendarWeekStart((current) => addDays(current, 7))}
                      >
                        →
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => void refreshHelperCalendar()}
                        aria-label="Osveži kalendar"
                      >
                        ↻
                      </button>
                    </div>
                  </div>
                  {calendarBusy && <p className="note">Učitavam kalendar…</p>}
                  {!calendarBusy && calendarAppointments.length === 0 && (
                    <p className="calendar-empty-hint">Nema termina ove nedelje — slobodni dani su označeni ispod.</p>
                  )}
                  <div className="calendar-week">
                    {Array.from({ length: 7 }, (_, index) => {
                      const day = addDays(calendarWeekStart, index);
                      const dayKey = day.toDateString();
                      const items = calendarAppointments.filter((item) =>
                        item.scheduledAt
                          ? new Date(item.scheduledAt).toDateString() === dayKey
                          : false
                      );
                      return (
                        <article className="calendar-day" key={dayKey}>
                          <header>
                            <strong>{WEEKDAY_LABELS[day.getDay()]}</strong>
                            <span>{day.toLocaleDateString(APP_LOCALE, { day: "numeric", month: "short" })}</span>
                          </header>
                          <div className="calendar-day__body">
                            {items.length === 0 ? (
                              <p className="calendar-day__empty">Slobodno</p>
                            ) : (
                              items.map((item) => (
                                <div className="calendar-event" key={item.id}>
                                  <div className="calendar-event__top">
                                    <strong>
                                      {item.scheduledAt
                                        ? new Date(item.scheduledAt).toLocaleTimeString(APP_LOCALE, {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })
                                        : "—"}
                                    </strong>
                                    <em>{item.quoteAmount.toLocaleString(APP_LOCALE)} RSD</em>
                                  </div>
                                  <span className="calendar-event__title" title={categoryLabel(catalogJobs, item.category)}>
                                    {categoryLabel(catalogJobs, item.category)}
                                  </span>
                                  <small className="calendar-event__status">{item.status}</small>
                                  {rescheduleId === item.id ? (
                                    <div className="calendar-event__reschedule">
                                      <div className="calendar-event__reschedule-fields">
                                        <label>
                                          <span>Datum</span>
                                          <input
                                            type="date"
                                            value={rescheduleValue.slice(0, 10)}
                                            onChange={(event) => {
                                              const time = rescheduleValue.slice(11, 16) || "09:00";
                                              setRescheduleValue(`${event.target.value}T${time}`);
                                            }}
                                          />
                                        </label>
                                        <label>
                                          <span>Vreme</span>
                                          <input
                                            type="time"
                                            value={rescheduleValue.slice(11, 16) || ""}
                                            onChange={(event) => {
                                              const date = rescheduleValue.slice(0, 10) || new Date().toISOString().slice(0, 10);
                                              setRescheduleValue(`${date}T${event.target.value}`);
                                            }}
                                          />
                                        </label>
                                      </div>
                                      <div className="calendar-event__reschedule-actions">
                                        <button
                                          type="button"
                                          className="btn btn--primary btn--sm"
                                          disabled={helperBusyId === item.id || rescheduleValue.length < 16}
                                          onClick={() => void rescheduleAppointment(item.id)}
                                        >
                                          Sačuvaj
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn--ghost btn--sm"
                                          onClick={() => {
                                            setRescheduleId(null);
                                            setRescheduleValue("");
                                          }}
                                        >
                                          Otkaži
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    !["COMPLETED", "CANCELLED"].includes(item.status) && (
                                      <button
                                        type="button"
                                        className="btn btn--ghost btn--sm calendar-event__move"
                                        onClick={() => {
                                          setRescheduleId(item.id);
                                          if (!item.scheduledAt) {
                                            setRescheduleValue("");
                                            return;
                                          }
                                          const date = new Date(item.scheduledAt);
                                          const pad = (value: number) => String(value).padStart(2, "0");
                                          setRescheduleValue(
                                            `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
                                          );
                                        }}
                                      >
                                        Pomeri
                                      </button>
                                    )
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {dashboardTab === "requests" && (
                <section className="dashboard-card">
                  <div className="dashboard-card__head dashboard-card__head--stack">
                    <div>
                      <span className="form-kicker">Prihvaćeno</span>
                      <h3>Moji zahtevi</h3>
                      <p className="dashboard-card__lede">
                        Ovde su poslovi koje ste prihvatili: poziv klijentu, završetak i status.
                        RESERVE pri prihvatanju, CAPTURE po završetku.
                      </p>
                    </div>
                    <button className="icon-button" onClick={() => void refreshHelperRequests()} aria-label="Osveži moje zahteve">↻</button>
                  </div>
                  {helperRequests.length > 0 && (
                    <ListFilterBar
                      label="Status zahteva"
                      value={helperRequestStatusFilter}
                      onChange={setHelperRequestStatusFilter}
                      options={[
                        { value: "all", label: "Svi" },
                        { value: "active", label: "Aktivni" },
                        { value: "completed", label: "Završeni" },
                        { value: "cancelled", label: "Otkazani" },
                      ]}
                    />
                  )}
                  {helperRequests.length === 0 && (
                    <div className="empty-state empty-state--premium">
                      <strong>Još nema zahteva</strong>
                      <p>Kad prihvatite oglas iz „Pregled poslova“, pojaviće se ovde.</p>
                    </div>
                  )}
                  {helperRequests.length > 0 && helperRequestsFiltered.length === 0 && (
                    <div className="empty-state empty-state--premium">
                      <strong>Nema zahteva za filter</strong>
                      <p>Promenite status filter da vidite druge zahteve.</p>
                    </div>
                  )}
                  <div className="request-stack">
                    {helperRequestsPaged.items.map((item) => (
                      <article className="request-card" key={item.id}>
                        <div className="request-card__main">
                          <span className="request-row__icon">{categoryLabel(catalogJobs, item.category).slice(0, 1)}</span>
                          <div>
                            <strong>{categoryLabel(catalogJobs, item.category)}</strong>
                            <small>
                              {item.scheduledAt
                                ? `Termin ${new Date(item.scheduledAt).toLocaleString(APP_LOCALE, {
                                    day: "numeric",
                                    month: "short",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}`
                                : new Date(item.createdAt).toLocaleDateString(APP_LOCALE)}
                            </small>
                          </div>
                          <span className={`request-status request-status--${item.status.toLowerCase()}`}>{item.status}</span>
                          <div className="request-row__price">
                            <strong>{item.quoteAmount.toLocaleString(APP_LOCALE)}</strong>
                            <small>RSD</small>
                          </div>
                        </div>
                        {!["COMPLETED", "CANCELLED", "MATCHING"].includes(item.status) && (
                          <div className="request-card__actions request-card__actions--stack">
                            {helperCustomerPhones[item.id] && (
                              <a
                                className="btn btn--secondary btn--sm request-card__call"
                                href={`tel:${helperCustomerPhones[item.id]}`}
                              >
                                Pozovi klijenta · {helperCustomerPhones[item.id]}
                              </a>
                            )}
                            <button
                              type="button"
                              className="btn btn--primary request-card__complete"
                              disabled={helperBusyId === item.id}
                              onClick={() => void selfCompleteRequest(item.id)}
                            >
                              {helperBusyId === item.id
                                ? "..."
                                : item.scheduledAt
                                  ? "Završi termin"
                                  : "Završi posao"}
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                  <ListPager
                    page={helperRequestsPaged.page}
                    totalPages={helperRequestsPaged.totalPages}
                    total={helperRequestsPaged.total}
                    onChange={setHelperRequestsPage}
                    label="Stranice zahteva"
                  />
                </section>
              )}

              {dashboardTab === "services" && (
                <div className="dashboard-grid dashboard-grid--services">
                  {onboardingStep && (
                    <div className="onboarding-inline field--wide">
                      <SetupProgress step={onboardingStep === 1 ? 1 : 2} />
                      <p className="note">Korak 2: objavite bar jednu uslugu sa cenom, zatim uključite dostupnost.</p>
                    </div>
                  )}
                  <section className="dashboard-card dashboard-card--service-form">
                    <div className="dashboard-card__head">
                      <div>
                        <span className="form-kicker">Nova ponuda</span>
                        <h3>Dodaj uslugu</h3>
                        <p className="dashboard-card__lede">
                          Jedna usluga = jedan posao iz kataloga. Opis i model cene su obavezni.
                        </p>
                      </div>
                    </div>
                    <div className="service-form">
                      <label className="field">
                        <span>Usluga <em>(obavezno)</em></span>
                        <select
                          value={serviceCategory}
                          onChange={(e) => {
                            setServiceCategory(e.target.value);
                            setServiceDescription("");
                            setServicePrice("");
                          }}
                        >
                          <option value="">Izaberite uslugu…</option>
                          {catalogJobs
                            .filter((item) =>
                              (profileCategories.length ? profileCategories : helperProfile.acceptedCategories)
                                .includes(item.code)
                            )
                            .map((item) => {
                              const alreadyOffered = providerServices.some((service) =>
                                service.active && categoryFromServiceName(catalogJobs, service.name)?.code === item.code
                              );
                              return (
                                <option key={item.value} value={item.value} disabled={alreadyOffered}>
                                  {item.label} — {item.hint}{alreadyOffered ? " (već objavljeno)" : ""}
                                </option>
                              );
                            })}
                        </select>
                      </label>
                      {(profileCategories.length ? profileCategories : helperProfile.acceptedCategories).length === 0 && (
                        <p className="note">Najpre izaberite veštine na profilu, zatim ovde objavite cenu za svaku.</p>
                      )}

                      {serviceCategory && (
                        <>
                          <label className="field">
                            <span>Opis <em>(obavezno)</em></span>
                            <textarea
                              value={serviceDescription}
                              onChange={(e) => setServiceDescription(e.target.value)}
                              placeholder={catalogJobs.find((item) => item.value === serviceCategory)?.hint ?? "Šta korisnik dobija..."}
                              maxLength={1000}
                              rows={3}
                              required
                            />
                          </label>
                          <label className="field">
                            <span>Model cene</span>
                            <select
                              value={servicePricingModel}
                              onChange={(e) => setServicePricingModel(e.target.value as ServicePricingModel)}
                            >
                              <option value="FIXED">Fiksna (dolazak + osnovni zahvat)</option>
                              <option value="FROM">Od (okvirna početna)</option>
                              <option value="RANGE">Raspon od–do</option>
                            </select>
                          </label>
                          <label className="field">
                            <span>{servicePricingModel === "FIXED" ? "Cena (RSD)" : "Cena od (RSD)"} <em>(obavezno)</em></span>
                            <input
                              type="number"
                              min={1}
                              max={1000000}
                              value={servicePrice}
                              onChange={(e) => setServicePrice(e.target.value === "" ? "" : Number(e.target.value))}
                              placeholder="npr. 2000"
                              required
                            />
                          </label>
                          {servicePricingModel === "RANGE" && (
                            <label className="field">
                              <span>Cena do (RSD) <em>(obavezno)</em></span>
                              <input
                                type="number"
                                min={1}
                                max={1000000}
                                value={servicePriceTo}
                                onChange={(e) => setServicePriceTo(e.target.value === "" ? "" : Number(e.target.value))}
                                placeholder="npr. 6000"
                              />
                            </label>
                          )}
                          <label className="field">
                            <span>Šta je uključeno</span>
                            <input
                              value={serviceIncludesNote}
                              onChange={(e) => setServiceIncludesNote(e.target.value)}
                              placeholder="npr. Dolazak i osnovni zahvat"
                            />
                          </label>
                          <label className="field">
                            <span>Šta se doplaćuje</span>
                            <input
                              value={serviceExcludesNote}
                              onChange={(e) => setServiceExcludesNote(e.target.value)}
                              placeholder="npr. Delovi i dodatni rad uz potvrdu"
                            />
                          </label>
                          <button
                            className="btn btn--primary btn--block"
                            onClick={addProviderService}
                            disabled={
                              loading
                              || !serviceCategory
                              || !serviceDescription.trim()
                              || servicePrice === ""
                              || Number(servicePrice) <= 0
                              || (servicePricingModel === "RANGE" && (servicePriceTo === "" || Number(servicePriceTo) < Number(servicePrice)))
                            }
                          >
                            {loading ? "Dodajem..." : "Objavi uslugu"}
                          </button>
                        </>
                      )}
                      <CatalogProposalForm
                        verticals={catalogVerticals}
                        onChanged={() => void refreshProviderServices()}
                      />
                    </div>
                  </section>

                  <section className="dashboard-card dashboard-card--services-list">
                    <div className="dashboard-card__head">
                      <div>
                        <span className="form-kicker">Cenovnik</span>
                        <h3>Moje usluge</h3>
                        <p className="dashboard-card__lede">
                          Cene koje vide klijenti. Fiksno, „od“ ili raspon — jasno i bez iznenađenja.
                        </p>
                      </div>
                      <span className="status-chip">
                        {providerServices.filter((item) => item.active).length} aktivnih · {providerServices.length} ukupno
                      </span>
                    </div>
                    {providerServices.length > 0 && (
                      <ListFilterBar
                        label="Status usluga"
                        value={servicesActiveFilter}
                        onChange={setServicesActiveFilter}
                        options={[
                          { value: "all", label: "Sve" },
                          { value: "active", label: "Aktivne" },
                          { value: "inactive", label: "Neaktivne" },
                        ]}
                      />
                    )}
                    {providerServices.length === 0 && (
                      <div className="empty-state empty-state--premium">
                        <strong>Još nema usluga</strong>
                        <p>Objavite prvu uslugu da vas vozači vide u katalogu.</p>
                      </div>
                    )}
                    {providerServices.length > 0 && servicesFiltered.length === 0 && (
                      <div className="empty-state empty-state--premium">
                        <strong>Nema usluga za filter</strong>
                        <p>Promenite filter da vidite ostale usluge.</p>
                      </div>
                    )}
                    <div className="service-list-stack">
                      {servicesPaged.items.map((service) => (
                        <article className={`service-card${service.active ? "" : " service-card--off"}`} key={service.id}>
                          <div className="service-card__body">
                            <div className="service-card__title">
                              <strong>{service.name}</strong>
                              <span className={service.active ? "status-chip status-chip--on" : "status-chip"}>
                                {service.active ? "Aktivna" : "Neaktivna"}
                              </span>
                            </div>
                            <p>{service.description || "Bez dodatnog opisa"}</p>
                          </div>
                          <div className="service-card__footer">
                            {editingServiceId === service.id ? (
                              <div className="service-card__price-edit">
                                <input
                                  type="number"
                                  min={1}
                                  step={50}
                                  value={editingServicePrice}
                                  onChange={(e) =>
                                    setEditingServicePrice(
                                      e.target.value === "" ? "" : Number(e.target.value)
                                    )
                                  }
                                  aria-label="Nova cena usluge"
                                />
                                <span>RSD</span>
                                <button
                                  className="btn btn--primary btn--sm"
                                  disabled={loading || editingServicePrice === ""}
                                  onClick={() =>
                                    void updateServicePrice(
                                      service,
                                      Number(editingServicePrice)
                                    )
                                  }
                                >
                                  Sačuvaj
                                </button>
                                <button
                                  className="btn btn--ghost btn--sm"
                                  onClick={() => {
                                    setEditingServiceId(null);
                                    setEditingServicePrice("");
                                  }}
                                >
                                  Otkaži
                                </button>
                              </div>
                            ) : (
                              <div className="service-card__price">
                                <strong>{formatServicePrice(service)}</strong>
                                <span>{service.pricingModel === "FIXED" || !service.pricingModel ? "RSD" : ""}</span>
                                <button
                                  type="button"
                                  className="service-card__price-edit-btn"
                                  onClick={() => {
                                    setEditingServiceId(service.id);
                                    setEditingServicePrice(service.priceRsd);
                                  }}
                                >
                                  Izmeni
                                </button>
                              </div>
                            )}
                            <div className="service-card__actions">
                              <button
                                className={service.active ? "btn btn--ghost btn--sm" : "btn btn--secondary btn--sm"}
                                onClick={() => void toggleProviderService(service)}
                              >
                                {service.active ? "Deaktiviraj" : "Aktiviraj"}
                              </button>
                              <button
                                className="btn btn--danger btn--sm"
                                onClick={() => void deleteProviderService(service.id)}
                              >
                                Obriši
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                    <ListPager
                      page={servicesPaged.page}
                      totalPages={servicesPaged.totalPages}
                      total={servicesPaged.total}
                      onChange={setServicesPage}
                      label="Stranice usluga"
                    />
                  </section>
                </div>
              )}

              {dashboardTab === "profile" && (
                <div className="profile-page">
                  {onboardingStep && (
                    <div className="onboarding-inline">
                      <SetupProgress step={onboardingStep === 1 ? 1 : onboardingStep} />
                      <p className="note">Korak 1: izaberite delatnosti i poslove, sačuvajte profil, pa objavite cene.</p>
                    </div>
                  )}
                  <section className="dashboard-card profile-hero">
                    <div className="profile-hero__media">
                      <label className={loading ? "profile-photo profile-photo--busy" : "profile-photo"}>
                        <ProfileAvatar
                          name={profileName.trim() || helperProfile.name}
                          avatarUrl={helperProfile.avatarUrl}
                          className="profile-photo__image"
                        />
                        <span className="profile-photo__overlay">
                          {loading ? "Čuvam..." : helperProfile.avatarUrl ? "Promeni" : "Dodaj sliku"}
                        </span>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/*"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void uploadHelperAvatar(file);
                          }}
                        />
                      </label>
                      {helperProfile.avatarUrl && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={loading}
                          onClick={() => void removeHelperAvatar()}
                        >
                          Ukloni sliku
                        </button>
                      )}
                      <p className="profile-photo__hint">Korisnici vide ovu sliku dok čekaju i prate vaš dolazak.</p>
                    </div>

                    <div className="profile-hero__copy">
                      <span className="form-kicker">Javni profil</span>
                      <h3>{profileName.trim() || helperProfile.name}</h3>
                      <p className="profile-hero__role">{providerRoleLabel(helperProfile.type, helperProfile.tier)}</p>
                      <div className="profile-hero__status">
                        <button
                          type="button"
                          className="profile-hero__plan"
                          onClick={() => navigate("/dashboard/plans")}
                        >
                          Plan: {subscriptionPlan === "PRO_MONTHLY" ? "PRO" : subscriptionPlan === "ZONE_PARTNER" ? "Zone partner" : "Besplatni"}
                        </button>
                        <div className="profile-hero__meta">
                          <span>{helperOnline ? "Dostupan" : "Nedostupan"}</span>
                          <i />
                          <span>
                            {formatProviderRating(helperProfile.ratingAverage, helperProfile.ratingCount)}
                          </span>
                          <i />
                          <span>{profileRadius} km</span>
                        </div>
                      </div>
                      {profileServiceArea.trim() && (
                        <p className="profile-hero__area">{profileServiceArea.trim()}</p>
                      )}
                    </div>
                  </section>

                  <div className="profile-page__grid">
                    <section className="dashboard-card dashboard-card--profile">
                      <div className="dashboard-card__head">
                        <div>
                          <span className="form-kicker">Podaci</span>
                          <h3>Izmena profila</h3>
                        </div>
                      </div>
                      <div className="profile-hours-cta">
                        <button
                          type="button"
                          className="btn btn--secondary btn--block"
                          onClick={() => {
                            void refreshHelperAvailability();
                            setHoursOpen(true);
                          }}
                        >
                          Postavi radno vreme
                        </button>
                        <small>
                          {availabilityDefault
                            ? "Trenutno: podrazumevano Pon–Sub 09–17"
                            : `Trenutno: ${availabilityWindows.length} radnih dana`}
                        </small>
                      </div>
                      {needsSkillsSetup && (
                        <div className="setup-banner setup-banner--inline">
                          <div>
                            <strong>Obavezno</strong>
                            <p>Izaberite bar jednu veštinu da biste mogli da primate zahteve.</p>
                          </div>
                        </div>
                      )}
                      <div className="profile-edit-grid">
                        <label className="field">
                          <span>Ime / naziv</span>
                          <input value={profileName} onChange={(e) => setProfileName(e.target.value)} maxLength={80} />
                        </label>
                        <label className="field">
                          <span>Područje rada</span>
                          <input
                            value={profileServiceArea}
                            onChange={(e) => setProfileServiceArea(e.target.value)}
                            placeholder="npr. Novi Beograd i Zemun"
                            maxLength={120}
                          />
                        </label>
                        <label className="field field--wide">
                          <span>O meni</span>
                          <textarea
                            value={profileBio}
                            onChange={(e) => setProfileBio(e.target.value)}
                            placeholder="Iskustvo, oprema, radno vreme..."
                            maxLength={1000}
                            rows={4}
                          />
                        </label>
                        <label className="field">
                          <span>Radijus usluge (km)</span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={profileRadius}
                            onChange={(e) => setProfileRadius(Number(e.target.value) || 15)}
                          />
                        </label>
                        <CatalogSearchPicker
                          className="field field--wide"
                          label={<>Delatnosti <em>(obavezno)</em></>}
                          options={catalogVerticals}
                          selected={profileVerticalCodes}
                          searchPlaceholder="Pretraži delatnosti…"
                          emptyHint="Izaberite bar jednu delatnost."
                          resolveLabel={(code) => catalogVerticals.find((item) => item.code === code)?.label ?? code}
                          onChange={(next) => {
                            setProfileVerticalCodes(next);
                            setProfileCategories((current) =>
                              current.filter((code) =>
                                catalogJobs.some((job) => job.code === code && next.includes(job.verticalCode))
                              )
                            );
                          }}
                        />
                        <CatalogSearchPicker
                          className="field field--wide"
                          label={<>Poslovi <em>(obavezno)</em></>}
                          options={profileJobOptions.map((job) => ({
                            code: job.code,
                            label: job.label,
                            hint: job.hint,
                            groupCode: job.verticalCode,
                            groupLabel: catalogVerticals.find((item) => item.code === job.verticalCode)?.label ?? job.verticalCode,
                          }))}
                          selected={profileCategories}
                          disabled={profileVerticalCodes.length === 0}
                          searchPlaceholder="Pretraži poslove…"
                          emptyHint="Izaberite bar jedan posao."
                          resolveLabel={(code) => categoryLabel(catalogJobs, code)}
                          onChange={setProfileCategories}
                        />
                      </div>
                      <div className="profile-edit-actions">
                        <button
                          className="btn btn--primary"
                          onClick={saveHelperProfile}
                          disabled={loading || profileName.trim().length < 2 || profileVerticalCodes.length === 0 || profileCategories.length === 0}
                        >
                          {loading ? "Čuvam..." : "Sačuvaj profil"}
                        </button>
                      </div>
                    </section>

                    <ProviderDocuments />
                  </div>
                </div>
              )}

              {dashboardTab === "wallet" && (
                <section className="dashboard-card wallet-card dashboard-card--wallet">
                  <div className="dashboard-card__head">
                    <div>
                      <span className="form-kicker">Krediti · gotovina na terenu</span>
                      <h3>Novčanik</h3>
                      <p className="dashboard-card__lede">
                        {subscriptionPlan === "FREE_CREDITS"
                          ? "Klijent plaća gotovinom. Na besplatnom planu platforma rezerviše proviziju iz kredita (RESERVE → CAPTURE)."
                          : "Klijent plaća gotovinom. Na vašem planu nema provizije na poslove."}
                      </p>
                    </div>
                    <span className="status-chip status-chip--warn">DEMO dopuna</span>
                    <button className="icon-button" onClick={() => void refreshWallet()} aria-label="Osveži novčanik">↻</button>
                  </div>
                  <div className="detail-table detail-table--compact">
                    <div className="detail-table__row">
                      <span>Dostupno</span>
                      <strong className="detail-table__accent">
                        {wallet ? `${wallet.availableCredits.toLocaleString(APP_LOCALE)} RSD` : "—"}
                      </strong>
                    </div>
                    <div className="detail-table__row">
                      <span>Rezervisano (RESERVE)</span>
                      <strong>
                        {wallet ? `${wallet.reservedCredits.toLocaleString(APP_LOCALE)} RSD` : "—"}
                      </strong>
                    </div>
                  </div>
                  <p className="wallet-card__note">
                    {subscriptionPlan === "FREE_CREDITS" ? (
                      <>
                        Besplatni plan: provizija 15%, najmanje 200 RSD, rezerviše se pri prihvatanju i skida po završetku.
                        Provizija se obračunava prema planu koji je aktivan u trenutku završetka posla.
                        Primer:{" "}
                        {(() => {
                          const sample =
                            providerServices.find((item) => item.active)?.priceRsd
                            ?? providerServices[0]?.priceRsd
                            ?? 3000;
                          return `${sample.toLocaleString(APP_LOCALE)} RSD → ${commissionEstimate(sample).toLocaleString(APP_LOCALE)} RSD`;
                        })()}
                        .
                      </>
                    ) : (
                      <>
                        Plan {subscriptionPlan === "PRO_MONTHLY" ? "PRO" : "Zone partner"}: nema provizije na poslove.
                        Provizija se obračunava prema planu koji je aktivan u trenutku završetka posla.
                      </>
                    )}
                  </p>
                  <p className="wallet-card__warn">
                    Telefon klijenta je zaključan do ASSIGNED. Dogovor van aplikacije = rizik za flag naloga.
                  </p>
                  <div className="wallet-card__actions">
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        openTopupSim();
                      }}
                      disabled={loading || !helperProfile}
                    >
                      Dopuni kredite
                    </button>
                  </div>
                  <p className="wallet-card__note">
                    Dopuna je <strong>simulacija</strong> (bez prave naplate). Koristi se za test rezervacije provizije.
                    U produkciji: gotovina klijentu, krediti = saldo za RESERVE/CAPTURE.
                  </p>
                  {walletLedger.length > 0 && (
                    <div className="wallet-ledger">
                      <span className="form-kicker">Poslednje stavke</span>
                      <ListFilterBar
                        label="Tip stavke"
                        className="list-filters--compact"
                        value={walletLedgerTypeFilter}
                        onChange={setWalletLedgerTypeFilter}
                        options={[
                          { value: "all", label: "Sve" },
                          { value: "TOPUP", label: "Dopuna" },
                          { value: "RESERVE", label: "Rezervacija" },
                          { value: "CAPTURE", label: "Provizija" },
                          { value: "REFUND", label: "Povraćaj" },
                          { value: "WELCOME_BONUS", label: "Bonus" },
                          { value: "PENALTY", label: "Penal" },
                        ]}
                      />
                      {walletLedgerFiltered.length === 0 ? (
                        <p className="note">Nema stavki za izabrani tip.</p>
                      ) : null}
                      <ul>
                        {walletLedgerPaged.items.map((entry) => (
                          <li key={entry.id}>
                            <span>
                              <strong>{ledgerEntryLabel(entry.entryType)}</strong>
                              <small>
                                {new Date(entry.createdAt).toLocaleString(APP_LOCALE, {
                                  day: "2-digit",
                                  month: "2-digit",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </small>
                            </span>
                            <em>{entry.amountRsd.toLocaleString(APP_LOCALE)} RSD</em>
                          </li>
                        ))}
                      </ul>
                      <ListPager
                        page={walletLedgerPaged.page}
                        totalPages={walletLedgerPaged.totalPages}
                        total={walletLedgerPaged.total}
                        onChange={setWalletLedgerPage}
                        label="Stranice novčanika"
                      />
                    </div>
                  )}
                </section>
              )}

              {dashboardTab === "plans" && helperProfile && (
                <SubscriptionPlans
                  activePlan={subscriptionPlan}
                  activeTo={subscriptionActiveTo}
                  acceptedThisMonth={subscriptionUsage?.acceptedThisMonth}
                  monthlyLimit={subscriptionUsage?.limit}
                  providerId={helperProfile.id}
                  busy={loading}
                  onActivate={saveSubscriptionPlan}
                />
              )}
            </div>
          </section>
        )}
      </main>

      {(() => {
        const preview = expandedInboxId && !monthlyLimitReached
          ? openRequests.find((item) => item.id === expandedInboxId)
          : undefined;
        if (!preview) return null;
        const distanceKm = haversineKm(
          location.latitude,
          location.longitude,
          preview.latitude,
          preview.longitude
        );
        return (
          <OfferPreviewModal
            item={preview}
            title={categoryLabel(catalogJobs, preview.category)}
            distanceLabel={formatDistanceKm(distanceKm)}
            relativeLabel={formatRelativeShort(preview.createdAt, inboxClock) ?? ""}
            busy={helperBusyId === preview.id}
            proposeAmount={proposeAmount}
            proposeReason={proposeReason}
            onProposeAmountChange={setProposeAmount}
            onProposeReasonChange={setProposeReason}
            onAccept={() => void acceptAsHelper(preview.id)}
            onDecline={() => void declineAsHelper(preview.id)}
            onPropose={() => void proposeQuoteRevision(preview.id, preview.quoteAmount)}
            onClose={() => setExpandedInboxId(null)}
          />
        );
      })()}

      {customerOtpOpen && createPortal(
        <div
          className="request-modal-backdrop customer-otp-backdrop"
          role="presentation"
          onPointerDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (customerOtpBusy) return;
            if (Date.now() - customerOtpOpenedAtRef.current < 600) return;
            setCustomerOtpOpen(false);
            setPendingSendAfterAuth(false);
          }}
        >
          <section
            className="request-modal customer-otp-modal anim-pop"
            role="dialog"
            aria-modal="true"
            aria-label="Prijava SMS kodom"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="request-modal__head request-modal__head--bar">
              <div>
                <h2>Prijava SMS kodom</h2>
                <p>
                  {customerOtpStep === "phone"
                    ? "Unesite broj telefona. Poslaćemo SMS kod za potvrdu pre slanja zahteva."
                    : `SMS kod je poslat na ${customerPhone.trim() || "vaš broj"}. Unesite 6 cifara iz poruke.`}
                </p>
              </div>
              <button
                type="button"
                className="icon-button request-modal__close"
                aria-label="Zatvori"
                disabled={customerOtpBusy}
                onClick={() => {
                  setCustomerOtpOpen(false);
                  setPendingSendAfterAuth(false);
                }}
              >
                ×
              </button>
            </div>
            {customerOtpStep === "phone" ? (
              <label className="field">
                <span>Telefon <em>(obavezno)</em></span>
                <input
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="06x xxx xxxx"
                  autoComplete="tel"
                  inputMode="tel"
                  autoFocus
                />
              </label>
            ) : (
              <label className="field">
                <span>SMS kod <em>(obavezno)</em></span>
                <input
                  value={customerOtpCode}
                  onChange={(event) => setCustomerOtpCode(event.target.value)}
                  placeholder="6 cifara"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                />
              </label>
            )}
            <div className="request-modal__actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  setCustomerOtpOpen(false);
                  setPendingSendAfterAuth(false);
                }}
              >
                Otkaži
              </button>
              {customerOtpStep === "phone" ? (
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={customerOtpBusy || !customerPhone.trim()}
                  onClick={() => void sendCustomerOtp()}
                >
                  {customerOtpBusy ? "Šaljem…" : "Pošalji kod"}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={customerOtpBusy || customerOtpCode.trim().length < 4}
                  onClick={() => void verifyCustomerOtp()}
                >
                  {customerOtpBusy ? "Proveravam…" : "Potvrdi"}
                </button>
              )}
            </div>
          </section>
        </div>,
        document.body
      )}

      {hoursOpen && helperProfile && createPortal(
        <div
          className="request-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hours-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !availabilityBusy) setHoursOpen(false);
          }}
        >
          <section className="request-modal hours-modal anim-pop">
            <header className="hours-modal__header">
              <div className="hours-modal__title">
                <span className="form-kicker">Zakazivanje</span>
                <h2 id="hours-modal-title">Radno vreme</h2>
                <p>Uključite dane i sate kada primate zakazane termine.</p>
              </div>
              <button
                type="button"
                className="icon-button request-modal__close hours-modal__close"
                aria-label="Zatvori"
                disabled={availabilityBusy}
                onClick={() => setHoursOpen(false)}
              >
                ×
              </button>
            </header>

            <div className="hours-modal__body">
              {availabilityDefault && (
                <span className="status-chip">Podrazumevano Pon–Sub 09–17</span>
              )}
              <div className="hours-presets" role="group" aria-label="Brzi raspored">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() =>
                    setAvailabilityWindows(
                      [1, 2, 3, 4, 5].map((dayOfWeek) => ({
                        dayOfWeek,
                        startMinutes: 9 * 60,
                        endMinutes: 17 * 60,
                      }))
                    )
                  }
                >
                  Pon–Pet 09–17
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() =>
                    setAvailabilityWindows(
                      [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
                        dayOfWeek,
                        startMinutes: 9 * 60,
                        endMinutes: 17 * 60,
                      }))
                    )
                  }
                >
                  Pon–Sub 09–17
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setAvailabilityWindows([])}
                >
                  Obriši sve
                </button>
              </div>
              <div className="hours-list">
                {AVAILABILITY_DAY_ORDER.map((dayOfWeek) => {
                  const window = availabilityWindows.find((item) => item.dayOfWeek === dayOfWeek);
                  const enabled = Boolean(window);
                  return (
                    <article
                      key={dayOfWeek}
                      className={enabled ? "hours-day hours-day--on" : "hours-day"}
                    >
                      <button
                        type="button"
                        className="hours-day__toggle"
                        aria-pressed={enabled}
                        aria-label={`${WEEKDAY_FULL_LABELS[dayOfWeek]} — ${enabled ? "radi" : "slobodan"}`}
                        onClick={() => {
                          if (enabled) {
                            setAvailabilityWindows((current) =>
                              current.filter((item) => item.dayOfWeek !== dayOfWeek)
                            );
                            return;
                          }
                          setAvailabilityWindows((current) =>
                            [...current, {
                              dayOfWeek,
                              startMinutes: 9 * 60,
                              endMinutes: 17 * 60,
                            }].sort(
                              (a, b) =>
                                a.dayOfWeek - b.dayOfWeek ||
                                a.startMinutes - b.startMinutes
                            )
                          );
                        }}
                      >
                        <span className="hours-day__dot" aria-hidden="true" />
                        <strong>{WEEKDAY_LABELS[dayOfWeek]}</strong>
                      </button>
                      {enabled && window ? (
                        <div className="hours-day__times">
                          <input
                            type="time"
                            aria-label={`${WEEKDAY_FULL_LABELS[dayOfWeek]} od`}
                            value={minutesToTimeInput(window.startMinutes)}
                            onChange={(event) => {
                              const startMinutes = timeInputToMinutes(event.target.value);
                              if (startMinutes == null) return;
                              setAvailabilityWindows((current) =>
                                current.map((item) =>
                                  item.dayOfWeek === dayOfWeek
                                    ? {
                                        ...item,
                                        startMinutes,
                                        endMinutes: Math.max(item.endMinutes, startMinutes + 60),
                                      }
                                    : item
                                )
                              );
                            }}
                          />
                          <span className="hours-day__sep" aria-hidden="true">–</span>
                          <input
                            type="time"
                            aria-label={`${WEEKDAY_FULL_LABELS[dayOfWeek]} do`}
                            value={minutesToTimeInput(window.endMinutes)}
                            onChange={(event) => {
                              const endMinutes = timeInputToMinutes(event.target.value);
                              if (endMinutes == null) return;
                              setAvailabilityWindows((current) =>
                                current.map((item) =>
                                  item.dayOfWeek === dayOfWeek
                                    ? {
                                        ...item,
                                        endMinutes,
                                        startMinutes: Math.min(
                                          item.startMinutes,
                                          Math.max(0, endMinutes - 60)
                                        ),
                                      }
                                    : item
                                )
                              );
                            }}
                          />
                        </div>
                      ) : (
                        <span className="hours-day__off">Isključeno</span>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>

            <footer className="hours-modal__footer">
              <button
                type="button"
                className="btn btn--ghost"
                disabled={availabilityBusy}
                onClick={() => setHoursOpen(false)}
              >
                Otkaži
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void saveHelperAvailability()}
                disabled={availabilityBusy}
              >
                {availabilityBusy ? "Čuvam..." : "Sačuvaj"}
              </button>
            </footer>
          </section>
        </div>,
        document.body
      )}

      {topupOpen && helperProfile && createPortal(
        <div
          className="request-modal-backdrop topup-sim-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="topup-sim-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeTopupSim();
          }}
        >
          <section className="request-modal topup-sim anim-pop" onClick={(event) => event.stopPropagation()}>
            <div className="request-modal__head request-modal__head--bar">
              <div>
                <span className="form-kicker">Dopuna · DEMO</span>
                <h2 id="topup-sim-title">Dodaj kredite</h2>
                <p>Simulacija bez prave naplate. Krediti služe za RESERVE/CAPTURE provizije; klijent plaća gotovinom.</p>
              </div>
              <button
                type="button"
                className="icon-button request-modal__close"
                aria-label="Zatvori"
                disabled={topupBusy || topupStep === "processing"}
                onClick={closeTopupSim}
              >
                ×
              </button>
            </div>

            {topupStep === "pay" && (
              <div className="topup-sim__body">
                <span className="form-kicker">Iznos</span>
                <div className="topup-sim__presets">
                  {TOPUP_PRESETS_RSD.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`topup-sim__preset${topupAmount === preset && !topupCustomAmount ? " is-active" : ""}`}
                      onClick={() => {
                        setTopupAmount(preset);
                        setTopupCustomAmount("");
                      }}
                    >
                      {preset.toLocaleString(APP_LOCALE)} RSD
                    </button>
                  ))}
                </div>
                <label className="field">
                  <span>Drugi iznos</span>
                  <input
                    inputMode="numeric"
                    placeholder="npr. 7500"
                    value={topupCustomAmount}
                    onChange={(event) => setTopupCustomAmount(event.target.value)}
                  />
                </label>

                <span className="form-kicker">Način plaćanja</span>
                <div className="topup-sim__methods">
                  {(
                    [
                      { id: "CARD" as const, title: "Kartica", hint: "Visa / Mastercard (demo forma)" },
                      { id: "IPS" as const, title: "IPS skeniraj", hint: "QR uplatnica za mobilno bankarstvo" },
                      { id: "BANK_TRANSFER" as const, title: "Virman", hint: "Uplata na račun platforme" },
                    ]
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`topup-sim__method${topupSimMethod === option.id ? " is-active" : ""}`}
                      onClick={() => setTopupSimMethod(option.id)}
                    >
                      <strong>{option.title}</strong>
                      <span>{option.hint}</span>
                    </button>
                  ))}
                </div>

                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={closeTopupSim}>Otkaži</button>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => {
                      const amount = resolvedTopupAmount();
                      if (amount < 500 || amount > 100_000) {
                        toast.error("Unesite iznos između 500 i 100.000 RSD.");
                        return;
                      }
                      setTopupStep("details");
                    }}
                  >
                    Nastavi na uplatu
                  </button>
                </div>
              </div>
            )}

            {topupStep === "details" && topupSimMethod === "CARD" && (
              <div className="topup-sim__body">
                <span className="form-kicker">Podaci kartice</span>
                <p className="topup-sim__summary">
                  Iznos: <strong>{resolvedTopupAmount().toLocaleString(APP_LOCALE)} RSD</strong>
                </p>
                <label className="field">
                  <span>Broj kartice</span>
                  <input
                    inputMode="numeric"
                    placeholder="4111 1111 1111 1111"
                    value={topupCardNumber}
                    onChange={(event) => setTopupCardNumber(event.target.value)}
                    autoComplete="cc-number"
                  />
                </label>
                <div className="topup-sim__row">
                  <label className="field">
                    <span>Važi do</span>
                    <input
                      placeholder="MM/GG"
                      value={topupCardExpiry}
                      onChange={(event) => setTopupCardExpiry(event.target.value)}
                      autoComplete="cc-exp"
                    />
                  </label>
                  <label className="field">
                    <span>CVC</span>
                    <input
                      inputMode="numeric"
                      placeholder="123"
                      value={topupCardCvc}
                      onChange={(event) => setTopupCardCvc(event.target.value)}
                      autoComplete="cc-csc"
                    />
                  </label>
                </div>
                <p className="wallet-card__note">Bilo koji broj ≥12 cifara prolazi — nema prave naplate.</p>
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setTopupStep("pay")}>Nazad</button>
                  <button type="button" className="btn btn--primary" disabled={topupBusy} onClick={() => void confirmTopupSimulation()}>
                    Plati {resolvedTopupAmount().toLocaleString(APP_LOCALE)} RSD
                  </button>
                </div>
              </div>
            )}

            {topupStep === "details" && topupSimMethod === "IPS" && (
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
                  Skeniraj u banking app-u · {resolvedTopupAmount().toLocaleString(APP_LOCALE)} RSD
                  <br />
                  <small>Referenca: KRC-{helperProfile.id.slice(0, 8).toUpperCase()}</small>
                </p>
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setTopupStep("pay")}>Nazad</button>
                  <button type="button" className="btn btn--primary" disabled={topupBusy} onClick={() => void confirmTopupSimulation()}>
                    Potvrdi skeniranje
                  </button>
                </div>
              </div>
            )}

            {topupStep === "details" && topupSimMethod === "BANK_TRANSFER" && (
              <div className="topup-sim__body">
                <span className="form-kicker">Uplata na račun</span>
                <div className="topup-sim__bank">
                  <div><span>Primalac</span><strong>Krećem d.o.o. (demo)</strong></div>
                  <div><span>Račun</span><strong>265-0000000001234-56</strong></div>
                  <div><span>Iznos</span><strong>{resolvedTopupAmount().toLocaleString(APP_LOCALE)} RSD</strong></div>
                  <div><span>Poziv na broj</span><strong>97 {helperProfile.id.replace(/\D/g, "").slice(0, 10) || "1234567890"}</strong></div>
                </div>
                <p className="wallet-card__note">Klik na potvrdu simulira da je uplata stigla.</p>
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setTopupStep("pay")}>Nazad</button>
                  <button type="button" className="btn btn--primary" disabled={topupBusy} onClick={() => void confirmTopupSimulation()}>
                    Potvrdi uplatu
                  </button>
                </div>
              </div>
            )}

            {topupStep === "processing" && (
              <div className="topup-sim__body topup-sim__body--center">
                <div className="topup-sim__spinner" aria-hidden="true" />
                <p>Obrada plaćanja…</p>
              </div>
            )}

            {topupStep === "success" && (
              <div className="topup-sim__body topup-sim__body--center">
                <p className="topup-sim__success">
                  +{resolvedTopupAmount().toLocaleString(APP_LOCALE)} RSD
                </p>
                <p>Uplata je evidentirana. Krediti su na tvom novčaniku.</p>
                <div className="request-modal__actions">
                  <button type="button" className="btn btn--primary" onClick={closeTopupSim}>
                    Zatvori
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>,
        document.body
      )}

      {!["dashboard", "requests", "calendar", "services", "wallet", "profile", "plans"].includes(route) &&
        !(mode === "driver" && screen !== "home") && (
        <footer className="site-footer">
          <div className="site-footer__inner">
            <div className="site-footer__brand">
              <img className="site-footer__logo" src="/logo-main.webp" alt="" width={48} height={48} />
              <div>
                <strong>Krećem</strong>
                <span>Lokalne usluge u Srbiji</span>
                <p>Izaberite uslugu, vidite majstore u okolini i pratite dolazak. Cena je poznata unapred.</p>
              </div>
            </div>
            <nav className="site-footer__col" aria-label="Navigacija u podnožju">
              <span className="site-footer__heading">Navigacija</span>
              <button type="button" onClick={goHome}>Početna</button>
              {!loggedInAsMaster && (
                <button type="button" onClick={() => navigate("/about")}>O nama</button>
              )}
            </nav>
            <nav className="site-footer__col" aria-label="Majstori">
              <span className="site-footer__heading">Majstori</span>
              <button
                type="button"
                aria-label={helperProfile ? "Radni prostor" : "Prijava za majstore"}
                onClick={() => navigate(helperProfile ? "/dashboard" : "/login")}
              >
                {helperProfile ? "Radni prostor" : "Prijava"}
              </button>
            </nav>
            <div className="site-footer__col">
              <span className="site-footer__heading">Informacije</span>
              <button type="button" onClick={() => navigate("/cookies")}>Kolačići</button>
              <span className="site-footer__availability">
                <span className="trust-dot" aria-hidden="true" />
                Dostupno 24/7
              </span>
            </div>
          </div>
          <div className="site-footer__bottom">
            <p className="site-footer__copy">© {new Date().getFullYear()} Krećem. Sva prava zadržana.</p>
            <p className="site-footer__note">Putna pomoć, kuća, dvorište i još usluga</p>
          </div>
        </footer>
      )}

      {cookieConsent === null && (
        <aside className="cookie-banner" role="dialog" aria-label="Saglasnost za kolačiće">
          <img className="cookie-banner__logo" src="/logo-main.webp" alt="" width={50} height={50} />
          <div className="cookie-banner__copy">
            <strong>Kolačići na Krećem</strong>
            <p>
              Koristimo neophodne kolačiće za sesiju majstora i rad sajta.
              Detalje možete pročitati u politici kolačića.
            </p>
            <button className="linkish" onClick={() => navigate("/cookies")}>Politika kolačića</button>
          </div>
          <div className="cookie-banner__actions">
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => {
                saveCookieConsent("essential");
                setCookieConsent("essential");
              }}
            >
              Samo neophodni
            </button>
            <button
              className="btn btn--primary btn--sm"
              onClick={() => {
                saveCookieConsent("all");
                setCookieConsent("all");
              }}
            >
              Prihvati sve
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}

async function readError(res: Response) {
  try {
    const body = await res.json();
    return body.error ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}
