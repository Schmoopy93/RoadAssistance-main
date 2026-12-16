# Krećem — Pomoć na putu u Srbiji

**Krećem** je on-demand platforma koja povezuje vozače u kvaru sa kvalifikovanim majstorima i „putnim pomoćnicima“ u njihovoj okolini. Vozač izabere vrstu intervencije, potvrdi lokaciju na mapi, vidi **fiksnu cenu i procenu dolaska (ETA) unapred**, pošalje zahtev, a dolazak majstora prati **uživo na mapi**. Majstor zahtev prihvati, ode na teren, a posao se zatvara PIN kodom i ocenjuje.

Projekat je **npm-workspaces monorepo** (TypeScript) i sadrži:

| Deo | Opis | Podrazumevani port |
| --- | --- | --- |
| `apps/web` | React + Vite web aplikacija za vozače i majstore (dashboard) | 5173 (dev) |
| `apps/api` | Express + Socket.IO API, domen, matching, novčanik, praćenje uživo | 4000 |
| `apps/mobile` | Expo / React Native mobilna aplikacija (osnovni vozački tok) | Expo (8081) |
| `packages/shared` | Zajednički tipovi, kategorije intervencija i kalkulacija fiksnih cena | — |
| `prisma/` | Prisma šema, migracije i seed podaci (PostgreSQL) | 5432 |

U produkciji se web i API serviraju sa **istog origin-a i porta 4000** (API statički poslužuje `apps/web/dist`), što je pretpostavka Docker i Fly.io konfiguracije u repozitorijumu.

> **Status:** privatni projekat (`"private": true` u svim `package.json` fajlovima). Nema `LICENSE` fajla. Produkcioni domen u SEO/meta podacima je `https://krecem.rs`.

---

## Sadržaj

- [1. Šta projekat radi](#1-šta-projekat-radi)
- [2. Uloge korisnika](#2-uloge-korisnika)
- [3. Ključne funkcionalnosti](#3-ključne-funkcionalnosti)
- [4. Kako radi end-to-end](#4-kako-radi-end-to-end)
- [5. Cenovnik, zone, ETA i pravila intervencija](#5-cenovnik-zone-eta-i-pravila-intervencija)
- [6. Katalog delatnosti i poslova](#6-katalog-delatnosti-i-poslova)
- [7. Stanja i prelazi (state machines)](#7-stanja-i-prelazi-state-machines)
- [8. Matching i auto-dispatch](#8-matching-i-auto-dispatch)
- [9. Plaćanja, provizija i novčanik majstora](#9-plaćanja-provizija-i-novčanik-majstora)
- [10. Autentikacija i autorizacija](#10-autentikacija-i-autorizacija)
- [11. Real-time komunikacija (Socket.IO)](#11-real-time-komunikacija-socketio)
- [12. Arhitektura sistema](#12-arhitektura-sistema)
- [13. Tehnologije i verzije](#13-tehnologije-i-verzije)
- [14. Struktura repozitorijuma](#14-struktura-repozitorijuma)
- [15. Preduslovi](#15-preduslovi)
- [16. Instalacija](#16-instalacija)
- [17. Konfiguracija (.env)](#17-konfiguracija-env)
- [18. Baza podataka](#18-baza-podataka)
- [19. Pokretanje u razvoju](#19-pokretanje-u-razvoju)
- [20. Web aplikacija detaljno](#20-web-aplikacija-detaljno)
- [21. Mobilna aplikacija detaljno](#21-mobilna-aplikacija-detaljno)
- [22. Build i produkcija (Docker, Fly.io, Vercel)](#22-build-i-produkcija-docker-flyio-vercel)
- [23. API referenca](#23-api-referenca)
- [24. Primeri poziva (curl)](#24-primeri-poziva-curl)
- [25. Testovi i CI](#25-testovi-i-ci)
- [26. Skripte po workspace-ima](#26-skripte-po-workspace-ima)
- [27. Bezbednost](#27-bezbednost)
- [28. Ograničenja i poznata stanja implementacije](#28-ograničenja-i-poznata-stanja-implementacije)
- [29. Rešavanje problema (troubleshooting)](#29-rešavanje-problema-troubleshooting)
- [30. Razvojni tok i konvencije](#30-razvojni-tok-i-konvencije)
- [31. Licenca](#31-licenca)
- [Dodatak A: Mapiranje legacy kategorija](#dodatak-a-mapiranje-legacy-kategorija)
- [Dodatak B: Demo i seed podaci](#dodatak-b-demo-i-seed-podaci)
- [Dodatak C: Pojmovnik](#dodatak-c-pojmovnik)

---

## 1. Šta projekat radi

Problem: vozač ostane u kvaru na putu, ne zna koga da pozove, koliko će intervencija koštati ni kada će majstor stići, a majstori nemaju jedinstven kanal za hitne intervencije u svojoj zoni.

Krećem to rešava jednim tokom:

1. **Vozač** prijavljuje kvar (kategoriju + lokaciju) i unapred vidi fiksnu cenu i ETA.
2. **Sistem** zahtev dodeljuje kvalifikovanom majstoru u radijusu — automatski (auto-dispatch) ili majstoru/pomoćniku kojeg je vozač direktno izabrao iz kataloga.
3. **Majstor** prihvata zahtev, kreće na teren, a vozač ga prati uživo na mapi (Socket.IO + Leaflet).
4. Na licu mesta posao se zatvara **PIN kodom**; vozač može ostaviti ocenu (1–5).
5. **Platforma** od majstora naplaćuje proviziju iz njegovog pretplatnog novčanika (kredita), sa kompletnom idempotentnom knjigom (ledger).

Pored „putne pomoći“, katalog je proširen na **20 delatnosti** (vodoinstalater, električar, bravar, čišćenje, selidbe…) sa **95 vrsta poslova**, ali fiksna automatska kalkulacija cene (`calculatePrice`) pokriva **8 osnovnih putnih kategorija** (vidi poglavlje 5). Za ostale poslove i direktno izabranog majstora cena dolazi iz **majstorove cenovnika usluga** (`ProviderService.priceRsd`).

## 2. Uloge korisnika

| Uloga | Kako se identifikuje | Šta radi |
| --- | --- | --- |
| **Vozač / kupac** (`CUSTOMER`) | OTP prijava kodom na broj telefona → sesija 7 dana | Bira kvar i lokaciju, vidi cenu/ETA, šalje zahtev, bira gotovinu ili karticu, prati majstora uživo, otkazuje, zatvara posao PIN-om, ocenjuje majstora, čuva profil vozila |
| **Pomoćnik na putu** (`ROADSIDE_HELPER`, tier `P2P_HELPER`) | Registracija: telefon + lozinka → sesija 7 dana | Sme da radi samo kategorije dozvoljene P2P tier-u (paljenje, guma, gorivo). Prima matching/ponude, ide na teren, ima sopstveni cenovnik i novčanik |
| **Profesionalni majstor / partner** (`PROFESSIONAL`, tier `PRO_PARTNER`) | Registracija: telefon + lozinka → sesija 7 dana | Sme da radi sve kategorije, uključujući šlep, zaključan auto, nezgodu i elektriku; iste mogućnosti kao pomoćnik |
| **Administrator / operater** | HTTP zaglavlje `x-catalog-admin-key` (vrednost `CATALOG_ADMIN_KEY`) | Verifikuje/odbija majstore, menja status korisnika, upisuje delatnosti i poslove u katalog, može dopuniti tuđi novčanik i čitati tuđi novčanik/ledger |
| **Sistem (auto-dispatch)** | Interni tajmeri i pravila matching-a | Posle ~2,5 s dodeljuje najbližeg prihvatljivog majstora, rezerviše proviziju, generiše PIN, posle 60 s gasi nepreuzet zahtev |

Napomena o nazivima: u bazi tip majstora je `ROADSIDE_HELPER | PROFESSIONAL`, dok paket `@krecem/shared` koristi tier nazive `P2P_HELPER | PRO_PARTNER`. Mapiranje radi `toProviderTier()` u `apps/api/src/domain/provider-fleet.service.ts`.

## 3. Ključne funkcionalnosti

### Za vozače

- Izbor vrste intervencije iz kataloga (delatnosti + poslovi, pretraga, tabovi „Intervencije / Majstori / Dvorište“), uz fallback katalog kada API nije dostupan.
- Lokacija: GPS (`navigator.geolocation`, `enableHighAccuracy`) + reverse-geocoding naziva ulice preko OpenStreetMap Nominatima; bez GPS-a fallback je Beograd (`44.8176, 20.4633`).
- **Fiksna ponuda pre slanja**: cena i ETA iz `POST /api/v1/quotes` (zone i noćni koeficijenti, poglavlje 5), uz napomenu o mogućim doplatama.
- **Direktno biranje majstora**: iz kataloga majstora (`GET /providers/catalog`) vozač bira konkretnog majstora i njegovu uslugu iz cenovnika; zahtev se tada šalje samo njemu kao ponuda (`request.offer`), bez auto-dispatcha.
- Način plaćanja: **gotovina na licu mesta** (`CASH`) ili **kartica — rezervacija sredstava** (`CARD` → `POST /payments/reservations`, iznos mora biti jednak fiksnoj ponudi).
- OTP prijava pre slanja zahteva (modal za telefon i 6-cifreni kod), profil vozila (marka, model, gorivo, opcioni registarski broj).
- Praćenje uživo: statusna timeline („Poslato → Prihvaćeno → Na putu → Na lokaciji → Završeno“), mapa sa markerom majstora, ETA/udaljenost; obnavljanje aktivnog zahteva iz `localStorage` posle osvežavanja strane.
- Otkazivanje, završetak PIN kodom, ocena majstora (i uz sam završetak i naknadno preko `POST /requests/:id/rate`).

### Za majstore i pomoćnike

- Registracija (ime, telefon, lozinka min. 8 karaktera, lokacija, radijus 1–100 km, delatnosti i veštine/poslovi, bio, zona rada) i prijava telefon + lozinka.
- Profil: ime, bio, opis zone rada, avatar (slika se na klijentu kompresuje na maks. 512px JPEG), lokacija, radijus, veštine (kategorije) i delatnosti. Tip (`ROADSIDE_HELPER`/`PROFESSIONAL`) se automatski zaključuje iz izabranih poslova.
- Dashboard: pregled (`/dashboard`), zahtevi (`/dashboard/requests`), usluge/cenovnik (`/dashboard/services`), profil (`/dashboard/profile`); lista otvorenih matching zahteva i pristiglih ponuda; prihvati/odbij, označi polazak (`EN_ROUTE`) i dolazak (`ON_SITE`), završi PIN-om.
- Sopstveni **cenovnik usluga**: kreiranje/izmena/brisanje usluga (naziv, opis, cena RSD, aktivno, opciono vezivanje za tip posla iz kataloga).
- Radni status: offline / dostupan (`ONLINE_AVAILABLE`) / na putu / na lokaciji; slanje sopstvene lokacije (REST i Socket.IO `tracking.location`).
- **Novčanik**: stanje raspoloživih i rezervisanih kredita, dopune (top-up, do 100.000 RSD po transakciji), welcome bonus **1.000 RSD**, pregled knjige (ledger) po stavkama.
- Verifikacija: nalog je `PENDING` do administratorske odluke, osim kada je `PROVIDER_AUTO_VERIFY` uključen (podrazumevano u razvoju; u produkciji samo ako je eksplicitno `true`). Samo `VERIFIED` + `ONLINE_AVAILABLE` majstor može da prima zahteve.

### Za sistem i administratore

- Automatska dodela (auto-dispatch), istekanje nepreuzetih zahteva posle 60 s, direktne ponude izabranom majstoru.
- Administrativni endpointi (ključ u zaglavlju): verifikacija majstora, status korisnika (`ACTIVE | FLAGGED | BANNED_CASH`), upis delatnosti/poslova u katalog, čitanje/dopuna tuđeg novčanika.
- Blokada: korisnik u statusu `BANNED_CASH` ne može da kreira zahtev (`403`).
- Dvojni režim skladištenja: **PostgreSQL (Prisma)** ili **seedovani in-memory demo store** bez baze (poglavlje 18).

---

## 4. Kako radi end-to-end

```mermaid
sequenceDiagram
    autonumber
    participant V as Vozač (web/mobile)
    participant API as Krećem API
    participant WS as Socket.IO
    participant M as Majstor

    V->>API: POST /quotes (kategorija + lokacija)
    API-->>V: fiksna cena + ETA (zone/noć)
    V->>API: POST /requests (uz OTP sesiju; gotovina ili kartica)
    API->>WS: emit request.created / request.offer
    API->>M: auto-dispatch posle ~2,5s ili direktna ponuda
    M->>API: POST /requests/:id/accept (majstorska sesija)
    API->>API: rezerviši proviziju u novčaniku, generiši PIN (6h)
    API->>WS: emit request.accepted (+ PIN)
    V->>WS: tracking.subscribe { requestId }
    M->>API: POST /requests/:id/en-route, odlazak
    M->>WS: tracking.location (periodično)
    WS-->>V: tracking.location (mapa + ETA)
    M->>API: POST /requests/:id/on-site
    API->>WS: emit request.on_site
    V->>API: POST /requests/:id/complete { pin, rating? }
    API->>API: capture provizije; reservation AUTHORIZED -> CAPTURED
    API->>WS: emit request.completed
```

Koraci ukratko:

1. **Prijava vozača** — OTP kod na telefon (token sesije u `httpOnly` cookie-ju od 7 dana, vidi poglavlje 10). U web toku modal se otvara kada korisnik pokuša da pošalje zahtev bez sesije, a slanje se nastavlja po uspešnoj verifikaciji.
2. **Lokacija** — GPS ili ručno/fallback; web dodatno radi reverse-geocoding (Nominatim) radi čitljive adrese.
3. **Ponuda (quote)** — `POST /api/v1/quotes` vraća `amount`, `etaMinutes`, `breakdown` (kod, osnovna cena, zona i koeficijenti, noć), `surchargeNote`, `allowedTiers` i tekstualni `summary`. Ponuda je **stateless** (ne upisuje se u bazu u trenutku poziva).
4. **Kreiranje zahteva** — `POST /api/v1/requests` upisuje zahtev odmah u statusu `MATCHING` sa rokom isteka 60 s (`matchingExpiresAt`). Ako su poslati `providerId` + `serviceId`, proverava se da je majstor verifikovan/dostupan i usluga aktivna, cena je cena izabrane usluge i kreira se ponuda (`ProviderOffer`, status `SENT`) samo za tog majstora. U suprotnom cenu računaju pravila iz poglavlja 5.
5. **Plaćanje karticom (opciono)** — klijent po kreiranju zahteva poziva `POST /payments/reservations`; iznos mora biti jednak `quoteAmount` zahteva, inače `400`. Rezervacija nastaje u statusu `AUTHORIZED`. Za gotovinu rezervacija se ne kreira.
6. **Matching / dodela** — API emituje `request.created` (opšti zahtev) ili `request.offer` (direktna ponuda). Auto-dispatch posle ~2,5 s bira najbližeg prihvatljivog majstora (poglavlje 8). Majstor direktne ponude i opšte zahteve prihvata sa `POST /requests/:id/accept`.
7. **Prihvatanje** — sistem iz novčanika majstora rezerviše proviziju, generiše 6-cifreni PIN (u bazi samo SHA-256 heš `requestId:pin`, važi 6 časova) i šalje ga vozaču Socket.IO događajem `request.accepted`. PIN se **ne** vraća u JSON odgovorima (`GET /requests/:id`, odgovor na accept) — testovi to eksplicitno proveravaju.
8. **Dolazak** — majstor označava `EN_ROUTE`, pa `ON_SITE`; lokaciju šalje periodično preko `tracking.location` (server je prosleđuje sobi `request:<id>`, preračunava udaljenost i ETA i pamti novu poziciju majstora). Kao rezervna varijanta postoji polling `GET /requests/:id/location`.
9. **Završetak** — posao se zatvara PIN-om: vozač preko `POST /requests/:id/complete` (uz opcionu ocenu) ili majstor preko `POST /requests/:id/provider-complete`. Provizija se konačno naplaćuje (`capture`), kartična rezervacija prelazi u `CAPTURED`, majstor se vraća u `ONLINE_AVAILABLE`, a ocena (ako je data) ulazi u prosek majstora.
10. **Otkazivanje** — vozač otkazuje zahtev; u zavisnosti od stanja i prelazne tabele (poglavlje 7) rezervisana provizija se refundira, odnosno kod otkazivanja od strane majstora primenjuje penal/capture (500 RSD, poglavlje 9).

## 5. Cenovnik, zone, ETA i pravila intervencija

Izvor istine za fiksne cene je `packages/shared/src/pricing.ts` (`INTERVENTION_RULES`, `calculatePrice`). Svih 8 putnih kategorija:

| Kod | Naziv | Legacy vrednost | Osnovna cena (RSD) | P2P pomoćnik | Profesionalac | ETA P2P / PRO (min) | Napomena o doplatama |
| --- | --- | --- | ---: | :---: | :---: | --- | --- |
| `JUMP_START` | Paljenje na kablove | `battery` | 1.500 | ✓ | ✓ | 20 / 15 | — |
| `TIRE_ASSIST` | Pukla guma / zamena točka | `flat tire` | 1.800 | ✓ | ✓ | 25 / 20 | Krpljenje/nova guma se doplaćuje uz saglasnost |
| `FUEL_DELIVERY` | Nestalo gorivo | `fuel` | 800 | ✓ | ✓ | 25 / 20 | Cena goriva (5L/10L) posebno po dogovoru |
| `LOCKOUT` | Zaključan auto | `lockout` | 2.000 | — | ✓ | — / 25 | — |
| `TOW_OTHER` | Šlep / veći kvar | `towing` | 3.500 | — | ✓ | — / 35 | Osnovna naknada + cena po km se dogovara pre utovara |
| `MECHANIC` | Mobilni mehaničar | `mechanic` | 2.500 | — | ✓ | — / 40 | Složeniji radovi se doplaćuju |
| `ACCIDENT` | Saobraćajna nezgoda | `accident` | 2.000 | — | ✓ | — / 20 | — |
| `ELECTRICAL` | Električni kvar | `electrical` | 2.000 | — | ✓ | — / 35 | — |

**Formula:** `ukupno = round(osnovnaCena × zonaKoeficijent × noćniKoeficijent)`.

| Zona (`PriceZone`) | Koeficijent | Kako se određuje |
| --- | ---: | --- |
| `URBAN` (grad) | 1,00 | U radijusu oko centara Beograda (0,12°), Novog Sada (0,10°), Niša (0,09°) i Kragujevca (0,08°) — `detectZone()` u `pricing.service.ts` |
| `SUBURBAN` (prigradsko) | 1,15 | Unutar ~0,35° od nekog urbanog centra |
| `HIGHWAY` (magistralni put) | 1,30 | Ostatak teritorije Srbije (bbox lat 42,2–46,2; lng 18,8–23,0) |
| `MOTORWAY` (autoput / van poznatih granica) | 1,50 | Van bounding-boxa Srbije — najviša tarifa |

Noćna tarifa: **22:00–06:00 → koeficijent 1,25** (`isNightTime`, lokalno vreme servera). Podrazumevani tier za ponudu je `P2P_HELPER` ako je kategorija dozvoljena za P2P, inače `PRO_PARTNER`; ako tier nije dozvoljen za kategoriju, `calculatePrice` baca `ProviderTierNotAllowedError` (API → `422`). Nepoznata kategorija → `UnknownInterventionCodeError` (API → `422`). ETA iz kalkulacije zavisi samo od tier-a (tabela iznad); ETA u praćenju uživo računa se od udaljenosti (poglavlje 11, `etaFromDistanceKm`: vazdušna linija, ~28 km/h, min. 1 min, `ON_SITE` → 0).

**Legende kategorija** prihvataju i velika slova kodova (`JUMP_START`) i legacy vrednosti (Dodatak A). Imajte na umu da katalog ima dodatne putne poslove (`WINCH_RECOVERY`, `SPARE_TIRE`) koji **nemaju** pravila u `INTERVENTION_RULES` i zato ne prolaze kroz fiksnu kalkulaciju — prolaze samo kao majstorske usluge/direktne ponude.

## 6. Katalog delatnosti i poslova

Katalog je dvonivoski: **delatnost (vertical)** → **vrsta posla (job type)**. Definisana je u `apps/api/src/domain/catalog.service.ts` (seed nizovi), sinhronizuje se u PostgreSQL (`syncCatalogToPrisma`, poziva se iz `prisma/seed.ts`), a API je izlaže preko `/api/v1/catalog*`. Web telefon/pad fallback liste (`FALLBACK_VERTICALS`, `FALLBACK_CATEGORIES` u `KrecemApp.tsx`) pokrivaju period dok API ne odgovori.

20 delatnosti (tab u web interfejsu): **Intervencije** — `ROADSIDE` Putna pomoć, `AUTO_SERVICE` Auto servis, `LOCKSMITH` Bravar, `PLUMBING` Vodoinstalater, `ELECTRICAL_HOME` Električar; **Majstori** — `HVAC`, `CLEANING`, `HANDYMAN`, `APPLIANCE`, `PAINTING`, `CARPENTRY`, `GLASS`, `TILE`, `ROOFING`, `DRYWALL`, `IT_HOME` (+ delatnosti van tabova); **Dvorište** — `MOVING`, `PEST_CONTROL`, `LANDSCAPING`, `FENCE`.

Ukupno **95 vrsta poslova** (npr. `ROADSIDE`: 10 poslova uključujući `WINCH_RECOVERY` i `SPARE_TIRE`; `AUTO_SERVICE`: zamena ulja/dijagnostika/kočnice; `PLUMBING`: 6; `ELECTRICAL_HOME`: 6; ostale po 3–5). Svaki posao ima `code`, `label`, `hint`, opciono `legacyValue` (za putne kategorije) i `sortOrder`; status može biti `ACTIVE | INACTIVE | PENDING` (javni API podrazumevano vraća samo `ACTIVE`).

**Važna napomena o runtime ponašanju:** katalog servis u API-ju drži podatke u **in-memory repozitorijumu** inicijalizovanom iz seed-a (`InMemoryCatalogRepository`). Administrativni upisi (`POST /catalog/verticals`, `POST /catalog/job-types`) ažuriraju tu memorijsku kopiju; upis u PostgreSQL radi seed/sinhronizacija. Posle restarta API-ja administratorske izmene kataloga se resetuju na seed stanje (osim ako se ponovo pokrene seed).

Majstorove veštine su kodovi poslova (`acceptedCategories`); tip majstora se zaključuje iz poslova (`inferProviderTypeFromJobs`): bilo koja delatnost van `ROADSIDE` ili posao koji P2P ne sme da radi → `PROFESSIONAL`, inače `ROADSIDE_HELPER`. Kategorije van dozvoljene tier liste odbijaju se (`403`) i pri registraciji i pri izmeni profila/kategorija.

## 7. Stanja i prelazi (state machines)

### Zahtev (`RoadsideRequest`, `apps/api/src/domain/request-state-machine.ts`)

```text
CREATED -> MATCHING -> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED
                                  \-> CANCELLED (iz bilo kog ne-terminalnog stanja, po tabeli ispod)
```

| Iz | Događaj | U | Refund / penal / capture provizije |
| --- | --- | --- | --- |
| `CREATED` | `MATCHING_STARTED` | `MATCHING` | — |
| `CREATED` | `CANCELLED_BY_CUSTOMER`, `CANCELLED_BY_SYSTEM` | `CANCELLED` | — |
| `MATCHING` | `PROVIDER_ACCEPTED` | `ASSIGNED` | — (rezervacija se radi na accept-u) |
| `MATCHING` | `CANCELLED_BY_CUSTOMER` / `BY_PROVIDER` / `BY_SYSTEM` | `CANCELLED` | — |
| `ASSIGNED` | `PROVIDER_EN_ROUTE` | `EN_ROUTE` | — |
| `ASSIGNED` | `COMPLETION_CONFIRMED`, `PROVIDER_SELF_COMPLETED` | `COMPLETED` | **capture** |
| `ASSIGNED` | `CANCELLED_BY_CUSTOMER`, `CANCELLED_BY_SYSTEM` | `CANCELLED` | **refund** |
| `ASSIGNED` | `CANCELLED_BY_PROVIDER` | `CANCELLED` | **penal + capture** |
| `EN_ROUTE` | `PROVIDER_ON_SITE` | `ON_SITE` | — |
| `EN_ROUTE` | `COMPLETION_CONFIRMED`, `PROVIDER_SELF_COMPLETED` | `COMPLETED` | **capture** |
| `EN_ROUTE` | `CANCELLED_BY_CUSTOMER` | `CANCELLED` | **refund** |
| `EN_ROUTE` | `CANCELLED_BY_PROVIDER` | `CANCELLED` | **penal + capture** |
| `EN_ROUTE` | `CANCELLED_BY_SYSTEM` | `CANCELLED` | **penal + capture** |
| `ON_SITE` | `COMPLETION_CONFIRMED`, `PROVIDER_SELF_COMPLETED` | `COMPLETED` | **capture** |
| `ON_SITE` | `CANCELLED_BY_SYSTEM` | `CANCELLED` | **refund** |
| `COMPLETED`, `CANCELLED` | — | terminalna | svi dalji prelazi → `409 InvalidTransitionError` |

Kreiranje danas počinje direktno u `MATCHING` (sa `matchingExpiresAt` = sada + 60 s). Istek matching-a posle 60 s radi `CANCELLED_BY_SYSTEM` i emituje `request.cancelled` sa `reason: "MATCHING_TIMEOUT"`. Pri startu API-ja postojeći `MATCHING` zahtevi ponovo se zakažu (`reconcileMatchingTimeouts`).

### Radni status majstora (`ProviderWorkStatus`)

Ručno (korisnik): `OFFLINE <-> ONLINE_AVAILABLE` — i to je jedino ručno dozvoljeno. Prelazak u `ONLINE_AVAILABLE` zahteva `VERIFIED`. Prelazi vođeni poslom (`mode: "job"`): `ONLINE_AVAILABLE -> EN_ROUTE -> ON_SITE -> ONLINE_AVAILABLE` (odnosno na `OFFLINE` sa `EN_ROUTE`/`ON_SITE` radi admin/poslovni tok). Nedozvoljen prelaz → `409 InvalidProviderStatusTransitionError`.

Prateća polja: `verificationStatus: PENDING | VERIFIED | REJECTED`; `available` (boolean izveden iz `ONLINE_AVAILABLE`); dostupnost za dodelu = `VERIFIED` + `ONLINE_AVAILABLE` (`isDispatchable`).

### Ostala stanja

- **Ponuda majstora** (`ProviderOffer`): `SENT -> ACCEPTED | DECLINED | EXPIRED`.
- **Rezervacija plaćanja kupca** (`PaymentReservation` u šemi): `PENDING -> AUTHORIZED -> CAPTURED`, alternativno `CANCELLED | REFUNDED | FAILED`; API trenutno kreira odmah `AUTHORIZED`, a PIN-završetak je prebacuje u `CAPTURED`.
- **Korisnik** (`UserStatus`): `ACTIVE`, `FLAGGED`, `BANNED_CASH` (blokira kreiranje zahteva).
- **OTP challenge**: neiskorišćen → potrošen (`consumedAt`), uz rok 5 min i maks. 5 pokušaja.
- **Katalog** (`CatalogItemStatus`): `ACTIVE | INACTIVE | PENDING`.
- **Ledger novčanika** (`LedgerEntryType`): `TOPUP`, `WELCOME_BONUS`, `RESERVE`, `CAPTURE`, `REFUND`, `PENALTY`.

---

## 8. Matching i auto-dispatch

Dva načina dodele:

1. **Otvoreni (broadcast) zahtev** — bez izabranog majstora: svi verifikovani i dostupni majstori vide zahtev (`GET /requests/open/matching` za inbox; događaj `request.created` nosi i `eligibleProviderCount`). Bilo koji prihvatljiv majstor može da ga prihvati ručno (`accept`).
2. **Direktna ponuda** — vozač izabere majstora i uslugu: kreira se `ProviderOffer` samo za njega i emituje `request.offer`; drugi majstori dobijaju `403` na accept tog zahteva. Odbijanje direktne ponude (`decline`) otkazuje ceo zahtev (`reason: PROVIDER_DECLINED`).

**Auto-dispatch** (`scheduleAutoDispatch`, podrazumevano uključen, kašnjenje 2.500 ms) bira majstora funkcijom `pickNearestEligibleProvider` iz skupa `findVerifiedAvailableProviders()` filtriranog sa `canAcceptCategory`:

- udaljenost (Haversine) od zahteva **mora biti manja ili jednaka** `serviceRadiusKm` majstora;
- sortiranje: najmanja udaljenost → novija registracija (`createdAt` desc) → `id` leksikografski;
- zatim: welcome bonus po potrebi, rezervacija provizije (`7.` korak u poglavlju 4), PIN, statusni prelaz `MATCHING -> ASSIGNED`, radni status majstora `EN_ROUTE`, događaj `request.accepted`.

Ako nema prihvatljivog majstora: `request.matching_failed` sa `reason: "NO_ELIGIBLE_PROVIDERS"`. Ako auto-dispatch zakaže zbog greške: `request.matching_failed` sa porukom greške i logom `[auto-dispatch]`.

Isključenje: `AUTO_DISPATCH=false` (ili `NODE_ENV=test`, da testovi ne zavise od tajmera) — tada je dodela isključivo ručna preko accept-a.

**Sintezovano praćenje u auto-dispatch toku:** posle auto-dodele server sam, u 1 s intervalu od 4 s (maks. 12 otkucaja), emituje sobi `request:<id>` simulirane `tracking.location` tačke oko lokacije majstora i posle 1 s sam prebacuje zahtev u `EN_ROUTE` (`request.en_route`). Ovo je demo/placeholder ponašanje za tok bez stvarnog majstorskog uređaja — u ručnom toku lokaciju i prelaze šalje majstor (poglavlje 11). Imajte ovo u vidu pri produkcionom podešavanju (vidi poglavlje 28).

Prihvatanje je **konkurentno bezbedno**: `tryAssignProvider` nastupa samo dok je zahtev u `MATCHING`; drugi pokušaj daje `409 "Request already assigned"`, a prethodno rezervisana provizija se refundira.

## 9. Plaćanja, provizija i novčanik majstora

Postoje **dva odvojena novčana toka** — ne mešati ih:

### A) Plaćanje kupca (rezervacija)

- `CASH`: gotovina majstoru na licu mesta — bez rezervacije u sistemu.
- `CARD`: klijent rezerviše iznos jednak fiksnoj ponudi (`POST /payments/reservations` → `AUTHORIZED`; ponovni poziv za isti zahtev → `409`, pogrešan iznos → `400`). Pri PIN-završetku rezervacija prelazi u `CAPTURED`. U šemi postoje i `PaymentEvent` zapisi (idempotentni webhook eventi provajdera plaćanja), ali u repozitorijumu **nema integracije sa stvarnim PSP-om** (nema Stripe/PSP poziva) — rezervacija je interni zapis koji simulira autorizaciju.

### B) Novčanik majstora (provizija platforme)

Svaki majstor ima `ProviderWallet` (`availableCredits`, `reservedCredits`, RSD) i neizmenjivu knjigu `WalletLedger`. Konstante (`apps/api/src/domain/wallet.service.ts`):

| Stavka | Vrednost |
| --- | --- |
| Provizija platforme | **15% cene, minimum 200 RSD** (`commissionFor`) |
| Welcome bonus | **1.000 RSD** po majstoru, jednom (`welcome:<providerId>`) |
| Penal za otkazivanje od strane majstora posle prihvatanja | **500 RSD** |
| Auto-dopuna u auto-dispatchu kada nema dovoljno kredita | `max(5.000, quoteAmount)` RSD (demo-pomoćno; na ručnom accept-u nedovoljno kredita daje `402`) |
| Maks. jedna top-up transakcija (API validacija) | 100.000 RSD |

Tokovi: `TOPUP` (klijent šalje `idempotencyKey` min. 8 znakova) · `RESERVE` pri dodeli/prihvatanju (`reserve:<requestId>`; `available -= provizija`, `reserved += provizija`) · `CAPTURE` pri završetku (`capture:<requestId>`) · `REFUND` pri otkazivanju kupca/sistema (`refund:<requestId>`) · `PENALTY` (`penalty:<requestId>`; validacija da ima dovoljno raspoloživih kredita).

Idempotentnost i konkurentnost: svaka mutacija ide kroz transakciju sa `SELECT ... FOR UPDATE` nad redom novčanika (PostgreSQL) odnosno zaključavanjem po majstoru (in-memory), a jedinstveni `idempotencyKey` u ledgeru sprečava dvostruko knjiženje; isti ključ nad tuđim novčanikom → `IdempotencyConflictError`. Svaki ledger zapis čuva `balanceAfterAvailable` i `balanceAfterReserved`.

## 10. Autentikacija i autorizacija

### Vozač — OTP na telefon

- `POST /auth/otp/send`: broj se normalizuje na srpski format (`06x…`/`+381…` → `+3816…`, validacija `^381\d{8,9}$`). Generiše se **6-cifreni kod**, čuva se samo SHA-256 heš (`phone:code`), rok je **5 minuta**, najviše **5 pokušaja**, ponovno slanje najranije posle **30 s** po broju, plus IP cooldown **5 s** na nivou rute (van `test` režima). Greške: `429` (rate limit), `503` (SMS nije konfigurisan).
- Slanje SMS-a: `SMS_PROVIDER=console` (dev, ispis u konzolu servera; **u produkciji konzolni provajder namerno baca grešku**) ili `SMS_PROVIDER=http` + `SMS_HTTP_URL` (+ opciono `SMS_HTTP_TOKEN` Bearer) — server šalje `POST { phone, code, message }` na taj endpoint. U ne-produkcijskom okruženju odgovor na send sadrži i `debugCode` radi lakšeg testiranja.
- `POST /auth/otp/verify`: pri uspehu kreira korisnika ako ne postoji (`role: CUSTOMER`, status `ACTIVE`, `AuthIdentity` issuer `phone-otp`), token sesije (32 bajta, `base64url`; u bazi samo heš), rok **7 dana**, i postavlja `httpOnly` cookie `customer_session` (`SameSite=lax`, `Secure` samo u produkciji). Isti token klijent može poslati i kao `Authorization: Bearer <token>`.
- `DELETE /auth/session` briše cookie (204). `GET /auth/me` vraća korisnika + vozilo.

### Majstor — telefon + lozinka

- Lozinka min. 8 znakova; čuva se kao `scrypt:<salt>:<hash>` (Node `crypto.scrypt`, 64 bajta, `timingSafeEqual` pri proveri). Prijava `POST /providers/session` postavlja `httpOnly` cookie `provider_session` (7 dana, heš tokena u bazi); registracija odmah kreira sesiju. Nova prijava zamenjuje prethodnu sesiju majstora (`replaceProviderSession`). Odjava: `DELETE /providers/session` (204).
- Svaka majstorska ruta proverava vlasništvo: majstor radi samo nad sopstvenim profilom, uslugama, statusom, lokacijom, novčanikom i zahtevima; tuđi ID → `403`.

### Administrator

Rute za verifikaciju majstora, status korisnika, upis u katalog i tuđi novčanik zahtevaju zaglavlje `x-catalog-admin-key` jednako `CATALOG_ADMIN_KEY`. Ako ključ nije konfigurisan, admin pristup je dozvoljen samo van produkcije (razvoj/test).

### Demo režim (samo razvoj i testovi)

- Bez sesije kupca, kreiranje/zatvaranje/ocena zahteva prolazi samo ako `ALLOW_DEMO_CUSTOMER=true` (dev) ili u `NODE_ENV=test`; u produkciji nikad. Rezervni korisnik je `DEMO_CUSTOMER_ID` iz env-a, odnosno podrazumevano `00000000-0000-4000-8000-000000000001`.
- Zahtev: bez sesije i bez demo režima → `401`; `BANNED_CASH` → `403`; nepostojeći korisnik → `404`.

## 11. Real-time komunikacija (Socket.IO)

Server: `socket.io` na istom HTTP serveru (port 4000), CORS pravila identična REST-u. Klijent se pretplaćuje na sobu `request:<requestId>`.

**Klijent → server**

| Događaj | Payload | Efekat |
| --- | --- | --- |
| `tracking.subscribe` | `{ requestId }` | Uključuje socket u sobu zahteva; ako je majstor već dodeljen, odmah šalje trenutnu `tracking.location`; inače šalje `tracking.error` |
| `tracking.location` | `{ requestId, latitude, longitude, heading? }` | Ažurira poziciju majstora, preračunava udaljenost/ETA, upisuje ETA u zahtev ako se promenila, emituje svima u sobi. Ignoriše se za terminalne zahteve i neispravne koordinate |

**Server → klijent**

| Događaj | Emitent | Sadržaj (bitno) |
| --- | --- | --- |
| `request.created` | kreiranje otvorenog zahteva | `requestId`, kategorija, lokacija, ponuda, `eligibleProviderCount` |
| `request.offer` | direktna ponuda | `offerId`, `requestId`, majstor, izabrana usluga i cena, lokacija, `expiresAt` |
| `request.accepted` | accept / auto-dispatch (soba + globalno) | `providerId/Name/Rating`, `etaMinutes`, **`completionPin`** |
| `request.en_route`, `request.on_site` | soba zahteva | `{ requestId }` |
| `request.completed` | oba završetka (globalno) | `capturedAmount`, kod PIN-završetka i `ratingSaved/Average/Count` |
| `request.rated` | naknadna ocena | `ratingAverage`, `ratingCount` |
| `request.cancelled` | otkazivanje / istek matching-a / odbijanje | `requestId`, opciono `reason` (`MATCHING_TIMEOUT`, `PROVIDER_DECLINED`) |
| `request.matching_failed` | auto-dispatch | `requestId`, `reason` (`NO_ELIGIBLE_PROVIDERS` ili poruka greške) |
| `tracking.location` | gateway / auto-dispatch simulacija | `providerLocation`, `heading?`, `distanceKm`, `etaMinutes`, `status`, `updatedAt` |
| `tracking.error` | subscribe bez dodeljenog majstora | poruka greške |

Web klijent sluša: `request.accepted` (uz automatski `tracking.subscribe`), `tracking.location`, `request.cancelled`, `request.completed`, `request.rated`, `request.matching_failed`, `request.created`, `request.offer`. Osim Socket.IO, web periodično polling-uje `GET /requests/:id/location` kao fallback kada socket nije povezan, a majstorska lokacija se šalje i REST-om (`POST /providers/:id/location`).

## 12. Arhitektura sistema

```mermaid
flowchart LR
    subgraph Klijenti
        WEB["apps/web<br/>React 19 + Vite 7<br/>Leaflet mapa"]
        MOB["apps/mobile<br/>Expo 54 / RN 0.81"]
    end
    subgraph API["apps/api (Express 5, port 4000)"]
        HTTP["modules/: auth, catalog, quotes,<br/>requests, providers, payments, wallet"]
        DOM["domain/: pricing, geo, fleet,<br/>state machine, wallet, PIN, OTP, SMS,<br/>auto-dispatch, catalog"]
        WS["tracking.gateway<br/>Socket.IO sobe request:&lt;id&gt;"]
        STORE{"infrastructure/store<br/>IStore"}
    end
    SHARED["packages/shared<br/>@krecem/shared: pricing + tipovi"]
    WEB -->|REST /api/v1 + Socket.IO| HTTP
    MOB -->|REST /api/v1| HTTP
    HTTP --> DOM
    DOM --> SHARED
    HTTP --> STORE
    STORE -->|Prisma 7 + adapter-pg| PG[("PostgreSQL<br/>schema krecem")]
    STORE -.->|USE_DATABASE=false razvoj| MEM[("In-memory demo store")]
    HTTP -->|produkcija: statički| WEBDIST["apps/web/dist<br/>(isti origin)"]
```

Ključne arhitekturne tačke:

- **Monorepo / moduli:** API je podeljen na `src/modules/*` (HTTP rute po oblasti), `src/domain/*` (čista poslovna pravila: mašina stanja, flota majstora, novčanik, PIN, OTP, SMS, katalog, auto-dispatch), `src/infrastructure/*` (sloj skladištenja), `src/http/*` (sesije i admin auth) i `src/config/env.ts` (Zod validacija konfiguracije). Rute se registruju centralno u `src/app.ts`.
- **Dvojni režim podataka:** svaki deo (glavni store, auth, wallet) ima istu apstrakciju sa Prisma i in-memory implementacijom. Selektor je `USE_DATABASE=true` + `DATABASE_URL`; bez toga (ili uz nedostupnu bazu van produkcije) radi se sa seedovanom memorijom i podaci se gube restartom. U produkciji nedostupna baza je fatalna (store baca grešku, `/api/health/ready` vraća `503`).
- **Prisma 7:** klijent se generiše u `apps/api/src/generated/prisma` (u `.gitignore`), adapter je `@prisma/adapter-pg` (driver adapter, bez klasičnog engine query-ja). Konfiguracija je u korenskom `prisma.config.ts` (dotenv), šema u `prisma/schema.prisma`, sve tabele su u PostgreSQL šemi **`krecem`** (`@@schema` na svakom modelu/enumu), dok `.env.example` koristi `?schema=public` u URL-u za Prisma CLI — migracije kreiraju objekte u `krecem` šemi.
- **Sloj skladištenja (`IStore`)** obuhvata zahteve, majstore/sesije, usluge, ponude, rezervacije i ocene; Prisma implementacija je u folderu `infrastructure/database/` (po oblastima), a memorijska u istom `store.ts` fajlu.
- **Avatari** idu posebnim kanalom: kompresovani data-URL (validacija na serveru: samo `jpeg/png/webp`, maks. 500.000 znakova) čuva se u `apps/api/data/provider-avatars.json` (gitignored) i ima prednost nad `avatarUrl` iz baze u JSON odgovorima. U Docker/Fly okruženju fajl živi dok traje instanca/mašina.

## 13. Tehnologije i verzije

| Deo | Tehnologije (iz `package.json` fajlova) |
| --- | --- |
| Monorepo | npm workspaces (`apps/*`, `packages/*`), TypeScript 5.9, Node.js **24** (`.nvmrc` = `24`), `concurrently` za paralelni dev |
| `apps/web` (`@krecem/web` 0.1.0) | React 19.2, React Router 7 (`react-router-dom` 7.18), Vite 7.2 (+ `@vitejs/plugin-react`), Leaflet 1.9 (OpenStreetMap tile-ovi), `socket.io-client` 4.8, Vitest 4 |
| `apps/api` (`@krecem/api` 0.1.0) | Express 5.1, Socket.IO 4.8, Zod 4.1, Helmet 8, CORS 2.8, `tsx` (dev/test), `cross-env`; test runner `node:test` preko `tsx` |
| Baza | PostgreSQL 16 (Docker), Prisma 7.10 (`prisma`, `@prisma/client`, `@prisma/adapter-pg`), `pg` 8.23 driver |
| `apps/mobile` (`@krecem/mobile` 0.1.0) | Expo 54, React Native 0.81.5, React 19.1, `expo-location` 19, `expo-constants`, `expo-status-bar` |
| `packages/shared` (`@krecem/shared` 0.1.0) | Čist TypeScript paket; `exports` mapira `browser`/`react-native` na `src/index.ts`, Node na `dist/index.js` (zato API ima `predev`/`prestart`/`pretest` korake koji ga prvo izgrade) |
| Infra | Docker (multi-stage, `node:24-slim`), `docker-compose.yml`, Fly.io (`fly.toml`), GitHub Actions CI |

---

## 14. Struktura repozitorijuma

```text
RoadAssistance-main/
  package.json                    # root: workspaces, dev/db skripte, Prisma/tsx/typescript
  package-lock.json
  .nvmrc                          # Node 24
  .env.example                    # šablon konfiguracije (kopirati u .env)
  prisma.config.ts                # Prisma CLI konfiguracija (dotenv + DATABASE_URL)
  Dockerfile                      # multi-stage build: shared -> api -> web, runtime node:24-slim
  docker-compose.yml              # db (postgres:16-alpine) + app (port 4000)
  docker/entrypoint.sh            # migrate deploy + start API (produkcija)
  fly.toml                        # Fly.io: app "krecem", region fra, health check /api/health
  check.sql, cleanup-offer-test.mts  # pomoćne ad-hoc skripte (ne deo aplikacije)
  PomoćNaPutu — On-Demand Pomoć na Putu.pptx  # prezentacija projekta

  prisma/
    schema.prisma                 # 25 modela, 13 enum-a, sve u PostgreSQL šemi "krecem"
    seed.ts                       # katalog + 2 demo majstora + 4 usluge + novčanici (5.000 RSD)
    migrations/                   # 10 migracija (init .. customer_otp_sessions)

  packages/shared/
    src/index.ts                  # ProviderType, Coordinates, CreateRequestInput, re-export cena
    src/pricing.ts                # INTERVENTION_RULES, calculatePrice, legacy mapping, greške

  apps/
    web/                          # @krecem/web — React 19 + Vite 7
      index.html                  # SEO/OG/Twitter meta, JSON-LD, fontovi (Inter, Space Grotesk)
      vercel.json                 # SPA rewrite za Vercel deploy web-a
      public/                     # favicon.svg, logo.png/webp, robots.txt, sitemap.xml
      src/App.tsx                 # rute (8 ruta + redirect na /)
      src/KrecemApp.tsx           # kompletan UI: vozački tok, OTP, katalog, mapa, dashboard majstora
      src/MapView.tsx             # Leaflet mapa (OSM), animirani marker majstora, ruta-linija
      src/toast.tsx               # ToastProvider/useToast
      src/styles.css, main.tsx, vite-env.d.ts
      src/App.test.tsx            # Vitest smoke test

    api/                          # @krecem/api — Express 5 + Socket.IO, port 4000
      src/index.ts                # ulazna tačka (listen 0.0.0.0:PORT, izuzev testa)
      src/app.ts                  # Express + Helmet + CORS, health, registracija ruta, SPA statika
      src/config/env.ts           # Zod validacija NODE_ENV/PORT/CORS/DATABASE_URL/DEMO_CUSTOMER_ID
      src/domain/
        pricing.service.ts        # zone (detectZone), getPriceQuote, summary
        geo.ts                    # haversineKm, etaFromDistanceKm, roundKm
        request-state-machine.ts  # prelazi zahteva + refund/penal/capture zastavice
        provider-fleet.service.ts # verifikacija/dostupnost/kategorije, tip majstora, prelazi statusa
        completion-pin.service.ts # PIN: SHA-256 heš, TTL 6h, memorija otkrivenih PIN-ova
        wallet.service.ts         # provizija 15%/min 200, welcome 1.000, penal 500, ledger
        auth.service.ts           # OTP (5 min/5 pokušaja), sesije kupaca, vozila, BANNED_CASH
        provider-auth.service.ts  # scrypt lozinke, sesije majstora
        sms.service.ts            # konzolni i HTTP SMS sender
        catalog.service.ts        # 20 delatnosti, 95 poslova, in-memory repo + sync na Prisma
        auto-dispatch.service.ts  # izbor najbližeg majstora, ~2,5s tajmer, simulacija praćenja
      src/modules/
        schemas.ts                # svi Zod ulazni šemati (lokacija, OTP, vozilo, zahtev, PIN, ocena...)
        quotes/quotes.routes.ts
        requests/requests.routes.ts   # kreiranje, accept/decline/en-route/on-site/complete/rate/cancel
        providers/providers.routes.ts # registracija, sesije, profil, usluge, katalog, status, verify
        auth/auth.routes.ts           # OTP, sesija, vozilo, status korisnika
        catalog/catalog.routes.ts     # delatnosti i poslovi (admin upis)
        payments/payments.routes.ts   # rezervacije kupca
        wallet/wallet.routes.ts       # stanje, ledger, topup, welcome bonus
        tracking/tracking.gateway.ts  # Socket.IO: subscribe + location
      src/http/               # session-auth.ts (cookie/Bearer, demo režim), admin-auth.ts (X-Catalog-Admin-Key)
      src/infrastructure/
        store.ts                  # IStore apstrakcija, InMemoryStore (demo), PrismaStore, factory
        demo-store.ts             # stariji tipovi/demo mape (legacy, pomoćni)
        avatar-store.ts           # avatari u apps/api/data/provider-avatars.json
        database/                 # Prisma repozitorijumi po oblastima (requests/providers/payments/ratings/client)
      test/api.test.ts, domain.test.ts, config.test.ts

    mobile/                     # @krecem/mobile — Expo 54 / React Native 0.81
      app.json                  # Expo: name "Krećem", slug "krecem", ios/android/web
      App.tsx                   # jedan ekran: GPS -> quote -> slanje zahteva
      index.ts, src/api-config.ts  # resolveMobileApiUrl, createRequestPayload
      test/api-config.test.ts
```

Napomene: `apps/api/src/generated/prisma/`, svi `dist/` folderi i `node_modules/` su u `.gitignore` i ne treba ih ručno uređivati; generišu se build-om. U korenu postoje i alatni folderi (`.agents/`, `.claude/`, `.windsurf/`, `.github/modernize/`) koji nisu deo aplikacije.

## 15. Preduslovi

| Alat | Verzija / napomena |
| --- | --- |
| Node.js | **24** (`.nvmrc`; sa nvm: `nvm use`, nvm-windows: `nvm use 24`) |
| npm | dolazi uz Node; instalacija sa `npm install` (CI koristi `npm ci --legacy-peer-deps`) |
| PostgreSQL | 16 preporučeno — lokalno, ili samo DB kontejner preko `docker compose up -d db`. Za brzi demo bez baze: `USE_DATABASE=false` |
| Git | za kloniranje i migracije po potrebi |
| (opciono) Docker | za `docker compose up` kompletan stack ili Fly deploy |
| (opciono) Expo Go / emulator | za mobilnu aplikaciju na fizičkom uređaju |

## 16. Instalacija

```bash
git clone <url-repozitorijuma> krecem
cd krecem
npm install
```

Zatim konfiguracija (Windows PowerShell):

```powershell
Copy-Item .env.example .env
```

macOS/Linux:

```bash
cp .env.example .env
```

Dalje dve varijante rada:

**Varijanta A — sa PostgreSQL bazom (preporučeno za ozbiljan razvoj):**

```bash
# 1) napraviti bazu "road_assistance" (korisnik postgres / lozinka postgres prema .env.example)
#    ili: docker compose up -d db
npm run db:generate        # generiši Prisma klijent u apps/api/src/generated/prisma
npm run db:migrate:dev     # primeni migracije
npm run db:seed            # katalog + demo majstori i usluge
```

**Varijanta B — bez baze (brzi demo):** u `.env` postavite `USE_DATABASE=false`. API tada koristi seedovani in-memory store (3 demo majstora, 4 usluge; vidi Dodatak B). Podaci nestaju restartom procesa. Pažnja: wallet/auth slojevi i dalje pokušavaju PostgreSQL ako je `DATABASE_URL` prisutan u `.env` — za čist in-memory demo uklonite/izbrišite i `DATABASE_URL` liniju (van produkcije API to dozvoljava).

## 17. Konfiguracija (.env)

Validaciju vrši `apps/api/src/config/env.ts` (Zod). U **produkciji je obavezno**: `CORS_ORIGINS` (bar jedan origin) i `DATABASE_URL`; store dodatno zahteva `USE_DATABASE=true`. Podrazumevani CORS u razvoju: `http://localhost:5173`, `http://localhost:8081`, `http://localhost:19006`, plus bilo koji `http://localhost:<port>` origin.

| Varijabla | Opis | Podrazumevano / primer |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL konekcija (Prisma + adapter) | `postgresql://postgres:postgres@localhost:5432/road_assistance?schema=public` |
| `USE_DATABASE` | `true` = PostgreSQL, `false` = in-memory demo store | `true` u `.env.example` |
| `NODE_ENV` | `development` / `test` / `production` | `development` |
| `PORT` | Port API-ja (i produkcionog SPA-a) | `4000` |
| `CORS_ORIGINS` | Dozvoljeni origini, lista odvojena zarezom; **obavezno u produkciji** | dev: localhost 5173/8081/19006 |
| `AUTO_DISPATCH` | `false` isključuje automatsku dodelu (samo ručno prihvatanje); u `test` režimu uvek isključeno | uključeno, kašnjenje ~2,5 s |
| `PROVIDER_AUTO_VERIFY` | Auto-verifikacija novih majstora: u produkciji važi samo `true`; van produkcije važi sve osim `false` | dev: uključeno; prod: isključeno |
| `CATALOG_ADMIN_KEY` | Ključ za admin rute (zaglavlje `x-catalog-admin-key`): verifikacija majstora, status korisnika, upis u katalog, tuđi novčanik | ako nije postavljen: admin samo van produkcije |
| `SMS_PROVIDER` | `console` (dev ispis) ili `http` | `console` |
| `SMS_HTTP_URL` | Endpoint SMS provajdera za `http` režim (POST `{phone, code, message}`) | obavezno uz `SMS_PROVIDER=http` |
| `SMS_HTTP_TOKEN` | Opcioni Bearer token ka SMS endpoint-u | — |
| `ALLOW_DEMO_CUSTOMER` | `true` dozvoljava pravljenje zahteva bez sesije kupca (samo razvoj; ne i produkcija) | `false` |
| `DEMO_CUSTOMER_ID` | Rezervni/demo korisnik kada zahtev nema sesiju (mora biti UUID) | kodni fallback `00000000-…-0001` |
| `VITE_API_URL` | **Build-time** URL API-ja za web. Prazno = same-origin (produkcija/Docker/Fly); u dev bez vrednosti web koristi `http://localhost:4000` | — (Docker/Fly: `""`) |
| `EXPO_PUBLIC_API_URL` | URL API-ja za mobilnu aplikaciju; bez njega se koristi host pokrenutog Expo servera (`<host>:4000`), inače `http://localhost:4000` | — |

Minimalan `.env` za lokalni razvoj sa bazom:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/road_assistance?schema=public
USE_DATABASE=true
NODE_ENV=development
PORT=4000
```

Minimalan produkcioni `.env` (npr. Fly secrets):

```dotenv
NODE_ENV=production
USE_DATABASE=true
DATABASE_URL=<postgres url iz attach-a>
CORS_ORIGINS=https://<vaš-domen>
SMS_PROVIDER=http
SMS_HTTP_URL=<sms endpoint>
SMS_HTTP_TOKEN=<token>
CATALOG_ADMIN_KEY=<jaki tajni kljjuč>
```

## 18. Baza podataka

### Modeli (Prisma, PostgreSQL šema `krecem`)

| Grupa | Modeli | Namena |
| --- | --- | --- |
| Korisnici i auth | `User`, `OtpChallenge`, `CustomerSession`, `AuthIdentity`, `VehicleProfile` | Uloge/statusi, OTP izazovi (heš koda), sesije kupaca, provereni identiteti po issuer-u, vozilo kupca |
| Majstori | `ProviderProfile`, `ProviderSession`, `ProviderService`, `ProviderDocument` | Tip, veštine, radijus, verifikacija, radni status, ocena, lokacija; sesije; cenovnik (vezan za tip posla); dokumenta za verifikaciju |
| Katalog | `ServiceVertical`, `ServiceJobType`, `ProviderVertical`, `ProviderSkill` | Delatnosti/poslovi i veze majstora (normalizovani ekvivalent `skills[]`) |
| Novčanik | `ProviderWallet`, `WalletLedger`, `ProviderSubscription` | Raspoloživi/rezervisani krediti; idempotentna knjiga po stavkama; planovi (`FREE_CREDITS`, `PRO_MONTHLY`, `ZONE_PARTNER`) |
| Zahtevi | `RoadsideRequest`, `Quote`, `ProviderOffer`, `Assignment`, `LocationUpdate` | Zahtev sa PIN hešom i rokovima; fiksna ponuda 1:1; ponuda majstoru; potvrda dodele; istorija lokacija |
| Plaćanja | `PaymentReservation`, `PaymentEvent` | Rezervacija kupca po zahtevu; idempotentni eventi provajdera |
| Ostalo | `Rating`, `AuditEvent` | Ocena posle završetka (jedinstvena po zahtev+korisnik); audit trag radnji |

Enum-i: `UserRole`, `UserStatus`, `ProviderType`, `VerificationStatus`, `ProviderWorkStatus`, `RequestStatus`, `OfferStatus`, `ReservationStatus`, `AuthIdentityStatus`, `DocumentReviewStatus`, `LedgerEntryType`, `SubscriptionPlanCode`, `CatalogItemStatus`.

### Komande

```bash
npm run db:generate        # prisma generate -> apps/api/src/generated/prisma
npm run db:validate        # prisma validate (bez baze)
npm run db:migrate:dev     # prisma migrate dev (razvojne migracije + studio prompt)
npm run db:migrate:deploy  # prisma migrate deploy (produkcija; koristi i Docker entrypoint)
npm run db:migrate:status  # status migracija
npm run db:seed            # prisma db seed -> tsx prisma/seed.ts (zahteva DATABASE_URL)
```

Migracije (10): `init_core_schema`, `wallet_subscription_state`, `auth_user_vehicle_status`, `provider_fleet_work_status`, `provider_profile_and_request_fields`, `provider_profile_sessions`, `provider_services`, `provider_avatar`, `service_catalog`, `customer_otp_sessions`.

### Seed sadržaj

`prisma/seed.ts` upisuje: ceo katalog (20 delatnosti, 95 poslova), **2 verifikovana i dostupna majstora** — „Marko Pomoć“ (`ROADSIDE_HELPER`, Beograd, radijus 15 km) i „AutoMaster Beograd“ (`PROFESSIONAL`, Beograd, radijus 25 km) — **4 usluge** u njihovim cenovnicima (Zamena gume 1.800, Paljenje akumulatora 1.500, Mehaničar na terenu 3.500, Električni kvar 4.200 RSD) i novčanike sa **5.000 RSD** kredita. Detalji i fiksne UUID vrednosti su u Dodatku B. Seed je idempotentan (`upsert`).

---

## 19. Pokretanje u razvoju

Iz korena monorepo-a:

```bash
npm run dev          # API (4000) + web (5173) uporedo — isto što i dev:web
npm run dev:web      # API + web (concurrently, prefiks logova "api,web")
npm run dev:api      # samo API (tsx watch --env-file=../../.env)
npm run dev:mobile   # API + Expo (mobilna aplikacija)
```

| Servis | URL | Napomena |
| --- | --- | --- |
| Web | <http://localhost:5173> | Glavne rute: `/`, `/about`, `/cookies`, `/login`, `/dashboard`, `/dashboard/requests`, `/dashboard/services`, `/dashboard/profile` |
| API | <http://localhost:4000> | Health: `GET /api/health` → `{status:"ok"}`, `GET /api/health/ready` → stanje baze (`503` u produkciji bez baze) |
| Mobilna | Expo u terminalu (obično `:8081`) | `npm run dev:mobile`; komande po platformi u poglavlju 26 |

Pri prvom pokretanju API-ja bez baze videćete upozorenje `[store] Using in-memory store…` — to je očekivano u demo režimu. Ako je baza podešena, log glasi `[store] Connected to PostgreSQL`.

**Tok za brzu proveru (demo, bez baze):** `npm run dev` → otvorite web (podrazumevana lokacija Beograd) → izaberite „Guma“ → pošaljite zahtev (demo režim mora biti dozvoljen: `ALLOW_DEMO_CUSTOMER=true` u `.env`, ili OTP prijava) → za ~2,5 s auto-dispatch dodeljuje demo majstora `provider-1` („Marko Pomoć“) i na mapi kreće simulirano praćenje. U odvojenom režimu „majstor“ (`/login`, demo nalog `provider-1` nema lozinku u in-memory seed-u — registracijom napravite sopstvenog majstora) možete ručno prihvatiti zahteve iz „otvorenih matching“ liste.

## 20. Web aplikacija detaljno

Ruta → sadržaj (router u `apps/web/src/App.tsx`, sav UI u jednom velikom `KrecemApp.tsx` fajlu):

| Ruta | Sadržaj |
| --- | --- |
| `/` | Vozački tok: hero + izbor delatnosti/poslova (pretraga, tabovi), lokacija, katalog majstora sa sortiranjem (udaljenost/cena/ocena), ponuda, slanje, čekanje, praćenje, završetak + ocena |
| `/about` | O nama: kako teče zahtev, plaćanje, pravila |
| `/cookies` | Politika kolačića + banner za saglasnost (`all`/`essential`, ključ `pnp.cookieConsent`) |
| `/login` | Prijava/registracija majstora (telefon + lozinka) |
| `/dashboard` | Pregled majstora: status, otvoreni zahtevi/ponude, brze akcije |
| `/dashboard/requests` | Zahtevi majstora (aktivni i istorija) |
| `/dashboard/services` | Cenovnik: CRUD usluga majstora |
| `/dashboard/profile` | Profil: podaci, avatar, veštine/delatnosti, lokacija, radijus, novčanik + ledger |
| `*` | Redirect na `/` |

Vozački ekrani (`DriverScreen`): `home` → `quote` → `waiting` → `tracking` → `complete`. Aktivni zahtev se perzistira u `localStorage` pod ključem `pnp.activeRequest` (zahtev, ekran, PIN, izabrani majstor/usluga, lokacija, način plaćanja i status rezervacije), pa osvežavanje strane nastavlja tok. Ključ `pnp.onboardingDone` beleži da je majstor prošao početno podešavanje (delatnosti → cene → dostupnost, `SetupProgress`).

Detalji implementacije:

- **API URL:** `VITE_API_URL` ako je postavljen, inače u produkcionom buildu prazan string (same-origin), u razvoju `http://localhost:4000`.
- **Mapa:** Leaflet + OpenStreetMap tile-ovi; marker kupca (tačka), marker majstora (pin rotiran po `heading`, animirano klizanje između tačaka), isprekidana linija do kupca, automatsko uokviravanje („fitBounds“) obe tačke.
- **Lokacija:** početno `44.8176, 20.4633` (Beograd); GPS pokušaj pri učitavanju, dugme za preciznu lokaciju, reverse-geocoding preko `nominatim.openstreetmap.org/reverse` (format `jsonv2`); pad na koordinate ako servis ne odgovori.
- **Validacije na klijentu:** srpski broj telefona (`06x…`/`+381…`), lozinka majstora min. 8 znakova, ime min. 2 znaka; avatar se pre slanja kompresuje na canvas-u.
- **SEO:** po ruti se dinamički postavljaju `title`, `meta description`, Open Graph/Twitter tagovi, canonical (`https://krecem.rs<putanja>`) i `robots` (`noindex, nofollow` za dashboard rute). `index.html` sadrži JSON-LD `WebApplication` šemu i `sitemap.xml`/`robots.txt` u `public/`.
- **Greške/toast:** `ToastProvider` za uspeh/grešku; socket poruke za `MATCHING_TIMEOUT` i `PROVIDER_DECLINED` prikazuju se kao toast + povratak na početni ekran.

## 21. Mobilna aplikacija detaljno

`apps/mobile` je **svesno minimalna**: jedan ekran (`App.tsx`) pokriva vozački tok u najkraćem obliku.

1. Korisnik unosi vrstu kvara u tekstualno polje (podrazumevana vrednost u kodu je slobodan tekst — za uspešnu ponudu unesite podržanu kategoriju iz poglavlja 5, npr. `flat tire` ili `battery`; videti Dodatak A).
2. `calculateQuote()`: traži foreground dozvolu za lokaciju (`expo-location`), uzima GPS tačku, šalje `POST /api/v1/quotes` i prikazuje **fiksnu cenu (RSD, `sr-RS` format) i ETA**.
3. `sendRequest()`: šalje `POST /api/v1/requests` i prikazuje status i skraćeni ID zahteva.

Nema: prijave/OTP-a, izbora majstora, Socket.IO praćenja, plaćanja, profila ni majstorskog režima — to je trenutno pokriveno samo web aplikacijom. URL API-ja rešava `resolveMobileApiUrl()`: eksplicitni `EXPO_PUBLIC_API_URL` → host Expo dev servera sa portom 4000 → `http://localhost:4000`. Na fizičkom uređaju `localhost` ne radi — postavite `EXPO_PUBLIC_API_URL=http://<IP-računara>:4000`.

Expo konfiguracija (`app.json`): ime „Krećem“, slug `krecem`, verzija `1.0.0`, portrait, platforme iOS/Android/web. Nema EAS build konfiguracije u repozitorijumu.

## 22. Build i produkcija (Docker, Fly.io, Vercel)

### Build iz korena

```bash
npm run build                      # svi workspace-i redom (shared -> api -> web -> mobile export)
npm run build -w @krecem/web       # samo web (tsc -b && vite build)
npm run build -w @krecem/api       # samo API (prebuild: prisma generate; build: tsc)
npm run build -w @krecem/shared    # samo shared (tsc)
```

Start produkcionog API-ja: `npm run start -w @krecem/api` (node `dist/index.js`; `prestart` prethodno izgradi shared). API u produkciji sam poslužuje `apps/web/dist` (pronalazi prvi postojeći `index.html` među kandidatskim putanjama) uz SPA fallback za sve GET/HEAD rute koje nisu `/api` ni `/socket.io` — zato je dovoljan jedan port (4000) za sve.

### Docker Compose (lokalna produkcija)

```bash
docker compose up --build     # db + app; aplikacija na http://localhost:4000
docker compose down           # zaustavi (podaci ostaju u volumenu krecem_pg)
docker compose down -v        # zaustavi i obriši volumene (gubi podatke!)
docker compose up -d db       # samo PostgreSQL (za lokalni razvoj API-ja)
```

Sastav (`docker-compose.yml` + `Dockerfile`): servis `db` je `postgres:16-alpine` sa healthcheck-om (`pg_isready`) i volumenom `krecem_pg`; servis `app` se gradi iz multi-stage `Dockerfile`-a (`VITE_API_URL=""` → same-origin), start je `docker/entrypoint.sh` koji radi `prisma migrate deploy` pa `node apps/api/dist/index.js`, port `4000:4000`, `NODE_ENV=production`, `USE_DATABASE=true`, `CORS_ORIGINS=http://localhost:4000`. Compose postavke `PROVIDER_AUTO_VERIFY=true` i `SMS_PROVIDER=console` su **demo pogodnosti** — u produkciji uključite pravu verifikaciju i HTTP SMS (vidi upozorenje u poglavlju 28).

### Fly.io

`fly.toml` je podešen za app `krecem`, region `fra`, build iz `Dockerfile`-a, mašina 512 MB/1 CPU, `auto_stop_machines=stop`/`auto_start_machines=true`, health check `GET /api/health` (15 s). Postupak:

```bash
fly apps create krecem        # ako app još ne postoji (ili fly launch)
fly postgres create           # PostgreSQL na Fly-ju
fly postgres attach --app krecem   # postavlja DATABASE_URL secret
fly secrets set CORS_ORIGINS=https://krecem.fly.dev SMS_PROVIDER=http SMS_HTTP_URL=<...> SMS_HTTP_TOKEN=<...> CATALOG_ADMIN_KEY=<...>
fly deploy
```

`fly.toml` trenutno u `[env]` drži `SMS_PROVIDER=console` i `PROVIDER_AUTO_VERIFY=true` — za pravi produkcioni OTP te vrednosti zamenite u `[env]` sekciji (i/ili Fly secret-ima iznad) jer konzolni SMS u produkciji namerno ne radi (poglavlje 10).

### Vercel (samo web)

`apps/web/vercel.json` sadrži SPA rewrite (`/(.*)` → `/index.html`). Na Vercel se deployuje samo web build; API mora biti zasebno hostovan, a u build web-a postavite `VITE_API_URL=https://<api-domen>` i na API-ju dozvolite taj origin kroz `CORS_ORIGINS`. Same-origin tok (Docker/Fly) radi bez tog podešavanja.

## 23. API referenca

Baza: `/api/v1` za sve osim health check-ova. Legenda autentikacije: **J** javno · **K** sesija kupca (cookie `customer_session` ili Bearer) · **P** sesija majstora (cookie `provider_session`) · **A** admin ključ (`x-catalog-admin-key`, vidi poglavlje 10). Ako nije drugačije navedeno, odgovor je JSON; greške su `{ "error": "..." }`, validacione greške (`400`) dodatno sadrže Zod `details`.

### Health (van `/api/v1`)

| Metoda i putanja | Auth | Opis |
| --- | --- | --- |
| `GET /api/health` | J | `{status:"ok", service:"krecem-api"}` |
| `GET /api/health/ready` | J | Stanje baze; `503 not_ready` samo u produkciji bez baze |

### Auth i korisnici

| Metoda i putanja | Auth | Opis |
| --- | --- | --- |
| `POST /api/v1/auth/otp/send` | J | `{phone}` → `{challengeId, phone, expiresAt, debugCode?}`; `429` rate limit, `503` SMS nije konfigurisan |
| `POST /api/v1/auth/otp/verify` | J | `{phone, code(6 cifara)}` → `{user, vehicle, expiresAt}` + `Set-Cookie: customer_session` |
| `DELETE /api/v1/auth/session` | J | Briše cookie kupca (`204`) |
| `GET /api/v1/auth/me` | K | Trenutni korisnik + vozilo |
| `GET /api/v1/users/:userId` | K/A | Korisnik + vozilo (samo sopstveni ili admin) |
| `GET /api/v1/users/:userId/vehicle` | K/A | Profil vozila (`404` ako nije upisan) |
| `PUT /api/v1/users/:userId/vehicle` | K/A | Upis/azuriranje vozila: `{make, model, fuelType, licensePlateOptional?}`, `fuelType ∈ PETROL/DIESEL/LPG/CNG/HYBRID/ELECTRIC/OTHER` |
| `PATCH /api/v1/users/:userId/status` | A | `{status: ACTIVE\|FLAGGED\|BANNED_CASH}` |

### Ponude i katalog

| Metoda i putanja | Auth | Opis |
| --- | --- | --- |
| `POST /api/v1/quotes` | J | `{category, location:{latitude, longitude, accuracy?}}` → `{amount, currency:"RSD", etaMinutes, breakdown, surchargeNote, allowedTiers, summary}`; `422` nepoznata kategorija/tier |
| `GET /api/v1/catalog` | J | Sve aktivne delatnosti sa ugneždenim poslovima |
| `GET /api/v1/catalog/verticals` | J | Delatnosti; `?includeInactive=true` uključuje neaktivne |
| `GET /api/v1/catalog/job-types` | J | Poslovi; filteri `?verticalId=`/`?verticalCode=`, `?includeInactive=true`; svaki posao nosi i `value` (= legacy ili kod malim slovima) |
| `POST /api/v1/catalog/verticals` | A | Upsert delatnosti `{code, label, hint?, sortOrder?, status?}` → `201` |
| `POST /api/v1/catalog/job-types` | A | Upsert posla `{verticalCode, code, label, hint?, legacyValue?, ...}` → `201`; nepoznat `verticalCode` → `400` |

### Zahtevi

| Metoda i putanja | Auth | Opis |
| --- | --- | --- |
| `POST /api/v1/requests` | K (demo-režim: J) | `{category, description?, location, paymentMethodId?, customerId?, providerId?, serviceId?}` → `201 {id, status:"MATCHING", quote, breakdown?, eligibleProviderCount?, expiresAt, autoDispatch}`; direktna varijanta vraća i `offerId`, `providerId`, `service` |
| `GET /api/v1/requests/open/matching` | J* | Otvoreni matching zahtevi za inbox majstora: `{requests:[{id, category, quoteAmount, etaMinutes, latitude, longitude, createdAt}]}` |
| `GET /api/v1/requests/:id` | J* | Detalji zahteva + dodeljeni majstor (avatar, ocena i broj ocena, tip, status, lokacija); **PIN se nikad ne vraća** |
| `POST /api/v1/requests/:id/accept` | P | Prihvata zahtev/ponudu; rezerviše proviziju, generiše PIN, setuje `EN_ROUTE` radni status; `402` nedovoljno kredita, `403` nije verifikovan/dostupan/pogodna kategorija/tuđa ponuda, `409` već dodeljen |
| `POST /api/v1/requests/:id/decline` | P | Odbija direktnu ponudu → zahtev `CANCELLED` (`PROVIDER_DECLINED`) |
| `POST /api/v1/requests/:id/en-route` | P (dodeljeni) | `ASSIGNED -> EN_ROUTE`; emituje `request.en_route` sobi |
| `POST /api/v1/requests/:id/on-site` | P (dodeljeni) | `EN_ROUTE -> ON_SITE`; emituje `request.on_site` |
| `POST /api/v1/requests/:id/complete` | K | `{pin (4–6), rating?, comment?}` — PIN-završetak kupca: capture provizije, rezervacija `CAPTURED`, ocena ako je poslata; `400` pogrešan/istekao PIN |
| `POST /api/v1/requests/:id/provider-complete` | P (dodeljeni) | PIN-završetak od strane majstora (`PROVIDER_SELF_COMPLETED`) |
| `POST /api/v1/requests/:id/rate` | K | `{rating 1–5, comment?≤2000}` — ocena posle završetka (zahtev mora biti `COMPLETED`, inače `409`) |
| `POST /api/v1/requests/:id/cancel` | K (demo-režim: J) | Otkazivanje kupca uz refund/penal po tabeli stanja; emituje `request.cancelled` |
| `GET /api/v1/requests/:id/location` | J* | Polling fallback praćenja: `{latitude, longitude, distanceKm, etaMinutes, status, updatedAt}` |

\* Neke čitalačke rute u trenutnoj implementaciji proveravaju samo postojanje podataka (bez sesije) — vidi ograničenja u poglavlju 28. Čuvajte osetljive ID-jeve u skladu sa tim dok se autorizacija ne pooštri.

### Majstori

| Metoda i putanja | Auth | Opis |
| --- | --- | --- |
| `POST /api/v1/providers/register` | J | `{name, phone, password≥8, type?, latitude, longitude, serviceRadiusKm=15?, verticalCodes?, categories?, bio?, serviceArea?}` → `201` profil + sesija (cookie) ; `409` telefon već postoji; bez veština poruka poziva da se profil dopuni |
| `POST /api/v1/providers/session` | J | Prijava `{phone, password}` → `{expiresAt, provider}` + cookie; `401` pogrešan telefon/lozinka |
| `DELETE /api/v1/providers/session` | P | Odjava (opoziv sesije) → `204` |
| `GET /api/v1/providers/me` | P | Sopstveni profil (fleet JSON sa ocenom/brojem ocena i avatarom) |
| `PATCH /api/v1/providers/me` | P | Izmena profila: ime, bio, avatar (data-URL), zona, lokacija, radijus, `categories`, `verticalCodes` (tip se zaključuje iz kategorija) |
| `GET /api/v1/providers/me/requests` | P | Zahtevi dodeljeni majstoru |
| `GET /api/v1/providers/me/services` | P | Sopstveni cenovnik |
| `POST /api/v1/providers/me/services` | P | Nova usluga `{name, description?, priceRsd>0≤1.000.000, active?=true, jobTypeCode?}` → `201`; `403` ako majstor nema taj posao u veštinama, `422` nepoznat posao |
| `PATCH /api/v1/providers/me/services/:serviceId` | P | Delimična izmena usluge |
| `DELETE /api/v1/providers/me/services/:serviceId` | P | Brisanje usluge → `204` |
| `GET /api/v1/providers/me/offers` | P | Poslate (pending) ponude upućene majstoru sa podacima zahteva |
| `GET /api/v1/providers/catalog` | J | Katalog dostupnih majstora sa aktivnim uslugama; `?category=` sužava na majstore koji smeju i nude tu kategoriju (`422` nepoznata) |
| `GET /api/v1/providers` | J | Verifikovani dostupni majstori; `?all=true` vraća sve |
| `GET /api/v1/providers/:id` | J | Profil majstora |
| `GET /api/v1/providers/:id/services` | J | Aktivne usluge majstora |
| `POST /api/v1/providers/:id/status` | P (sopstveni) | `{status: OFFLINE\|ONLINE_AVAILABLE}`; online zahteva verifikaciju (`403`); nedozvoljen prelaz → `409` |
| `PUT /api/v1/providers/:id/categories` | P (sopstveni) | `{categories≤40, verticalCodes≤20?}` — zamena skupa veština (tip se zaključuje) |
| `POST /api/v1/providers/:id/verify` | A | `{decision: VERIFIED\|REJECTED}`; odbijanju automatski `OFFLINE` |
| `POST /api/v1/providers/:id/location` | P (sopstveni) | `{latitude, longitude}` — ažurira poziciju majstora |

Redosled registarcije ruta: `/providers/me`, `/providers/me/*` i `/providers/catalog` namerno su registrovane pre `/providers/:id`. Slično, `GET /requests/open/matching` je pre `/requests/:id`.

### Plaćanja i novčanik

| Metoda i putanja | Auth | Opis |
| --- | --- | --- |
| `POST /api/v1/payments/reservations` | J* | `{requestId, amount, currency:"RSD", paymentMethodId?}` → `201` rezervacija u statusu `AUTHORIZED`; `409` već postoji, `400` iznos ≠ ponuda |
| `GET /api/v1/wallet/:providerId` | P (sopstveni)/A | `{providerId, availableCredits, reservedCredits}` |
| `GET /api/v1/wallet/:providerId/ledger` | P (sopstveni)/A | `{providerId, entries:[...]}` hronološki |
| `POST /api/v1/wallet/topup` | P (sopstveni)/A | `{amountRsd≤100000, idempotencyKey≥8, note?, providerId?(samo admin)}` → `201` |
| `POST /api/v1/wallet/:providerId/welcome-bonus` | P (sopstveni)/A | Dodeljuje/ponavlja bonus od 1.000 RSD (idempotentno) |

### HTTP kodovi u praksi

`400` nevalidan ulaz (Zod `details`) / pogrešan PIN · `401` sesija nedostaje/nevalidna, OTP istekao/pogrešan · `402` nedovoljno kredita u novčaniku · `403` zabranjeno (tuđi resursi, neverifikovan majstor, `BANNED_CASH`, admin ključ) · `404` resurs ne postoji · `409` konflikt stanja (već dodeljen, nedozvoljen prelaz, rezervacija već postoji) · `422` nepoznata kategorija/posao/tier · `429` OTP rate limit · `503` SMS nije konfigurisan / baza nije spremna (produkcija).

> Ukupno: **52 HTTP endpointa** (2 health + 50 pod `/api/v1`) i 2 klijentska Socket.IO događaja (`tracking.subscribe`, `tracking.location`).

---

## 24. Primeri poziva (curl)

Fiksna ponuda (Beograd, guma, danju → 1.800 RSD; noću/na autoputu iznos raste koeficijentima):

```bash
curl -X POST http://localhost:4000/api/v1/quotes \
  -H "content-type: application/json" \
  -d '{"category":"flat tire","location":{"latitude":44.8176,"longitude":20.4633}}'
```

OTP prijava kupca (u razvoju odgovor na prvi poziv sadrži `debugCode`):

```bash
curl -X POST http://localhost:4000/api/v1/auth/otp/send \
  -H "content-type: application/json" -d '{"phone":"0601234567"}'

curl -X POST http://localhost:4000/api/v1/auth/otp/verify \
  -c cookies.txt -H "content-type: application/json" \
  -d '{"phone":"0601234567","code":"123456"}'
```

Kreiranje zahteva i (opciono) kartična rezervacija istih podataka:

```bash
curl -X POST http://localhost:4000/api/v1/requests \
  -b cookies.txt -H "content-type: application/json" \
  -d '{"category":"battery","location":{"latitude":44.8176,"longitude":20.4633}}'

curl -X POST http://localhost:4000/api/v1/payments/reservations \
  -H "content-type: application/json" \
  -d '{"requestId":"<id-iz-prethodnog-odgovora>","amount":1500,"currency":"RSD"}'
```

Registracija majstora i odlazak „online“:

```bash
curl -X POST http://localhost:4000/api/v1/providers/register \
  -c provider.txt -H "content-type: application/json" \
  -d '{"name":"Mika Majstor","phone":"0609876543","password":"lozinka123","latitude":44.82,"longitude":20.46,"serviceRadiusKm":20,"categories":["JUMP_START","TIRE_ASSIST"],"verticalCodes":["ROADSIDE"]}'

curl -X POST http://localhost:4000/api/v1/providers/<providerId>/status \
  -b provider.txt -H "content-type: application/json" -d '{"status":"ONLINE_AVAILABLE"}'
```

Socket.IO praćenje iz Node skripte (ilustracija):

```js
import { io } from "socket.io-client";
const socket = io("http://localhost:4000");
socket.emit("tracking.subscribe", { requestId: "<requestId>" });
socket.on("tracking.location", (p) => console.log(p.providerLocation, p.etaMinutes));
socket.on("request.accepted", (p) => console.log("PIN:", p.completionPin));
```

## 25. Testovi i CI

| Workspace | Komanda | Runner | Šta pokriva |
| --- | --- | --- | --- |
| API | `npm test -w @krecem/api` | `node:test` preko `tsx` (`NODE_ENV=test`, auto-dispatch isključen, demo kupac dozvoljen) | `test/api.test.ts` (health/CORS zaglavlja, quote→request→accept→cancel tok, PIN se ne izlaže u JSON-u, neverifikovan majstor odbijen, PRO-only kategorije, fleet gate-ovi, rezervacija + PIN završetak, OTP + vozilo + `BANNED_CASH`, OTP-sesija zahtev, sesija/profil/usluge majstora), `test/domain.test.ts` (OTP normalizacija i vozilo, fleet pravila, auto-dispatch tie-break (noviji majstor), PIN heš/validacija, mašina stanja, cene po tieru/zoni/noći, wallet ledger transakcionost i idempotentnost reserve/capture/refund), `test/config.test.ts` (produkcija zahteva CORS origine, parsiranje porta, nevalidan port) |
| Web | `npm test -w @krecem/web` | Vitest 4 | `src/App.test.tsx` — smoke test (opseg cena) |
| Mobile | `npm test -w @krecem/mobile` | `node:test` preko `tsx` | `test/api-config.test.ts` — rezolucija API URL-a (Expo host / eksplicitni URL) i oblik payload-a |
| Shared | `npm test -w @krecem/shared` | `node --test` | skripta postoji; bez sopstvenih test fajlova u paketu |

```bash
npm test                          # svi workspace-i (root: run --workspaces --if-present)
npm run db:validate               # provera Prisma šeme (i u CI-ju)
```

**GitHub Actions** (`.github/workflows/ci.yml`, svaki `push` i `pull_request`, Node iz `.nvmrc`, keš npm): `npm ci --legacy-peer-deps` → `npm run db:generate` → `npm run db:validate` → `npm test` → `npm run build`. CI nema PostgreSQL servis — testovi rade na in-memory store-u (zato `DATABASE_URL` služi samo generate/validate koracima), što znači da Prisma pristup bazi nije testiran u CI-ju.

Preporučena lokalna provera pre commit-a:

```bash
npm run db:validate && npm test && npm run build
```

## 26. Skripte po workspace-ima

Root (`package.json`):

| Skripta | Akcija |
| --- | --- |
| `npm run dev` | `dev:web` |
| `npm run dev:web` | API + web paralelno (`concurrently`) |
| `npm run dev:api` | samo API |
| `npm run dev:mobile` | API + Expo |
| `npm run build` / `npm test` | svi workspace-i (`--workspaces --if-present`) |
| `npm run db:generate` | `prisma generate` |
| `npm run db:validate` | `prisma validate` |
| `npm run db:migrate:dev` / `db:migrate:deploy` / `db:migrate:status` | migracije |
| `npm run db:seed` | `prisma db seed` |

`@krecem/web`: `dev` (Vite, `--host 0.0.0.0`), `build` (`tsc -b && vite build`), `test` (Vitest), `preview` (Vite preview).

`@krecem/api`: `dev` (`tsx watch --env-file=../../.env src/index.ts`, uz `predev` build shared-a), `build` (`tsc`, uz `prebuild` Prisma generate sa dummy lokalnim `DATABASE_URL`-om), `start` (`node dist/index.js`, uz `prestart` build shared-a), `test` (`cross-env NODE_ENV=test tsx --test test/**/*.test.ts`, uz `pretest` build shared-a).

`@krecem/mobile`: `dev`/`start` (`expo start`), `android` (`expo start --android`), `ios` (`expo start --ios`), `build` (`expo export --platform web`), `test` (`tsx --test test/**/*.test.ts`).

`@krecem/shared`: `build` (`tsc`), `test` (`node --test`).

## 27. Bezbednost

- **Sesije:** jaki slučajni tokeni (32 bajta), u bazi samo SHA-256 heševi; 7 dana važenja; cookie-ji `httpOnly`, `SameSite=Lax`, `Secure` u produkciji; majstorska prijava zamenjuje prethodnu sesiju.
- **Lozinke majstora:** `scrypt` sa nasumičnom soli po korisniku i konstantno-vremenskim poređenjem.
- **OTP i PIN:** kodovi se ne čuvaju u čistom obliku (SHA-256 sa `phone:`/`requestId:` prefiksom); OTP 5 min / 5 pokušaja / cooldown-i; PIN važi 6 časova i ne izlazi u REST odgovorima (samo u Socket.IO `request.accepted`). Test u `api.test.ts` ovo eksplicitno potvrđuje.
- **HTTP zaštite:** Helmet (u kodu isključen CSP — `contentSecurityPolicy: false`; HSTS samo u produkciji), JSON body limit 2 MB, CORS allowlist (produkcija strogo po `CORS_ORIGINS`; razvoj dodatno dozvoljava `localhost`/`127.0.0.1` origine), `trust proxy` samo u produkciji.
- **Validacija:** svi ulazi prolaze Zod šeme (`modules/schemas.ts`), uključujući ograničenja cena usluga, dužine polja i avatar data-URL (samo slike do 500 kB).
- **Novčanik:** transakcije sa zaključavanjem reda (`FOR UPDATE`) i jedinstvenim idempotency ključevima; zabranjeno dvostruko knjiženje.
- **Autorizacija po vlasništvu:** majstor može samo nad sopstvenim resursima (profil, usluge, status, lokacija, novčanik, dodeljeni zahtevi); kupac nad sopstvenim zahtevima/vozilom; admin rute traže `x-catalog-admin-key`.
- **Produkciona tvrdoća konfiguracije:** bez `CORS_ORIGINS`/`DATABASE_URL` produkcija ne startuje; bez baze produkcija ne radi (nema tihi fallback); konzolni SMS u produkciji odbija rad.

## 28. Ograničenja i poznata stanja implementacije

Da bi README bio pošten prema onome što kod danas radi (i ne radi):

1. **Nema stvarnog procesora plaćanja.** Kartična rezervacija je interni zapis (`AUTHORIZED`/`CAPTURED`) bez PSP poziva; model `PaymentEvent` postoji za buduće webhook-e. Gotovina je potpuno van sistema.
2. **SMS zahteva eksterni HTTP endpoint.** `SMS_PROVIDER=http` šalje generički `POST {phone, code, message}`; pravi SMS provajder u produkciji morate prilagoditi/povezati. Docker Compose i Fly konfigurišu `SMS_PROVIDER=console` uz `NODE_ENV=production`, što će OTP slanje odbiti sa `503` — zamenite podešavanjem iz poglavlja 17/22 pre puštanja u rad.
3. **Auto-dispatch simulira kretanje.** Posle automatske dodele server šalje sintetičke `tracking.location` tačke i sam prelazi zahtev u `EN_ROUTE` (poglavlje 8). Za stvarnu primenu uklonite tajmer simulacije i oslonite se na majstorsko slanje lokacije.
4. **Katalog na API-ju je memorijski.** Upisi admin ruta menjaju in-memory katalog; sinhronizacija sa bazom dešava se u seed-u. Restart API-ja vraća katalog na seed stanje.
5. **Fiksne cene pokrivaju samo 8 putnih kategorija.** Ostali poslovi iz kataloga (uključujući proširenu putnu pomoć) koriste majstorske cenovnike/direktne ponude; za njih nema zone/noć kalkulacije.
6. **Zone i ETA su heuristike.** Zona se određuje bounding-box/radijus pravilima oko 4 velika grada (bez PostGIS-a i bez rutiranja); ETA praćenja je vazdušna linija po ~28 km/h.
7. **Dve čitalačke rute bez sesije.** `GET /requests/open/matching` i `GET /requests/:id` (+ `GET /requests/:id/location`) u trenutnom kodu ne zahtevaju sesiju. `tracking.subscribe` takođe nema proveru identiteta (dovoljno je znati `requestId`). Za produkciju pooštriti autorizaciju i suziti emitovanje `request.accepted` (danas se emituje i globalno, osim sobi) na sobu zahteva.
8. **Avatari su fajl-lokalni.** Čuvaju se u JSON fajlu na API instanci; na Fly/Docker-u nestaju sa mašinom ako nema volumen. Za produkciju prebaciti na objektno skladište/CDN.
9. **Tajmeri su u memoriji procesa.** Matching timeout i auto-dispatch koriste `setTimeout`; oni se rekonstruišu pri startu za `MATCHING` zahteve iz baze, ali kod horizontalnog skaliranja na više instanci potreban je red poslova/leader.
10. **Models bez punih ruta:** `ProviderSubscription`, `ProviderDocument`, `AuditEvent`, `AuthIdentity` (osim upisa pri OTP-u) i istorija `LocationUpdate` u bazi postoje u šemi, ali nemaju sopstvene API rute/UI u ovom repozitorijumu. Ocene postoje (`Rating`, prosek na profilu majstora).
11. **Mobilna aplikacija je demo verzija** vozačkog toka (poglavlje 21) — bez prijave, praćenja uživo i majstorskog režima.
12. **Web je SPA bez serverskog renderovanja.** SEO meta se podešava na klijentu po ruti; `vercel.json` rewrite i API statički fallback služe samo za rutiranje.

## 29. Rešavanje problema (troubleshooting)

| Simptom | Verovatan uzrok | Rešenje |
| --- | --- | --- |
| API pada sa `CORS_ORIGINS must contain…` / `DATABASE_URL is required in production` | Produkcioni režim bez obaveznih env vrednosti | Postavite obe vrednosti (poglavlje 17) |
| API u produkciji baca `USE_DATABASE=true and DATABASE_URL are required` | Nedostaje `USE_DATABASE=true` u env-u | Postavite `USE_DATABASE=true` i tačan `DATABASE_URL` |
| `Cannot find module ... generated/prisma` / PrismaClient greške | Klijent nije generisan | `npm run db:generate` (ili build API-ja koji uključi `prebuild`) |
| Migracije padaju / „schema krecem does not exist“ | Baza nije kreirana ili `DATABASE_URL` pokazuje pogrešno | Kreirajte bazu `road_assistance`; proverite korisnika/lozinku; `npm run db:migrate:dev` |
| `GET /api/health/ready` vraća `503` | Produkcija + baza nedostuptna | Proverite PostgreSQL i `DATABASE_URL`; u razvoju proverite log `[store] …` |
| OTP kod ne stiže / `503 SMS provider is not configured` | `SMS_PROVIDER=console` u produkciji ili `http` bez URL-a | Dev: pročitajte kod u logu servera `[sms] OTP for …` (ili `debugCode` u odgovoru). Prod: `SMS_PROVIDER=http` + `SMS_HTTP_URL` (+ token) |
| Uvek `429` na OTP slanje | Cooldown 30 s po broju / 5 s po IP-ju | Sačekajte, proverite broj (`+381…`) |
| Majstor ne može da uključi „dostupan“ (`403 Provider is not verified`) | Nalog `PENDING` | Admin verifikacija `POST /providers/:id/verify` sa admin ključem, ili `PROVIDER_AUTO_VERIFY=true` (samo gde je prihvatljivo) |
| Zahtev zauvek ostaje `MATCHING` | `AUTO_DISPATCH=false`, test režim, ili nema prihvatljivog majstora (verifikacija/status/radijus/kategorija) | Pogledajte `eligibleProviderCount`; proverite majstore (`GET /providers?all=true`); ručno prihvatite |
| `402 Insufficient credits` pri ručnom prihvatanju | Novčanik majstora nema dovoljno za proviziju | `POST /wallet/topup` (welcome bonus od 1.000 uglavnom pokriva prve poslove) |
| `400 Invalid completion PIN` / `expired or missing` | Pogrešan PIN ili posle 6 časova | PIN dolazi u `request.accepted` događaju; posle isteka kreirajte novi zahtev |
| Web pokazuje Beograd umesto moje lokacije | GPS odbijen/nedostupan (fallback) | Dozvolite lokaciju u pregledaču ili koristite dugme za preciznu lokaciju |
| Mobilna aplikacija ne može do API-ja | `localhost` na fizičkom uređaju | Postavite `EXPO_PUBLIC_API_URL=http://<IP>:4000` i restartujte Expo sa `--clear` |
| U produkciji web rute daju 404/blank | Nije izgrađen `apps/web/dist` ili otvorena pogrešna adresa | Izgradite web (`npm run build -w @krecem/web`); u Docker/Fly režimu otvorite port 4000 (isti origin) |
| Port 4000/5173 zauzet | Druga instanca/dev server | Ugasite prethodni proces ili promenite `PORT` (API) / Vite će ponuditi sledeći slobodan port |

## 30. Razvojni tok i konvencije

- **Monorepo:** root skripte delegiraju workspace-ima (`--workspaces --if-present`); novi paket mora biti pod `apps/` ili `packages/` da bi ga npm workspaces video.
- **Shared paket:** promene pravila cene idu u `packages/shared/src/pricing.ts` (jedini izvor istine); API (`pricing.service.ts`) i web/mobilna troše ih preko `@krecem/shared`. API build uvek prvo gradi shared (`prebuild`/`prestart`).
- **Migracije:** svaka izmena šeme → `npm run db:migrate:dev` (kreira migraciju), zatim proveriti `npm run db:generate`; seed ažurirati istovremeno ako se menja katalog/demo podaci.
- **Stil commit-a** (prema istoriji repozitorijuma): konvencijski tipovi, npr. `feat(api): …`, `fix(api): …`, `refactor(api): …`, `build(infra): …`.
- **Git:** glavna grana je `main`. Pre commit-a proveriti `git status`/`git diff`; ne commitovati `.env`, `dist/`, `node_modules/` niti generisani Prisma klijent (sve je u `.gitignore`).

## 31. Licenca

Projekat je privatan (`"private": true` u root i workspace `package.json` fajlovima) i nema `LICENSE` fajl — sva prava zadržava autor/vlasnik repozitorijuma.

---

## Dodatak A: Mapiranje legacy kategorija

`resolveInterventionCode()` prihvata i kodove i legacy vrednosti (mala slova, neosetljivo na veličinu):

| Legacy / ulaz | Kanonski kod |
| --- | --- |
| `battery` | `JUMP_START` |
| `flat tire` | `TIRE_ASSIST` |
| `fuel` | `FUEL_DELIVERY` |
| `lockout` | `LOCKOUT` |
| `towing` | `TOW_OTHER` |
| `mechanic` | `MECHANIC` |
| `accident` | `ACCIDENT` |
| `electrical` | `ELECTRICAL` |
| `JUMP_START`, `TIRE_ASSIST`, … (velika slova) | isti kod |

Bilo šta drugo → `UnknownInterventionCodeError` (`422`). Katalog artikli van ovih 8 kodova (npr. `WINCH_RECOVERY`, `OIL_CHANGE`, `PIPE_LEAK`) postoje kao veštine/cenovnik, ali ne prolaze fiksnu kalkulaciju.

## Dodatak B: Demo i seed podaci

**PostgreSQL seed** (`prisma/seed.ts`, fiksni UUID-ovi):

| Entitet | Vrednosti |
| --- | --- |
| Majstor 1 | `00000000-0000-4000-8000-000000000011` (user `…21`), „Marko Pomoć“, `ROADSIDE_HELPER`, veštine `JUMP_START/TIRE_ASSIST/FUEL_DELIVERY/LOCKOUT`, Beograd (44.8176, 20.4633), radijus 15 km, `VERIFIED` + `ONLINE_AVAILABLE`, telefon `+381601112223` |
| Majstor 2 | `00000000-0000-4000-8000-000000000012` (user `…22`), „AutoMaster Beograd“, `PROFESSIONAL`, veštine `TOW_OTHER/MECHANIC/ACCIDENT/ELECTRICAL/LOCKOUT`, Beograd (44.8125, 20.4759), radijus 25 km, `VERIFIED` + `ONLINE_AVAILABLE`, telefon `+381601112224` |
| Usluge | Zamena gume 1.800 (`TIRE_ASSIST`), Paljenje akumulatora 1.500 (`JUMP_START`), Mehaničar na terenu 3.500 (`MECHANIC`), Električni kvar 4.200 (`ELECTRICAL`) RSD |
| Novčanici | po 5.000 RSD raspoloživo za oba majstora |
| Katalog | 20 delatnosti, 95 poslova (sinhronizovano u bazu) |

**In-memory demo store** (bez baze): `provider-1` „Marko Pomoć“ (helper, Beograd, `VERIFIED`/`ONLINE_AVAILABLE`), `provider-2` „AutoMaster Beograd“ (professional, `VERIFIED`/`ONLINE_AVAILABLE`), `provider-3` „Brza Pomoć NS“ (helper, Novi Sad, `PENDING`/`OFFLINE` — služi testu „neverifikovan majstor odbijen“); usluge: Paljenje akumulatora 2.000, Zamena gume 2.500, Šlep služba 5.500, Mehaničar na terenu 4.500 RSD. Demo kupac: `00000000-0000-4000-8000-000000000001` (odnosno `DEMO_CUSTOMER_ID`).

## Dodatak C: Pojmovnik

| Pojam | Značenje u projektu |
| --- | --- |
| **Quote / ponuda cene** | Stateless izračunata fiksna cena + ETA za kategoriju i lokaciju (`POST /api/v1/quotes`); ne poistovećivati sa `ProviderOffer` |
| **Offer / ponuda majstora** | `ProviderOffer` — direktna ponuda izabranom majstoru da prihvati zahtev |
| **P2P_HELPER / PRO_PARTNER** | Tier-i u `@krecem/shared` (odnosno `ROADSIDE_HELPER`/`PROFESSIONAL` u bazi/API-ju) — ko sme da radi koju kategoriju |
| **Auto-dispatch** | Automatska dodela najbližem prihvatljivom majstoru posle ~2,5 s |
| **Provizija** | 15% cene (min. 200 RSD) koju platforma rezerviše pa naplati iz novčanika majstora |
| **Ledger** | Neizmenjiva knjiga novčanika (`WalletLedger`) sa balansom posle svake stavke |
| **Completion PIN** | 6-cifreni kod kojim kupac/majstor zatvara posao; u bazi samo heš, važi 6 časova |
| **Zone / noć** | Koeficijenti cene: grad/prigradsko/magistrala/autoput (1,0/1,15/1,30/1,50) i noć 22–06h (×1,25) |
| **Vertical / job type** | Delatnost / vrsta posla u katalogu (20 / 95) |
