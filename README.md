# Krećem

**Pomoć na putu u Srbiji** — platforma koja povezuje vozače u kvaru sa kvalifikovanim majstorima u okolini. Vozač izabere kvar, vidi cenu unapred i pošalje zahtev, a dolazak majstora prati uživo na mapi.

## Funkcionalnosti

**Za vozače**

- Izbor vrste kvara (paljenje na kablove, guma, gorivo, zaključan auto, šlep, mehaničar, nezgoda, elektrika) uz lokaciju na mapi
- Fiksna ponuda pre slanja zahteva — cena se računa po pravilima iz `@krecem/shared` paketa (kategorija, tier majstora, zona i noćni termin)
- Slanje zahteva, praćenje majstora uživo (Socket.IO), otkazivanje
- Završetak posla PIN kodom koji potvrđuje dolazak/završetak intervencije

**Za majstore i pomagače**

- Registracija i profil: veštine (kategorije intervencija), zona/radijus rada, opis, verifikacija
- Dashboard: pregled zahteva i ponuda, prihvatanje/odbijanje, statusi dolaska (`EN_ROUTE` → `ON_SITE` → završetak)
- Sopstveni cenovnik usluga (kreiranje, izmena, brisanje)
- Online/offline status dostupnosti i slanje lokacije uživo
- Novčanik majstora: dopune (top-up), welcome bonus, rezervacije sredstava po zahtevu i pregled knjige (ledger)

**Sistem**

- Automatsko dodeljivanje zahteva najbližem kvalifikovanom majstoru u radijusu i odgovarajućoj kategoriji (auto-dispatch, može se isključiti), uz slanje ponuda i istekanje nepreuzetih zahteva
- Prijava korisnika OTP kodom, profil vozila i statusi korisnika
- Sesije majstora (prijava/odjava sa tokenom)
- Rezervacije plaćanja po zahtevu (autorizacija → naplata/oslobađanje/refundacija) i idempotentna knjiga novčanika
- Real-time događaji: `request.created`, `request.offer`, `request.accepted`, `request.completed`, `request.cancelled`, `request.matching_failed`, praćenje lokacije (`tracking.subscribe`, `tracking.location`)

## Kako aplikacija radi

### 1. Vozač prijavljuje kvar

Vozač na webu (ili u mobilnoj aplikaciji) izabere jednu od 8 kategorija intervencije i potvrdi svoju lokaciju na mapi / GPS-om, zatim izabere način plaćanja: gotovinu na licu mesta ili karticu (rezervacija sredstava). Može i direktno da izabere konkretnog majstora iz kataloga i njegovu uslugu iz njegovog cenovnika — tada se zahtev šalje samo njemu kao ponuda.

### 2. Cena se zna unapred

Osnovne cene (RSD) i ko sme da ih radi određuje `packages/shared/src/pricing.ts`:

| Kategorija | Osnovna cena | P2P pomagač | Profesionalni partner |
| --- | ---: | :---: | :---: |
| Paljenje na kablove | 1.500 | ✓ | ✓ |
| Pukla guma / zamena točka | 1.800 | ✓ | ✓ |
| Nestalo gorivo | 800 | ✓ | ✓ |
| Zaključan auto | 2.000 | — | ✓ |
| Šlep / veći kvar | 3.500 | — | ✓ |
| Mobilni mehaničar | 2.500 | — | ✓ |
| Saobraćajna nezgoda | 2.000 | — | ✓ |
| Električni kvar | 2.000 | — | ✓ |

Konačna cena množi osnovnu cenu koeficijentom zone (grad 1,0; prigradsko 1,15; magistralni put 1,30; autoput 1,50) i, u noćnom terminu (22–06h), dodatnih 1,25. Procena dolaska (ETA) zavisi od toga da li posluju pomagač ili profesionalac, a uz cenu idu i napomene o mogućim doplatama (npr. krpljenje gume, cena goriva, cena po km za šlep).

### 3. Pronalaženje majstora (matching)

Ako vozač nije izabrao majstora, zahtev se objavljuje svim kvalifikovanim majstorima. Posle oko 2,5 sekunde **auto-dispatch** bira najbližeg majstora koji je verifikovan, trenutno dostupan (online), u svom radijusu rada i sme da radi tu kategoriju; pri jednakoj udaljenosti prednost ima novije registrovan. Pre dodele majstoru se iz novčanika rezervišu krediti (provizija platforme), a sistem kreira i PIN za završetak posla (čuva se samo heš, važi 6 časova). Ako se niko ne javi u roku od 60 sekundi, zahtev ističe i vozač može da pokuša ponovo.

### 4. Dolazak i praćenje uživo

Tok zahteva je: `CREATED → MATCHING → ASSIGNED → EN_ROUTE → ON_SITE → COMPLETED` (ili `CANCELLED`). Majstor prihvati/odbije ponudu, označi polazak i dolazak na lokaciju, a vozač prati njegovu lokaciju uživo preko Socket.IO (majstor šalje svoju poziciju, vozač je vidi na mapi).

### 5. Završetak i naplata

Posao se završava unosom PIN koda (vozač ga pokazuje/potvrđuje kodom koji je dobio od sistema) ili majstor sam prijavi završetak. Tada se rezervisana provizija konačno naplaćuje iz novčanika majstora — provizija je 15% cene, minimum 200 RSD. Otkazivanje nakon dodele vraća rezervisane kredite, osim ako otkaže majstor, kada se primenjuje penal.

### 6. Strana majstora

Majstor se registruje (profil, veštine, zona i radijus rada), prolazi verifikaciju (`PENDING → VERIFIED/REJECTED`) i tek verifikovan i dostupan može da prima zahteve. U dashboardu upravlja zahtevima i ponudama, radnim statusom (offline / dostupan / na putu / na lokaciji), cenovnikom svojih usluga i novčanikom (dopune, welcome bonus, pregled knjige). Korisnici se prijavljuju OTP kodom na telefon, uz profil vozila; blokirani korisnici (`BANNED_CASH`) ne mogu da prave zahteve s gotovinskim plaćanjem.

### 7. Mobilna aplikacija

Mobilna (Expo/React Native) aplikacija pokriva osnovni tok za vozača: dozvola za lokaciju, izbor kvara, prikaz cene i ETA, slanje zahteva pomagačima i praćenje statusa.

## Tehnologije

| Deo | Tehnologije |
| --- | --- |
| Monorepo | npm workspaces, TypeScript, Node.js 24 (`.nvmrc`) |
| `apps/web` | React 19, Vite 7, React Router 7, Leaflet, Socket.IO client |
| `apps/api` | Express 5, Socket.IO 4, Zod, Helmet, CORS, `tsx` |
| Baza | PostgreSQL, Prisma 7 (`@prisma/adapter-pg`) |
| `apps/mobile` | Expo 54, React Native 0.81 |
| `packages/shared` | Zajednički tipovi i pravila cena (`@krecem/shared`) |

## Struktura repozitorijuma

```
apps/
  web/                 React + Vite web aplikacija (/, /about, /login, /dashboard/*)
  api/                 Express + Socket.IO API (port 4000)
    src/domain/        pravila: cene, dodela, stanja zahteva, novčanik, PIN, flota majstora
    src/modules/       rute: auth, quotes, requests, providers, payments, wallet, tracking
    src/infrastructure/ pristup bazi (Prisma repozitorijumi) i in-memory demo store
  mobile/              Expo / React Native aplikacija
packages/
  shared/              tipovi, kategorije intervencija i kalkulacija cene
prisma/
  schema.prisma        modeli baze
  migrations/          migracije
  seed.ts              demo podaci (majstori i usluge)
```

## Zahtevi

- Node.js 24 i npm
- PostgreSQL (za rad sa bazom; bez baze se koristi in-memory demo store — vidi ispod)

## Pokretanje

```bash
git clone <repo> krecem
cd krecem
npm install
cp .env.example .env   # Windows (PowerShell): Copy-Item .env.example .env
```

### Baza podataka (preporučeno)

```bash
# kreirajte bazu road_assistance u PostgreSQL-u, pa:
npm run db:migrate:dev   # primenjuje migracije
npm run db:seed          # demo majstori i usluge
```

`.env.example` podrazumevano ima `USE_DATABASE=true`. Ako postavite `USE_DATABASE=false`, API radi sa seeded in-memory store-om — dobro za brzi demo bez PostgreSQL-a (podaci se tada ne čuvaju između restarta).

### Razvoj

```bash
npm run dev          # API (4000) + web (5173) uporedo
npm run dev:web      # samo web + API
npm run dev:api      # samo API
npm run dev:mobile   # API + Expo (mobilna aplikacija)
```

- Web: <http://localhost:5173> — rute `/`, `/about`, `/login`, `/cookies`, `/dashboard`, `/dashboard/requests`, `/dashboard/services`, `/dashboard/profile`
- API: <http://localhost:4000> — provera zdravlja: `GET /api/health` i `GET /api/health/ready`

### Produkcija (build)

```bash
npm run build        # svi workspace-i (API prebuild generiše Prisma klijent)
npm run build -w @krecem/web
npm run build -w @krecem/api
```

Napomena: kada je `NODE_ENV=production`, API obavezno zahteva `CORS_ORIGINS` (lista dozvoljenih origin-a) i `DATABASE_URL`.

## Konfiguracija (`.env`)

| Varijabla | Opis | Podrazumevano |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL konekcija | `postgresql://postgres:postgres@localhost:5432/road_assistance` |
| `USE_DATABASE` | `true` = PostgreSQL, `false` = in-memory store | `true` (u `.env.example`) |
| `PORT` | Port API-ja | `4000` |
| `NODE_ENV` | `development` / `test` / `production` | `development` |
| `CORS_ORIGINS` | Dozvoljeni origin-i (zapeta lista); obavezno u produkciji | localhost:5173, 8081, 19006 |
| `AUTO_DISPATCH` | `false` isključuje automatsku dodelu (ručna dodela) | uključeno (~2,5 s) |
| `DEMO_CUSTOMER_ID` | Rezervni korisnik kada zahtev nema `customerId` | — |
| `VITE_API_URL` | URL API-ja za web (bez njega: `http://localhost:4000`) | — |
| `EXPO_PUBLIC_API_URL` | URL API-ja za mobilnu aplikaciju (bez njega se koristi host iz Expo-a) | — |

## API pregled

Sve rute, osim health check-ova, su pod `/api/v1`:

| Grupa | Glavne rute |
| --- | --- |
| Health | `GET /api/health`, `GET /api/health/ready` |
| Autentikacija | `POST /auth/otp/send`, `POST /auth/otp/verify`, `GET/PUT /users/:userId/vehicle`, `PATCH /users/:userId/status` |
| Ponude | `POST /quotes` — fiksna cena i ETA za kategoriju i lokaciju |
| Zahtevi | `POST /requests`, `GET /requests/open/matching`, `GET /requests/:id`, `POST /requests/:id/accept` / `decline` / `en-route` / `on-site` / `complete` / `provider-complete` / `cancel`, `GET/POST /requests/:id/location` |
| Majstori | `POST /providers/register`, `POST/DELETE /providers/session`, `GET/PATCH /providers/me`, `GET /providers/catalog`, CRUD `/providers/me/services`, `GET /providers/me/offers`, `POST /providers/:id/status` / `verify` / `location`, `PUT /providers/:id/categories` |
| Plaćanja i novčanik | `POST /payments/reservations`, `GET /wallet/:providerId`, `GET /wallet/:providerId/ledger`, `POST /wallet/topup`, `POST /wallet/:providerId/welcome-bonus` |
| Praćenje uživo | Socket.IO: `tracking.subscribe` / `tracking.location` → `tracking.location` / `tracking.error` |

Tok zahteva: `CREATED` → `MATCHING` → `ASSIGNED` → `EN_ROUTE` → `ON_SITE` → `COMPLETED` (ili `CANCELLED`).

## Baza podataka

Prisma šema (`prisma/schema.prisma`) obuhvata: korisnike, profile vozila i OTP identitete; profile majstora (tip, veštine, radijus, verifikacija, radni status), sesije, usluge i dokumenta, novčanike, pretplate i knjigu; zahteve, ponude cena (quote), ponude majstora (offer), dodele i ažuriranja lokacije; rezervacije plaćanja i događaje; ocene i audit zapise.

Komande:

```bash
npm run db:generate        # generiše Prisma klijent u apps/api/src/generated/prisma
npm run db:validate        # proverava šemu
npm run db:migrate:dev     # razvojne migracije
npm run db:migrate:deploy  # produkcione migracije
npm run db:migrate:status
npm run db:seed            # demo podaci
```

## Testovi i CI

```bash
npm test                                  # svi workspace-i
npm test -w @krecem/api                   # API (node:test preko tsx)
npm test -w @krecem/web                   # web (Vitest)
npm test -w @krecem/mobile                # mobile (tsx)
```

GitHub Actions (`.github/workflows/ci.yml`) na svaki push/PR radi: `npm ci --legacy-peer-deps`, `db:generate`, `db:validate`, `npm test` i `npm run build`.

## Licenca

Privatni projekat (`"private": true` u `package.json`).
