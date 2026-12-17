export type SeedVertical = {
  code: string;
  label: string;
  hint?: string;
  sortOrder?: number;
  status?: "ACTIVE" | "INACTIVE" | "PENDING";
};

export type SeedJobType = {
  verticalCode: string;
  code: string;
  label: string;
  hint?: string;
  legacyValue?: string;
  sortOrder?: number;
  status?: "ACTIVE" | "INACTIVE" | "PENDING";
};

/** DEO I = hitne (24/7), DEO II = zakazane / polu-hitne */
export const SEED_VERTICALS: SeedVertical[] = [
  { code: "ROAD_BATTERY", label: "Pomoć na putu — akumulator i startovanje", hint: "Startovanje i akumulator 24/7", sortOrder: 10 },
  { code: "ROAD_TIRES", label: "Pomoć na putu — gume i mobilni vulkanizer", hint: "Vulkanizer i zamena točka 24/7", sortOrder: 20 },
  { code: "ROAD_FLUIDS", label: "Pomoć na putu — gorivo i tečnosti", hint: "Gorivo, ulje, antifriz, AdBlue", sortOrder: 30 },
  { code: "AUTO_LOCKSMITH", label: "Auto-bravar (otključavanje vozila)", hint: "Otključavanje vozila bez oštećenja", sortOrder: 40 },
  { code: "FIELD_AUTO_TECH", label: "Terenska auto-mehanika i auto-elektrika", hint: "OBD2, elektrika i hitne popravke", sortOrder: 50 },
  { code: "TOW_RECOVERY", label: "Šlep služba i izvlačenje vozila", hint: "Šlep služba i izvlačenje vozila", sortOrder: 60 },
  { code: "PLUMBING_EMERGENCY", label: "Vodoinstalater (hitne intervencije)", hint: "Curenje, odgušenje, bojler", sortOrder: 70 },
  { code: "ELECTRICAL_EMERGENCY", label: "Električar (hitne intervencije)", hint: "Nestanak struje i tabela", sortOrder: 80 },
  { code: "LOCKSMITH_HOME", label: "Bravar (stanovi, kuće i lokali)", hint: "Otključavanje i zamena brava", sortOrder: 90 },
  { code: "HEATING_GAS_EMERGENCY", label: "Grejanje, gas i kotlovi (hitne intervencije)", hint: "Kotlovi, radijatori, pumpe", sortOrder: 100 },
  { code: "AC_EMERGENCY", label: "Klima uređaji (hitne intervencije)", hint: "Hitne intervencije na klimi", sortOrder: 110 },
  { code: "AUTO_LOGISTICS", label: "Brza auto-logistika i kurirska mikro-pomoć", hint: "Safe driver i hitne dostave", sortOrder: 120 },
  { code: "B2B_EMERGENCY", label: "Hitno održavanje lokala i zgrada (B2B)", hint: "B2B intervencije 24/7", sortOrder: 130 },

  { code: "APPLIANCE_SERVICE", label: "Servis bele tehnike i kućnih aparata", hint: "Veš mašine, frižideri, šporeti", sortOrder: 210 },
  { code: "PLUMBING_SCHEDULED", label: "Redovni vodoinstalaterski i sanitarni radovi", hint: "Slavine, WC, bojler po dogovoru", sortOrder: 220 },
  { code: "ELECTRICAL_SCHEDULED", label: "Redovni električarski radovi", hint: "Rasveta, utičnice, priključci", sortOrder: 230 },
  { code: "AC_SERVICE_INSTALL", label: "Godišnji servis i montaža klima uređaja", hint: "Pranje, freon, montaža", sortOrder: 240 },
  { code: "HANDYMAN", label: "Kućni majstor (Handyman — sitne popravke)", hint: "Sitne popravke i montaže", sortOrder: 250 },
  { code: "WINDOWS_DOORS", label: "Stolarija, PVC i ALU prozori i vrata", hint: "Prozori, vrata, okovi", sortOrder: 260 },
  { code: "BLINDS_SCREENS", label: "Roletne, venecijaneri i komarnici", hint: "Roletne, venecijaneri, komarnici", sortOrder: 270 },
  { code: "PAINT_DRYWALL", label: "Moleraj, gips i sanacija zidova", hint: "Krečenje, gips, buđ", sortOrder: 280 },
  { code: "FLOORS_TILES", label: "Keramika, parket i podovi", hint: "Pločice, fuge, laminat", sortOrder: 290 },
  { code: "WELDING_FIELD", label: "Bravarsko-varilački radovi na terenu", hint: "Kapije, ograde, gelenderi", sortOrder: 300 },
  { code: "AUTO_CARE_FIELD", label: "Terenska auto-nega, stakla i pregledi", hint: "Pregled, klima, točkovi na adresi", sortOrder: 310 },
  { code: "IT_NETWORK", label: "IT podrška, računari i mreže na adresi", hint: "Wi-Fi, PC, štampači", sortOrder: 320 },
  { code: "SECURITY_SMART", label: "Video nadzor, interfoni i Smart Home", hint: "Kamere, interfon, pametni uređaji", sortOrder: 330 },
  { code: "MOVING_HELP", label: "Kombi prevoz, selidbe i fizička pomoć", hint: "Prevoz, selidbe, fizička pomoć", sortOrder: 340 },
  { code: "CLEANING_DEEP", label: "Čišćenje i dubinsko pranje", hint: "Nameštaj, stan, posle majstora", sortOrder: 350 },
  { code: "YARD_GARDEN", label: "Dvorište, košenje i baštovanstvo", hint: "Košenje, orezivanje, sneg", sortOrder: 360 },
  { code: "PEST_CONTROL", label: "Dezinsekcija i deratizacija (DDD)", hint: "Ose, bube, glodari", sortOrder: 370 },
  { code: "PET_SERVICES", label: "Usluge za kućne ljubimce", hint: "Prevoz, šetanje, obilazak", sortOrder: 380 },

  // Nišne delatnosti — hitno / terensko
  { code: "MOBILITY_BIKES_EV", label: "Bicikli, e-bicikli i e-trotineti", hint: "Gume, kočnice, baterije na adresi", sortOrder: 140 },
  { code: "HOME_GARAGE_GATES", label: "Garažna vrata, kapije i rampe", hint: "Motori, daljinci, opruge", sortOrder: 150 },
  { code: "HOME_SOLAR_BACKUP", label: "Agregati, solari i EV punjači", hint: "Wallbox, agregat, UPS, inverter", sortOrder: 160 },
  { code: "HOME_ROOF_GUTTERS", label: "Krovovi, oluci i dimnjaci", hint: "Prokišnjavanje, oluci, crep", sortOrder: 170 },

  // Nišne delatnosti — zakazano
  { code: "AUTO_TRAILER_BOAT", label: "Prikolice, kamp vozila i čamci", hint: "Kuka, gume, vanbrodski motori", sortOrder: 390 },
  { code: "AUTO_DETAILING_GLASS", label: "Auto-stakla, poliranje i oprema", hint: "Šoferke, farovi, parking senzori", sortOrder: 400 },
  { code: "HOME_UPHOLSTERY", label: "Tapetarija, koža i restauracija", hint: "Koža, federi, sundjer na licu mesta", sortOrder: 410 },
  { code: "HOME_SMALL_APPL", label: "Kafe aparati i mali kućni aparati", hint: "Espresso, usisivači, mikrotalasne", sortOrder: 420 },
  { code: "HOME_GYM_EQUIPMENT", label: "Servis kućnih sprava i traka", hint: "Trake, sobni bicikli, montaža", sortOrder: 430 },
  { code: "HOME_GLASS_MIRRORS", label: "Staklarija i ogledala na terenu", hint: "Staklo, ogledala, tuš kabine", sortOrder: 440 },
  { code: "GARDEN_IRRIGATION", label: "Navodnjavanje, pumpe i bazeni", hint: "Hidrofor, prskalice, filter bazena", sortOrder: 450 },
  { code: "TECH_ANTENNA_SAT", label: "Antene, sateliti i TV signal", hint: "Antene, DVB-T2, pojačivači", sortOrder: 460 },
  { code: "TECH_NETWORK_AUDIO", label: "Mreže, audio/video i pametni dom", hint: "Wi-Fi, soundbar, bekap podataka", sortOrder: 470 },
  { code: "EVENT_AV_STAGE", label: "Ozvučenje, rasveta i događaji", hint: "Ozvučenje, projektori, šatori", sortOrder: 480 },
  { code: "EVENT_FIELD_SUPPORT", label: "Terenska podrška i hitne nabavke", hint: "Dostava opreme, runner na terenu", sortOrder: 490 },
  { code: "TEXTILE_SHOE_REPAIR", label: "Brze popravke garderobe i obuće", hint: "Rajsferšlus, đon, skraćivanje", sortOrder: 500 },
];

export const URGENT_VERTICAL_CODES = SEED_VERTICALS
  .filter((item) => (item.sortOrder ?? 0) < 200)
  .map((item) => item.code);

export const SCHEDULED_VERTICAL_CODES = SEED_VERTICALS
  .filter((item) => (item.sortOrder ?? 0) >= 200)
  .map((item) => item.code);

export const SEED_JOB_TYPES: SeedJobType[] = [
  { verticalCode: "ROAD_BATTERY", code: "BATTERY_JUMP_CABLES", label: "Paljenje na kablove / buster", hint: "Putnička i kombi vozila", legacyValue: "battery", sortOrder: 10 },
  { verticalCode: "ROAD_BATTERY", code: "BATTERY_DELIVER_INSTALL", label: "Donošenje i ugradnja novog akumulatora", hint: "Novi akumulator na lokaciji", sortOrder: 20 },
  { verticalCode: "ROAD_BATTERY", code: "BATTERY_TERMINALS_ALT", label: "Čišćenje i pritezanje klema, provera punjenja alternatora", hint: "Kleme i punjenje", sortOrder: 30 },

  { verticalCode: "ROAD_TIRES", code: "TIRE_SPARE_SWAP", label: "Zamena probušenog točka rezervnim", hint: "Probušena guma", legacyValue: "flat tire", sortOrder: 10 },
  { verticalCode: "ROAD_TIRES", code: "TIRE_INFLATE_PLUG", label: "Dopumpavanje guma kompresorom i privremeno krpljenje čepom", hint: "Privremeno krpljenje", sortOrder: 20 },
  { verticalCode: "ROAD_TIRES", code: "TIRE_MOBILE_VULCANIZER", label: "Mobilni vulkanizer", hint: "Skidanje, krpljenje iznutra, balansiranje", sortOrder: 30 },
  { verticalCode: "ROAD_TIRES", code: "TIRE_SECURITY_BOLTS", label: "Odvrćanje zapeklih i oštećenih sigurnosnih šrafova", hint: "Oštećeni šrafovi", sortOrder: 40 },

  { verticalCode: "ROAD_FLUIDS", code: "FUEL_DELIVER_SITE", label: "Hitna dostava benzina i dizela na lokaciju", hint: "Hitna dostava na lokaciju", legacyValue: "fuel", sortOrder: 10 },
  { verticalCode: "ROAD_FLUIDS", code: "FUEL_WRONG_DRAIN", label: "Ispumpavanje pogrešno sipanog goriva", hint: "Pogrešno sipano gorivo", sortOrder: 20 },
  { verticalCode: "ROAD_FLUIDS", code: "FLUIDS_TOPUP", label: "Donošenje i dolivanje antifriza, destilovane vode, motornog ulja i AdBlue-a", hint: "Tečnosti na lokaciji", sortOrder: 30 },

  { verticalCode: "AUTO_LOCKSMITH", code: "CAR_UNLOCK_SAFE", label: "Otključavanje zaključanog automobila ili gepeka bez oštećenja", hint: "Bez oštećenja", legacyValue: "lockout", sortOrder: 10 },
  { verticalCode: "AUTO_LOCKSMITH", code: "CAR_KEY_BATTERY", label: "Zamena baterije u auto-ključu", hint: "Baterija u ključu", sortOrder: 20 },
  { verticalCode: "AUTO_LOCKSMITH", code: "CAR_LOCK_DEFROST", label: "Odmrzavanje zaleđenih vrata/brave i vađenje polomljenog ključa", hint: "Vrata, brava, ključ", sortOrder: 30 },

  { verticalCode: "FIELD_AUTO_TECH", code: "OBD2_DIAG_LIMP", label: "Terenska OBD2 dijagnostika i brisanje grešaka (Limp Mode)", hint: "Dijagnostika i brisanje grešaka", legacyValue: "electrical", sortOrder: 10 },
  { verticalCode: "FIELD_AUTO_TECH", code: "FIELD_BULBS_FUSES", label: "Hitna zamena sijalica, osigurača, releja i metlica brisača", hint: "Hitna zamena na terenu", sortOrder: 20 },
  { verticalCode: "FIELD_AUTO_TECH", code: "FIELD_BELT_HOSE", label: "Zamena PK kaiša, sanacija creva hladnjaka, vezivanje šuspleha ili auspuha", hint: "Sanacija na terenu", legacyValue: "mechanic", sortOrder: 30 },
  { verticalCode: "FIELD_AUTO_TECH", code: "FIELD_BRAKE_SHIFT", label: "Deblokada zaglavljene kočnice ili shift-lock mehanizma menjača", hint: "Kočnica ili menjač", sortOrder: 40 },

  { verticalCode: "TOW_RECOVERY", code: "TOW_CITY_INTERCITY", label: "Gradski i međugradski šlep", hint: "Putnička vozila, kombi, motocikli", legacyValue: "towing", sortOrder: 10 },
  { verticalCode: "TOW_RECOVERY", code: "TOW_WRECK_WINCH", label: "Šlep havarisanih vozila", hint: "Sa rolerima/vitlom", sortOrder: 20 },
  { verticalCode: "TOW_RECOVERY", code: "TOW_SNOW_MUD", label: "Izvlačenje iz snega, leda, blata ili niskih podzemnih garaža", hint: "Sneg, led, blato, garaže", sortOrder: 30 },

  { verticalCode: "PLUMBING_EMERGENCY", code: "PLUMB_LEAK_VALVE", label: "Sanacija puklih cevi, curenja vode i zamena neispravnih ventila", hint: "Sanacija curenja", sortOrder: 10 },
  { verticalCode: "PLUMBING_EMERGENCY", code: "PLUMB_DRAIN_UNCLOG", label: "Mašinsko i sajla odgušenje sudopere, lavaboa, kade, WC šolje i vertikale", hint: "Odgušenje odvoda", sortOrder: 20 },
  { verticalCode: "PLUMBING_EMERGENCY", code: "PLUMB_BOILER_FIX", label: "Hitna popravka bojlera", hint: "Grejač, termostat, sigurnosni ventil", sortOrder: 30 },

  { verticalCode: "ELECTRICAL_EMERGENCY", code: "ELEC_OUTAGE_SHORT", label: "Dijagnostika nestanka struje u stanu/lokalu i pronalaženje kratkog spoja", hint: "Dijagnostika u stanu ili lokalu", sortOrder: 10 },
  { verticalCode: "ELECTRICAL_EMERGENCY", code: "ELEC_PANEL_RCD", label: "Zamena osigurača, FID sklopke i popravka razvodne table", hint: "Razvodna tabla", sortOrder: 20 },
  { verticalCode: "ELECTRICAL_EMERGENCY", code: "ELEC_BURNT_OUTLET", label: "Sanacija nagorelih utičnica, prekidača i priključaka", hint: "Sanacija priključaka", sortOrder: 30 },

  { verticalCode: "LOCKSMITH_HOME", code: "DOOR_UNLOCK_HOME", label: "Hitno otključavanje običnih i sigurnosnih (blindiranih) vrata", hint: "Obična i blindirana vrata", sortOrder: 10 },
  { verticalCode: "LOCKSMITH_HOME", code: "LOCK_CYLINDER_KEY", label: "Zamena cilindra, brave ili vađenje polomljenog ključa", hint: "Zamena i vađenje ključa", sortOrder: 20 },

  { verticalCode: "HEATING_GAS_EMERGENCY", code: "HEAT_RADIATOR_AIR", label: "Odzračivanje radijatora i sanacija curenja na ventilima grejanja", hint: "Radijatori i ventili", sortOrder: 10 },
  { verticalCode: "HEATING_GAS_EMERGENCY", code: "HEAT_BOILER_PUMP", label: "Hitna dijagnostika elektro i gasnih kotlova i cirkulacionih pumpi", hint: "Elektro i gasni kotlovi", sortOrder: 20 },

  { verticalCode: "AC_EMERGENCY", code: "AC_INDOOR_LEAK", label: "Hitno rešavanje curenja vode iz unutrašnje jedinice klime", hint: "Unutrašnja jedinica", sortOrder: 10 },

  { verticalCode: "AUTO_LOGISTICS", code: "SAFE_DRIVER", label: "Safe Driver", hint: "Vozač odveze korisnika i auto", sortOrder: 10 },
  { verticalCode: "AUTO_LOGISTICS", code: "PARTS_KEYS_DOCS", label: "Hitna dostava auto-delova, alata, zaboravljenih ključeva ili dokumenata", hint: "Delovi, alat, dokumenta", sortOrder: 20 },
  { verticalCode: "AUTO_LOGISTICS", code: "PHARMACY_STORE_RUN", label: "Hitna kupovina i dostava iz apoteke ili prodavnice", hint: "Apoteka / prodavnica", sortOrder: 30 },

  { verticalCode: "B2B_EMERGENCY", code: "B2B_SITE_EMERGENCY", label: "Hitne intervencije u lokalima, kancelarijama i ulazima stambenih zgrada", hint: "Brava, rasveta, voda, odgušenje", sortOrder: 10 },

  { verticalCode: "APPLIANCE_SERVICE", code: "APPL_WASHER_DRYER", label: "Popravka veš mašina i mašina za sušenje veša", hint: "Popravka na adresi", sortOrder: 10 },
  { verticalCode: "APPLIANCE_SERVICE", code: "APPL_DISHWASHER_FRIDGE", label: "Popravka sudomašina, frižidera i zamrzivača", hint: "Sudomašina, frižider, zamrzivač", sortOrder: 20 },
  { verticalCode: "APPLIANCE_SERVICE", code: "APPL_STOVE_OVEN", label: "Popravka šporeta, rerni, ugradnih ploča i aspiratora", hint: "Šporet, rerna, aspirator", sortOrder: 30 },

  { verticalCode: "PLUMBING_SCHEDULED", code: "PLUMB_FAUCET_SINK", label: "Zamena slavina, baterija, sifona, tuš ručica i creva", hint: "Zamena armature", sortOrder: 10 },
  { verticalCode: "PLUMBING_SCHEDULED", code: "PLUMB_TOILET_TANK", label: "Popravka nadzidnih i ugradnih vodokotlića, montaža WC šolje", hint: "Vodokotlić i WC", sortOrder: 20 },
  { verticalCode: "PLUMBING_SCHEDULED", code: "PLUMB_BOILER_INSTALL", label: "Montaža novog bojlera i čišćenje kamenca", hint: "Novi bojler i kamenac", sortOrder: 30 },

  { verticalCode: "ELECTRICAL_SCHEDULED", code: "ELEC_LIGHTING_INSTALL", label: "Montaža lustera, plafonjera i LED rasvete", hint: "Montaža rasvete", sortOrder: 10 },
  { verticalCode: "ELECTRICAL_SCHEDULED", code: "ELEC_APPLIANCE_HOOKUP", label: "Povezivanje šporeta, indukcionih ploča i bojlera", hint: "Priključak aparata", sortOrder: 20 },
  { verticalCode: "ELECTRICAL_SCHEDULED", code: "ELEC_NEW_OUTLETS", label: "Izvlačenje novih utičnica i kablova", hint: "Nove utičnice", sortOrder: 30 },

  { verticalCode: "AC_SERVICE_INSTALL", code: "AC_DEEP_CLEAN_FREON", label: "Dubinsko pranje, dezinfekcija i dopuna freona", hint: "Servis klime", sortOrder: 10 },
  { verticalCode: "AC_SERVICE_INSTALL", code: "AC_INSTALL_FLOOR_HEAT", label: "Montaža novih klima uređaja i podešavanje podnog grejanja", hint: "Montaža i podno grejanje", sortOrder: 20 },

  { verticalCode: "HANDYMAN", code: "HANDY_FURNITURE", label: "Montaža nameštaja", hint: "IKEA, JYSK, Forma Ideale…", sortOrder: 10 },
  { verticalCode: "HANDYMAN", code: "HANDY_TV_SHELVES", label: "Bušenje i kačenje TV nosača, polica, slika, ogledala i garnišni", hint: "Bušenje i kačenje", sortOrder: 20 },
  { verticalCode: "HANDYMAN", code: "HANDY_SILICONE", label: "Skidanje starog i nanošenje novog silikona oko kade/tuš kabine/sudopere", hint: "Silikon", sortOrder: 30 },

  { verticalCode: "WINDOWS_DOORS", code: "WIN_PVC_ADJUST", label: "Štelovanje PVC/ALU prozora i balkonskih vrata", hint: "Prozori i balkonska vrata", sortOrder: 10 },
  { verticalCode: "WINDOWS_DOORS", code: "WIN_HARDWARE_SEALS", label: "Zamena okova, kvaka i dotrajalih dihtung guma", hint: "Okovi i dihtung", sortOrder: 20 },
  { verticalCode: "WINDOWS_DOORS", code: "WIN_DOOR_HINGES", label: "Štelovanje sobnih vrata i popravka kuhinjskih šarki i klizača", hint: "Sobna vrata i šarke", sortOrder: 30 },

  { verticalCode: "BLINDS_SCREENS", code: "BLIND_TAPE_MOTOR", label: "Zamena pokidane gurtne (trake), automata, lamela ili motora roletni", hint: "Gurtna, automat, motor", sortOrder: 10 },
  { verticalCode: "BLINDS_SCREENS", code: "SCREEN_INSTALL_FIX", label: "Popravka i ugradnja rolo i plise komarnika", hint: "Komarnici", sortOrder: 20 },

  { verticalCode: "PAINT_DRYWALL", code: "PAINT_PATCH_DRYWALL", label: "Krpljenje rupa u zidu i spuštenom plafonu (gips)", hint: "Gips i rupe", sortOrder: 10 },
  { verticalCode: "PAINT_DRYWALL", code: "PAINT_ROOM_CEILING", label: "Brzo krečenje jedne sobe/plafona i lokalno gletovanje", hint: "Krečenje i glet", sortOrder: 20 },
  { verticalCode: "PAINT_DRYWALL", code: "PAINT_MOLD_TREAT", label: "Uklanjanje buđi i tretman vlažnih uglova", hint: "Buđ i vlaga", sortOrder: 30 },

  { verticalCode: "FLOORS_TILES", code: "TILE_REPLACE_SINGLE", label: "Zamena pojedinačnih polomljenih keramičkih pločica", hint: "Pojedinačne pločice", sortOrder: 10 },
  { verticalCode: "FLOORS_TILES", code: "TILE_GROUT_REFRESH", label: "Čišćenje i zamena fuga u kupatilu i kuhinji", hint: "Fuge", sortOrder: 20 },
  { verticalCode: "FLOORS_TILES", code: "FLOOR_TRIM_LAMINATE", label: "Postavljanje podnih lajsni, prelaznih profila i popravka laminata", hint: "Lajsne i laminat", sortOrder: 30 },

  { verticalCode: "WELDING_FIELD", code: "WELD_GATE_HINGE", label: "Zavarivanje puknutih šarki na kapijama, ogradama i metalnim vratima", hint: "Kapije, ograde, vrata", sortOrder: 10 },
  { verticalCode: "WELDING_FIELD", code: "WELD_RAILING_GRID", label: "Popravka gelendera, rešetki i nadstrešnica", hint: "Gelenderi i rešetke", sortOrder: 20 },

  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_PREBUY_CHECK", label: "Terenska provera polovnog automobila pre kupovine", hint: "OBD2 + vizuelni pregled", sortOrder: 10 },
  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_TAKE_TO_SERVICE", label: "Odvoz automobila na tehnički pregled ili u servis i vraćanje", hint: "Odvoz i vraćanje", sortOrder: 20 },
  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_DETAIL_AC_GLASS", label: "Mobilno punjenje auto-klime, poliranje farova, reparacija tačkice na šoferšajbni i dubinsko pranje vozila na adresi", hint: "Mobilna nega na adresi", sortOrder: 30 },
  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_SEASONAL_WHEELS", label: "Sezonska zamena kompletnih točkova ispred kuće/zgrade", hint: "Ispred kuće ili zgrade", sortOrder: 40 },

  { verticalCode: "IT_NETWORK", code: "IT_WIFI_MESH", label: "Podešavanje Wi-Fi rutera, mesh sistema i kućnog interneta", hint: "Wi-Fi i mesh", sortOrder: 10 },
  { verticalCode: "IT_NETWORK", code: "IT_LAN_CRIMP", label: "Provlačenje i krimpovanje LAN (UTP) kablova", hint: "LAN kablovi", sortOrder: 20 },
  { verticalCode: "IT_NETWORK", code: "IT_PC_PRINTER_TV", label: "Servis računara/laptopa na adresi i povezivanje štampača / Smart TV-a", hint: "Windows, drajveri, virusi", sortOrder: 30 },

  { verticalCode: "SECURITY_SMART", code: "SEC_CCTV_PHONE", label: "Montaža i podešavanje kamera i video nadzora na telefonu", hint: "Kamere i app", sortOrder: 10 },
  { verticalCode: "SECURITY_SMART", code: "SEC_INTERCOM_LOCK", label: "Popravka interfona i elektronskih brava ulaza", hint: "Interfon i brave", sortOrder: 20 },
  { verticalCode: "SECURITY_SMART", code: "SEC_SMART_SWITCH", label: "Ugradnja pametnih prekidača, brava i termostata", hint: "Smart home", sortOrder: 30 },

  { verticalCode: "MOVING_HELP", code: "MOVE_BULKY_VAN", label: "Kombi prevoz pojedinačnih kabastih stvari", hint: "Bela tehnika, nameštaj", sortOrder: 10 },
  { verticalCode: "MOVING_HELP", code: "MOVE_SMALL_CITY", label: "Manje gradske selidbe", hint: "Kombi + radnici", sortOrder: 20 },
  { verticalCode: "MOVING_HELP", code: "MOVE_CARRY_HELP", label: "Fizička pomoć za nošenje bez vozila", hint: "Unošenje / iznošenje na sprat", sortOrder: 30 },
  { verticalCode: "MOVING_HELP", code: "MOVE_JUNK_HAUL", label: "Odvoz starog nameštaja, bele tehnike ili džakova šuta", hint: "Nameštaj i šut", sortOrder: 40 },

  { verticalCode: "CLEANING_DEEP", code: "CLEAN_SOFA_MATTRESS", label: "Dubinsko pranje ugaonih garnitura, fotelja i dušeka na adresi", hint: "Garniture, fotelje, dušeci", sortOrder: 10 },
  { verticalCode: "CLEANING_DEEP", code: "CLEAN_HOME_POST_WORK", label: "Hitno čišćenje stana/apartmana i čišćenje posle majstora i krečenja", hint: "Hitno i posle radova", sortOrder: 20 },

  { verticalCode: "YARD_GARDEN", code: "YARD_MOW_TRIM", label: "Košenje trave i trimerisanje dvorišta", hint: "Trava i ivice", sortOrder: 10 },
  { verticalCode: "YARD_GARDEN", code: "YARD_HEDGE_BRANCH", label: "Orezivanje žive ograde i seča polomljenih grana", hint: "Orezivanje i seča", sortOrder: 20 },
  { verticalCode: "YARD_GARDEN", code: "YARD_SNOW_ICE", label: "Hitno čišćenje snega i leda ispred kuće, prilaza ili lokala", hint: "Sneg i led", sortOrder: 30 },

  { verticalCode: "PEST_CONTROL", code: "PEST_WASP_NEST", label: "Hitno uklanjanje gnezda osa i stršljena", hint: "Ose i stršljeni", sortOrder: 10 },
  { verticalCode: "PEST_CONTROL", code: "PEST_INSECT_RODENT", label: "Dezinsekcija stanova i deratizacija podruma/lokala", hint: "Bube, mravi, stenice, glodari", sortOrder: 20 },

  { verticalCode: "PET_SERVICES", code: "PET_VET_TRANSPORT", label: "Hitni prevoz ljubimca kod veterinara", hint: "Prevoz do veterinara", sortOrder: 10 },
  { verticalCode: "PET_SERVICES", code: "PET_WALK_CHECKIN", label: "Hitno šetanje ili obilazak ljubimca", hint: "Šetanje / obilazak", sortOrder: 20 },

  { verticalCode: "MOBILITY_BIKES_EV", code: "BIKE_TIRE_PATCH", label: "Zamena/krpljenje gume na biciklu ili e-trotinetu", hint: "Terenska zamena gume", sortOrder: 10 },
  { verticalCode: "MOBILITY_BIKES_EV", code: "BIKE_BRAKE_GEAR", label: "Podešavanje kočnica, lanca i menjača na adresi", hint: "Štelovanje i podmazivanje", sortOrder: 20 },
  { verticalCode: "MOBILITY_BIKES_EV", code: "BIKE_ESCOOTER_DIAG", label: "Dijagnostika baterije ili kontrolera e-trotineta", hint: "Baterija / kontroler", sortOrder: 30 },

  { verticalCode: "HOME_GARAGE_GATES", code: "GATE_MOTOR_STUCK", label: "Hitna deblokada i popravka motora kapije", hint: "Klizna / krilna kapija", sortOrder: 10 },
  { verticalCode: "HOME_GARAGE_GATES", code: "GATE_GARAGE_SPRING", label: "Zamena puknute opruge ili sajle garažnih vrata", hint: "Rolo / segmentna vrata", sortOrder: 20 },
  { verticalCode: "HOME_GARAGE_GATES", code: "GATE_REMOTE_CODE", label: "Kodiranje novog daljinskog upravljača ili fotoćelija", hint: "Daljinac i senzori", sortOrder: 30 },

  { verticalCode: "HOME_SOLAR_BACKUP", code: "SOLAR_EV_CHARGER", label: "Montaža ili provera kućnog EV punjača (wallbox)", hint: "Wallbox i zaštite", sortOrder: 10 },
  { verticalCode: "HOME_SOLAR_BACKUP", code: "SOLAR_GENERATOR_FIX", label: "Hitni servis agregata za struju na adresi", hint: "Paljenje / napon", sortOrder: 20 },
  { verticalCode: "HOME_SOLAR_BACKUP", code: "SOLAR_INVERTER_CHECK", label: "Dijagnostika solarnog invertera ili UPS sistema", hint: "Inverter / UPS / baterije", sortOrder: 30 },

  { verticalCode: "HOME_ROOF_GUTTERS", code: "ROOF_LEAK_PATCH", label: "Hitno zaustavljanje prokišnjavanja krova/terase", hint: "Privremena ili trajna sanacija", sortOrder: 10 },
  { verticalCode: "HOME_ROOF_GUTTERS", code: "ROOF_TILE_SWAP", label: "Zamena polomljenog crepa ili limarije", hint: "Crep / opšivka", sortOrder: 20 },
  { verticalCode: "HOME_ROOF_GUTTERS", code: "ROOF_GUTTER_CLEAN", label: "Čišćenje zapušenih oluka i spuštanja", hint: "Lišće i prljavština", sortOrder: 30 },
  { verticalCode: "HOME_ROOF_GUTTERS", code: "ROOF_CHIMNEY_CHECK", label: "Provera i čišćenje dimnjaka / ventilacije", hint: "Dimovodni kanal", sortOrder: 40 },

  { verticalCode: "AUTO_TRAILER_BOAT", code: "TRL_LIGHT_WIRING", label: "Popravka struje i utičnice na auto-prikolici", hint: "7/13-pinski konektor", sortOrder: 10 },
  { verticalCode: "AUTO_TRAILER_BOAT", code: "TRL_CAMPER_FIX", label: "Hitna popravka kamp-prikolice (voda/struja/tenda)", hint: "Curenje, pumpa, brava", sortOrder: 20 },
  { verticalCode: "AUTO_TRAILER_BOAT", code: "BOAT_OUTBOARD_START", label: "Terenska provera i paljenje vanbrodskog motora", hint: "Svećice, gorivo, akumulator", sortOrder: 30 },

  { verticalCode: "AUTO_DETAILING_GLASS", code: "AUTO_GLASS_TAPE_SEAL", label: "Hitno zaštitno lepljenje razbijenog bočnog/zadnjeg stakla", hint: "Zaštita do servisa", sortOrder: 10 },
  { verticalCode: "AUTO_DETAILING_GLASS", code: "AUTO_PARK_SENSORS", label: "Dijagnostika ili zamena parking senzora / kamere", hint: "Senzor / rikverc kamera", sortOrder: 20 },
  { verticalCode: "AUTO_DETAILING_GLASS", code: "AUTO_HEADLIGHT_CERAMIC", label: "Poliranje i UV/keramička zaštita farova", hint: "Oba fara na adresi", sortOrder: 30 },

  { verticalCode: "HOME_UPHOLSTERY", code: "UPH_LEATHER_PATCH", label: "Popravka pocepane kože ili eko-kože na nameštaju", hint: "Garniture i auto-sedišta", sortOrder: 10 },
  { verticalCode: "HOME_UPHOLSTERY", code: "UPH_SPRING_FRAME", label: "Popravka puknutog rama ili federa na kauču", hint: "Bez odnošenja iz stana", sortOrder: 20 },
  { verticalCode: "HOME_UPHOLSTERY", code: "UPH_CHAIR_RECOVER", label: "Presvlačenje trpezarijskih ili kancelarijskih stolica", hint: "Mebl / sundjer", sortOrder: 30 },

  { verticalCode: "HOME_SMALL_APPL", code: "SMALL_COFFEE_DESCALE", label: "Servis i dekalcifikacija espresso aparata", hint: "Kamenac, pumpe, gumice", sortOrder: 10 },
  { verticalCode: "HOME_SMALL_APPL", code: "SMALL_VACUUM_FIX", label: "Popravka usisivača ili robot-usisivača", hint: "Motor, kabl, senzor", sortOrder: 20 },
  { verticalCode: "HOME_SMALL_APPL", code: "SMALL_MICROWAVE_FIX", label: "Popravka mikrotalasne rerne", hint: "Osigurač, tanjir, prekidač", sortOrder: 30 },

  { verticalCode: "HOME_GYM_EQUIPMENT", code: "GYM_TREADMILL_FIX", label: "Servis i centriranje trake za trčanje", hint: "Pojas, motor, elektronika", sortOrder: 10 },
  { verticalCode: "HOME_GYM_EQUIPMENT", code: "GYM_ASSEMBLE", label: "Montaža kućne teretane, benč klupe ili sobnog bicikla", hint: "Sklapanje i nivelisanje", sortOrder: 20 },

  { verticalCode: "HOME_GLASS_MIRRORS", code: "GLASS_BROKEN_WINDOW", label: "Hitno zatvaranje ili zamena polomljenog stakla", hint: "Prozor / vrata", sortOrder: 10 },
  { verticalCode: "HOME_GLASS_MIRRORS", code: "GLASS_MIRROR_MOUNT", label: "Izrada i lepljenje ogledala po meri", hint: "Kupatilo / zid", sortOrder: 20 },
  { verticalCode: "HOME_GLASS_MIRRORS", code: "GLASS_SHOWER_SEAL", label: "Zamena dihtunga i štelovanje staklene tuš kabine", hint: "Curenje oko vrata", sortOrder: 30 },

  { verticalCode: "GARDEN_IRRIGATION", code: "IRRIG_PUMP_HYDROPHORE", label: "Popravka hidrofora, pumpe za vodu ili pritiska", hint: "Tlačni prekidač / membrana", sortOrder: 10 },
  { verticalCode: "GARDEN_IRRIGATION", code: "IRRIG_SPRINKLER_FIX", label: "Popravka sistema kap po kap i prskalica", hint: "Spojnice i creva", sortOrder: 20 },
  { verticalCode: "GARDEN_IRRIGATION", code: "POOL_FILTER_CLEAN", label: "Čišćenje i puštanje u rad bazenske pumpe/filtera", hint: "Kućni bazen", sortOrder: 30 },

  { verticalCode: "TECH_ANTENNA_SAT", code: "ANT_DISH_ALIGN", label: "Štelovanje satelitske ili zemaljske antene", hint: "Posle vetra / signal", sortOrder: 10 },
  { verticalCode: "TECH_ANTENNA_SAT", code: "ANT_COAX_FIX", label: "Zamena koaksijalnog kabla ili konektora", hint: "Spoj i pojačivač", sortOrder: 20 },

  { verticalCode: "TECH_NETWORK_AUDIO", code: "TECH_AUDIO_TV_SETUP", label: "Povezivanje soundbara, AV risivera i kućnog bioskopa", hint: "Kabliranje i sinhronizacija", sortOrder: 10 },
  { verticalCode: "TECH_NETWORK_AUDIO", code: "TECH_ROUTER_EXTENDER", label: "Postavljanje Wi-Fi repeater-a / access point-a", hint: "Mrtve zone interneta", sortOrder: 20 },
  { verticalCode: "TECH_NETWORK_AUDIO", code: "TECH_DATA_BACKUP", label: "Hitno prebacivanje i bekap važnih podataka", hint: "Disk / laptop", sortOrder: 30 },

  { verticalCode: "EVENT_AV_STAGE", code: "EVT_AUDIO_SETUP", label: "Hitna postavka ozvučenja, miksete i mikrofona", hint: "Proslava / prezentacija", sortOrder: 10 },
  { verticalCode: "EVENT_AV_STAGE", code: "EVT_TENT_TABLES", label: "Brza montaža pagode, šatora, stolova i rasvete", hint: "Dvorišni događaji", sortOrder: 20 },

  { verticalCode: "EVENT_FIELD_SUPPORT", code: "FIELD_URGENT_PICKUP", label: "Hitno preuzimanje i dostava pošiljke na lokaciji", hint: "Oprema / paket na ruke", sortOrder: 10 },
  { verticalCode: "EVENT_FIELD_SUPPORT", code: "FIELD_EVENT_RUNNER", label: "Terenski pomagač za nabavku i sitne poslove (po satu)", hint: "Nabavka tokom rada", sortOrder: 20 },

  { verticalCode: "TEXTILE_SHOE_REPAIR", code: "TEX_PICKUP_TAILOR", label: "Preuzimanje i hitno skraćivanje / zamena rajsferšlusa", hint: "Krojačka popravka + dostava", sortOrder: 10 },
  { verticalCode: "TEXTILE_SHOE_REPAIR", code: "TEX_SHOE_EXPRESS", label: "Preuzimanje i popravka obuće / torbe", hint: "Đon, flekice, kopče", sortOrder: 20 },
];
