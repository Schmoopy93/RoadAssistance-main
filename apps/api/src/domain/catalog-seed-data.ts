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
  { code: "ROAD_BATTERY", label: "Pomoć na putu — akumulator", hint: "Startovanje i akumulator 24/7", sortOrder: 10 },
  { code: "ROAD_TIRES", label: "Pomoć na putu — gume", hint: "Vulkanizer i zamena točka 24/7", sortOrder: 20 },
  { code: "ROAD_FLUIDS", label: "Pomoć na putu — gorivo i tečnosti", hint: "Gorivo, ulje, antifriz, AdBlue", sortOrder: 30 },
  { code: "AUTO_LOCKSMITH", label: "Auto-bravar", hint: "Otključavanje vozila bez oštećenja", sortOrder: 40 },
  { code: "FIELD_AUTO_TECH", label: "Terenska auto-mehanika", hint: "OBD2, elektrika i hitne popravke", sortOrder: 50 },
  { code: "TOW_RECOVERY", label: "Šlep i izvlačenje", hint: "Šlep služba i izvlačenje vozila", sortOrder: 60 },
  { code: "PLUMBING_EMERGENCY", label: "Vodoinstalater — hitno", hint: "Curenje, odgušenje, bojler", sortOrder: 70 },
  { code: "ELECTRICAL_EMERGENCY", label: "Električar — hitno", hint: "Nestanak struje i tabela", sortOrder: 80 },
  { code: "LOCKSMITH_HOME", label: "Bravar — stanovi i lokali", hint: "Otključavanje i zamena brava", sortOrder: 90 },
  { code: "HEATING_GAS_EMERGENCY", label: "Grejanje i gas — hitno", hint: "Kotlovi, radijatori, pumpe", sortOrder: 100 },
  { code: "AC_EMERGENCY", label: "Klima — hitno", hint: "Hitne intervencije na klimi", sortOrder: 110 },
  { code: "AUTO_LOGISTICS", label: "Auto-logistika i kurir", hint: "Safe driver i hitne dostave", sortOrder: 120 },
  { code: "B2B_EMERGENCY", label: "Hitno održavanje lokala", hint: "B2B intervencije 24/7", sortOrder: 130 },

  { code: "APPLIANCE_SERVICE", label: "Servis bele tehnike", hint: "Veš mašine, frižideri, šporeti", sortOrder: 210 },
  { code: "PLUMBING_SCHEDULED", label: "Vodoinstalater — redovno", hint: "Slavine, WC, bojler po dogovoru", sortOrder: 220 },
  { code: "ELECTRICAL_SCHEDULED", label: "Električar — redovno", hint: "Rasveta, utičnice, priključci", sortOrder: 230 },
  { code: "AC_SERVICE_INSTALL", label: "Servis i montaža klime", hint: "Pranje, freon, montaža", sortOrder: 240 },
  { code: "HANDYMAN", label: "Kućni majstor", hint: "Sitne popravke i montaže", sortOrder: 250 },
  { code: "WINDOWS_DOORS", label: "Stolarija, PVC i ALU", hint: "Prozori, vrata, okovi", sortOrder: 260 },
  { code: "BLINDS_SCREENS", label: "Roletne i komarnici", hint: "Roletne, venecijaneri, komarnici", sortOrder: 270 },
  { code: "PAINT_DRYWALL", label: "Moleraj i gips", hint: "Krečenje, gips, buđ", sortOrder: 280 },
  { code: "FLOORS_TILES", label: "Keramika i podovi", hint: "Pločice, fuge, laminat", sortOrder: 290 },
  { code: "WELDING_FIELD", label: "Bravarsko-varilački radovi", hint: "Kapije, ograde, gelenderi", sortOrder: 300 },
  { code: "AUTO_CARE_FIELD", label: "Auto-nega i pregledi", hint: "Pregled, klima, točkovi na adresi", sortOrder: 310 },
  { code: "IT_NETWORK", label: "IT podrška na adresi", hint: "Wi-Fi, PC, štampači", sortOrder: 320 },
  { code: "SECURITY_SMART", label: "Video nadzor i smart home", hint: "Kamere, interfon, pametni uređaji", sortOrder: 330 },
  { code: "MOVING_HELP", label: "Kombi, selidbe i nošenje", hint: "Prevoz, selidbe, fizička pomoć", sortOrder: 340 },
  { code: "CLEANING_DEEP", label: "Čišćenje i dubinsko pranje", hint: "Nameštaj, stan, posle majstora", sortOrder: 350 },
  { code: "YARD_GARDEN", label: "Dvorište i bašta", hint: "Košenje, orezivanje, sneg", sortOrder: 360 },
  { code: "PEST_CONTROL", label: "Dezinsekcija i deratizacija", hint: "Ose, bube, glodari", sortOrder: 370 },
  { code: "PET_SERVICES", label: "Usluge za ljubimce", hint: "Prevoz, šetanje, obilazak", sortOrder: 380 },
];

export const URGENT_VERTICAL_CODES = SEED_VERTICALS
  .filter((item) => (item.sortOrder ?? 0) < 200)
  .map((item) => item.code);

export const SCHEDULED_VERTICAL_CODES = SEED_VERTICALS
  .filter((item) => (item.sortOrder ?? 0) >= 200)
  .map((item) => item.code);

export const SEED_JOB_TYPES: SeedJobType[] = [
  // 1. ROAD_BATTERY
  { verticalCode: "ROAD_BATTERY", code: "BATTERY_JUMP_CABLES", label: "Paljenje na kablove / buster", hint: "Putnička i kombi vozila", legacyValue: "battery", sortOrder: 10 },
  { verticalCode: "ROAD_BATTERY", code: "BATTERY_DELIVER_INSTALL", label: "Donošenje i ugradnja akumulatora", hint: "Novi akumulator na lokaciji", sortOrder: 20 },
  { verticalCode: "ROAD_BATTERY", code: "BATTERY_TERMINALS_ALT", label: "Kleme i provera alternatora", hint: "Čišćenje klema i punjenje", sortOrder: 30 },

  // 2. ROAD_TIRES
  { verticalCode: "ROAD_TIRES", code: "TIRE_SPARE_SWAP", label: "Zamena rezervnim točkom", hint: "Probušena guma", legacyValue: "flat tire", sortOrder: 10 },
  { verticalCode: "ROAD_TIRES", code: "TIRE_INFLATE_PLUG", label: "Dopumpavanje i krpljenje čepom", hint: "Privremeno krpljenje", sortOrder: 20 },
  { verticalCode: "ROAD_TIRES", code: "TIRE_MOBILE_VULCANIZER", label: "Mobilni vulkanizer", hint: "Skidanje, krpljenje, balansiranje", sortOrder: 30 },
  { verticalCode: "ROAD_TIRES", code: "TIRE_SECURITY_BOLTS", label: "Zapekli / sigurnosni šrafovi", hint: "Odvrćanje oštećenih šrafova", sortOrder: 40 },

  // 3. ROAD_FLUIDS
  { verticalCode: "ROAD_FLUIDS", code: "FUEL_DELIVER_SITE", label: "Dostava benzina / dizela", hint: "Hitna dostava na lokaciju", legacyValue: "fuel", sortOrder: 10 },
  { verticalCode: "ROAD_FLUIDS", code: "FUEL_WRONG_DRAIN", label: "Ispumpavanje pogrešnog goriva", hint: "Pogrešno sipano gorivo", sortOrder: 20 },
  { verticalCode: "ROAD_FLUIDS", code: "FLUIDS_TOPUP", label: "Antifriz, voda, ulje, AdBlue", hint: "Donošenje i dolivanje tečnosti", sortOrder: 30 },

  // 4. AUTO_LOCKSMITH
  { verticalCode: "AUTO_LOCKSMITH", code: "CAR_UNLOCK_SAFE", label: "Otključavanje vozila / gepeka", hint: "Bez oštećenja", legacyValue: "lockout", sortOrder: 10 },
  { verticalCode: "AUTO_LOCKSMITH", code: "CAR_KEY_BATTERY", label: "Baterija u auto-ključu", hint: "Zamena baterije", sortOrder: 20 },
  { verticalCode: "AUTO_LOCKSMITH", code: "CAR_LOCK_DEFROST", label: "Odmrzavanje / polomljen ključ", hint: "Vrata, brava, vađenje ključa", sortOrder: 30 },

  // 5. FIELD_AUTO_TECH
  { verticalCode: "FIELD_AUTO_TECH", code: "OBD2_DIAG_LIMP", label: "OBD2 dijagnostika / Limp Mode", hint: "Dijagnostika i brisanje grešaka", legacyValue: "electrical", sortOrder: 10 },
  { verticalCode: "FIELD_AUTO_TECH", code: "FIELD_BULBS_FUSES", label: "Sijalice, osigurači, metlice", hint: "Hitna zamena na terenu", sortOrder: 20 },
  { verticalCode: "FIELD_AUTO_TECH", code: "FIELD_BELT_HOSE", label: "PK kaiš, creva, auspuh", hint: "Sanacija na terenu", legacyValue: "mechanic", sortOrder: 30 },
  { verticalCode: "FIELD_AUTO_TECH", code: "FIELD_BRAKE_SHIFT", label: "Deblokada kočnice / shift-lock", hint: "Zaglavljena kočnica ili menjač", sortOrder: 40 },

  // 6. TOW_RECOVERY
  { verticalCode: "TOW_RECOVERY", code: "TOW_CITY_INTERCITY", label: "Gradski i međugradski šlep", hint: "Putnička, kombi, motocikli", legacyValue: "towing", sortOrder: 10 },
  { verticalCode: "TOW_RECOVERY", code: "TOW_WRECK_WINCH", label: "Šlep havarisanih vozila", hint: "Roleri / vitlo", sortOrder: 20 },
  { verticalCode: "TOW_RECOVERY", code: "TOW_SNOW_MUD", label: "Izvlačenje iz snega / blata", hint: "Sneg, led, blato, garaže", sortOrder: 30 },

  // 7. PLUMBING_EMERGENCY
  { verticalCode: "PLUMBING_EMERGENCY", code: "PLUMB_LEAK_VALVE", label: "Pukle cevi i ventili", hint: "Sanacija curenja", sortOrder: 10 },
  { verticalCode: "PLUMBING_EMERGENCY", code: "PLUMB_DRAIN_UNCLOG", label: "Odgušenje odvoda", hint: "Sudopera, WC, vertikala", sortOrder: 20 },
  { verticalCode: "PLUMBING_EMERGENCY", code: "PLUMB_BOILER_FIX", label: "Hitna popravka bojlera", hint: "Grejač, termostat, ventil", sortOrder: 30 },

  // 8. ELECTRICAL_EMERGENCY
  { verticalCode: "ELECTRICAL_EMERGENCY", code: "ELEC_OUTAGE_SHORT", label: "Nestanak struje / kratki spoj", hint: "Dijagnostika u stanu ili lokalu", sortOrder: 10 },
  { verticalCode: "ELECTRICAL_EMERGENCY", code: "ELEC_PANEL_RCD", label: "Osigurači i FID / tabela", hint: "Zamena i popravka razvodne table", sortOrder: 20 },
  { verticalCode: "ELECTRICAL_EMERGENCY", code: "ELEC_BURNT_OUTLET", label: "Nagorele utičnice i prekidači", hint: "Sanacija priključaka", sortOrder: 30 },

  // 9. LOCKSMITH_HOME
  { verticalCode: "LOCKSMITH_HOME", code: "DOOR_UNLOCK_HOME", label: "Otključavanje vrata", hint: "Obična i blindirana vrata", sortOrder: 10 },
  { verticalCode: "LOCKSMITH_HOME", code: "LOCK_CYLINDER_KEY", label: "Cilindar, brava, polomljen ključ", hint: "Zamena i vađenje ključa", sortOrder: 20 },

  // 10. HEATING_GAS_EMERGENCY
  { verticalCode: "HEATING_GAS_EMERGENCY", code: "HEAT_RADIATOR_AIR", label: "Odzračivanje i curenje grejanja", hint: "Radijatori i ventili", sortOrder: 10 },
  { verticalCode: "HEATING_GAS_EMERGENCY", code: "HEAT_BOILER_PUMP", label: "Kotlovi i cirkulacione pumpe", hint: "Elektro i gasni kotlovi", sortOrder: 20 },

  // 11. AC_EMERGENCY
  { verticalCode: "AC_EMERGENCY", code: "AC_INDOOR_LEAK", label: "Curenje vode iz klime", hint: "Unutrašnja jedinica", sortOrder: 10 },

  // 12. AUTO_LOGISTICS
  { verticalCode: "AUTO_LOGISTICS", code: "SAFE_DRIVER", label: "Safe Driver", hint: "Vozač odveze korisnika i auto", sortOrder: 10 },
  { verticalCode: "AUTO_LOGISTICS", code: "PARTS_KEYS_DOCS", label: "Dostava delova / ključeva", hint: "Delovi, alat, dokumenta", sortOrder: 20 },
  { verticalCode: "AUTO_LOGISTICS", code: "PHARMACY_STORE_RUN", label: "Apoteka / prodavnica", hint: "Hitna kupovina i dostava", sortOrder: 30 },

  // 13. B2B_EMERGENCY
  { verticalCode: "B2B_EMERGENCY", code: "B2B_SITE_EMERGENCY", label: "Hitne intervencije u lokalima", hint: "Brava, rasveta, voda, odgušenje", sortOrder: 10 },

  // 14. APPLIANCE_SERVICE
  { verticalCode: "APPLIANCE_SERVICE", code: "APPL_WASHER_DRYER", label: "Veš mašina / sušilica", hint: "Popravka na adresi", sortOrder: 10 },
  { verticalCode: "APPLIANCE_SERVICE", code: "APPL_DISHWASHER_FRIDGE", label: "Sudomašina / frižider", hint: "I zamrzivač", sortOrder: 20 },
  { verticalCode: "APPLIANCE_SERVICE", code: "APPL_STOVE_OVEN", label: "Šporet / rerna / aspirator", hint: "Ugradne ploče i aspiratori", sortOrder: 30 },

  // 15. PLUMBING_SCHEDULED
  { verticalCode: "PLUMBING_SCHEDULED", code: "PLUMB_FAUCET_SINK", label: "Slavine, sifoni, tuš", hint: "Zamena armature", sortOrder: 10 },
  { verticalCode: "PLUMBING_SCHEDULED", code: "PLUMB_TOILET_TANK", label: "Vodokotlić i WC šolja", hint: "Nadzidni i ugradni", sortOrder: 20 },
  { verticalCode: "PLUMBING_SCHEDULED", code: "PLUMB_BOILER_INSTALL", label: "Montaža bojlera / kamenac", hint: "Novi bojler i čišćenje", sortOrder: 30 },

  // 16. ELECTRICAL_SCHEDULED
  { verticalCode: "ELECTRICAL_SCHEDULED", code: "ELEC_LIGHTING_INSTALL", label: "Lustera i LED rasveta", hint: "Montaža plafonjera", sortOrder: 10 },
  { verticalCode: "ELECTRICAL_SCHEDULED", code: "ELEC_APPLIANCE_HOOKUP", label: "Priključak šporeta / bojlera", hint: "Indukcione ploče i bojleri", sortOrder: 20 },
  { verticalCode: "ELECTRICAL_SCHEDULED", code: "ELEC_NEW_OUTLETS", label: "Nove utičnice i kablovi", hint: "Izvlačenje instalacije", sortOrder: 30 },

  // 17. AC_SERVICE_INSTALL
  { verticalCode: "AC_SERVICE_INSTALL", code: "AC_DEEP_CLEAN_FREON", label: "Pranje i dopuna freona", hint: "Dubinsko pranje i dezinfekcija", sortOrder: 10 },
  { verticalCode: "AC_SERVICE_INSTALL", code: "AC_INSTALL_FLOOR_HEAT", label: "Montaža klime / podno grejanje", hint: "Nove jedinice i podešavanje", sortOrder: 20 },

  // 18. HANDYMAN
  { verticalCode: "HANDYMAN", code: "HANDY_FURNITURE", label: "Montaža nameštaja", hint: "IKEA, JYSK, Forma Ideale…", sortOrder: 10 },
  { verticalCode: "HANDYMAN", code: "HANDY_TV_SHELVES", label: "TV nosači, police, garnišne", hint: "Bušenje i kačenje", sortOrder: 20 },
  { verticalCode: "HANDYMAN", code: "HANDY_SILICONE", label: "Silikon kada / tuš / sudopera", hint: "Skidanje i nanošenje", sortOrder: 30 },

  // 19. WINDOWS_DOORS
  { verticalCode: "WINDOWS_DOORS", code: "WIN_PVC_ADJUST", label: "Štelovanje PVC/ALU", hint: "Prozori i balkonska vrata", sortOrder: 10 },
  { verticalCode: "WINDOWS_DOORS", code: "WIN_HARDWARE_SEALS", label: "Okovi, kvake, dihtung", hint: "Zamena dotrajalih delova", sortOrder: 20 },
  { verticalCode: "WINDOWS_DOORS", code: "WIN_DOOR_HINGES", label: "Sobna vrata i kuhinjske šarke", hint: "Štelovanje i klizači", sortOrder: 30 },

  // 20. BLINDS_SCREENS
  { verticalCode: "BLINDS_SCREENS", code: "BLIND_TAPE_MOTOR", label: "Gurtna, automat, motor roletni", hint: "Lamele i mehanizmi", sortOrder: 10 },
  { verticalCode: "BLINDS_SCREENS", code: "SCREEN_INSTALL_FIX", label: "Rolo / plise komarnici", hint: "Popravka i ugradnja", sortOrder: 20 },

  // 21. PAINT_DRYWALL
  { verticalCode: "PAINT_DRYWALL", code: "PAINT_PATCH_DRYWALL", label: "Krpljenje zida / plafona", hint: "Gips i rupe", sortOrder: 10 },
  { verticalCode: "PAINT_DRYWALL", code: "PAINT_ROOM_CEILING", label: "Krečenje sobe / plafona", hint: "Brzo krečenje i glet", sortOrder: 20 },
  { verticalCode: "PAINT_DRYWALL", code: "PAINT_MOLD_TREAT", label: "Buđ i vlažni uglovi", hint: "Uklanjanje i tretman", sortOrder: 30 },

  // 22. FLOORS_TILES
  { verticalCode: "FLOORS_TILES", code: "TILE_REPLACE_SINGLE", label: "Zamena polomljenih pločica", hint: "Pojedinačne pločice", sortOrder: 10 },
  { verticalCode: "FLOORS_TILES", code: "TILE_GROUT_REFRESH", label: "Čišćenje i zamena fuga", hint: "Kupatilo i kuhinja", sortOrder: 20 },
  { verticalCode: "FLOORS_TILES", code: "FLOOR_TRIM_LAMINATE", label: "Lajsne i laminat", hint: "Prelazni profili i popravke", sortOrder: 30 },

  // 23. WELDING_FIELD
  { verticalCode: "WELDING_FIELD", code: "WELD_GATE_HINGE", label: "Zavarivanje šarki / kapija", hint: "Kapije, ograde, metalna vrata", sortOrder: 10 },
  { verticalCode: "WELDING_FIELD", code: "WELD_RAILING_GRID", label: "Gelenderi, rešetke, nadstrešnice", hint: "Terenska popravka", sortOrder: 20 },

  // 24. AUTO_CARE_FIELD
  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_PREBUY_CHECK", label: "Pregled polovnog auta", hint: "OBD2 + vizuelni pregled", sortOrder: 10 },
  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_TAKE_TO_SERVICE", label: "Odvoz na tehnički / servis", hint: "Odvoz i vraćanje", sortOrder: 20 },
  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_DETAIL_AC_GLASS", label: "Klima, farovi, šoferšajbna", hint: "Mobilna nega na adresi", sortOrder: 30 },
  { verticalCode: "AUTO_CARE_FIELD", code: "AUTO_SEASONAL_WHEELS", label: "Sezonska zamena točkova", hint: "Ispred kuće ili zgrade", sortOrder: 40 },

  // 25. IT_NETWORK
  { verticalCode: "IT_NETWORK", code: "IT_WIFI_MESH", label: "Wi-Fi ruter i mesh", hint: "Podešavanje kućnog interneta", sortOrder: 10 },
  { verticalCode: "IT_NETWORK", code: "IT_LAN_CRIMP", label: "LAN (UTP) kablovi", hint: "Provlačenje i krimpovanje", sortOrder: 20 },
  { verticalCode: "IT_NETWORK", code: "IT_PC_PRINTER_TV", label: "PC, štampač, Smart TV", hint: "Servis i povezivanje na adresi", sortOrder: 30 },

  // 26. SECURITY_SMART
  { verticalCode: "SECURITY_SMART", code: "SEC_CCTV_PHONE", label: "Kamere i video nadzor", hint: "Montaža i app na telefonu", sortOrder: 10 },
  { verticalCode: "SECURITY_SMART", code: "SEC_INTERCOM_LOCK", label: "Interfon i elektronske brave", hint: "Popravka ulaza", sortOrder: 20 },
  { verticalCode: "SECURITY_SMART", code: "SEC_SMART_SWITCH", label: "Pametni prekidači i termostati", hint: "Brave i smart home", sortOrder: 30 },

  // 27. MOVING_HELP
  { verticalCode: "MOVING_HELP", code: "MOVE_BULKY_VAN", label: "Kombi kabastih stvari", hint: "Bela tehnika, nameštaj", sortOrder: 10 },
  { verticalCode: "MOVING_HELP", code: "MOVE_SMALL_CITY", label: "Manje gradske selidbe", hint: "Kombi + radnici", sortOrder: 20 },
  { verticalCode: "MOVING_HELP", code: "MOVE_CARRY_HELP", label: "Fizička pomoć bez vozila", hint: "Unošenje / iznošenje na sprat", sortOrder: 30 },
  { verticalCode: "MOVING_HELP", code: "MOVE_JUNK_HAUL", label: "Odvoz starog nameštaja / šuta", hint: "Bela tehnika i džakovi", sortOrder: 40 },

  // 28. CLEANING_DEEP
  { verticalCode: "CLEANING_DEEP", code: "CLEAN_SOFA_MATTRESS", label: "Dubinsko pranje nameštaja", hint: "Garniture, fotelje, dušeci", sortOrder: 10 },
  { verticalCode: "CLEANING_DEEP", code: "CLEAN_HOME_POST_WORK", label: "Čišćenje stana / posle majstora", hint: "Hitno i posle radova", sortOrder: 20 },

  // 29. YARD_GARDEN
  { verticalCode: "YARD_GARDEN", code: "YARD_MOW_TRIM", label: "Košenje i trimer", hint: "Trava i ivice", sortOrder: 10 },
  { verticalCode: "YARD_GARDEN", code: "YARD_HEDGE_BRANCH", label: "Živa ograda i grane", hint: "Orezivanje i seča", sortOrder: 20 },
  { verticalCode: "YARD_GARDEN", code: "YARD_SNOW_ICE", label: "Čišćenje snega i leda", hint: "Kuća, prilaz, lokal", sortOrder: 30 },

  // 30. PEST_CONTROL
  { verticalCode: "PEST_CONTROL", code: "PEST_WASP_NEST", label: "Ose i stršljeni", hint: "Hitno uklanjanje gnezda", sortOrder: 10 },
  { verticalCode: "PEST_CONTROL", code: "PEST_INSECT_RODENT", label: "Dezinsekcija i deratizacija", hint: "Stan, podrum, lokal", sortOrder: 20 },

  // 31. PET_SERVICES
  { verticalCode: "PET_SERVICES", code: "PET_VET_TRANSPORT", label: "Prevoz do veterinara", hint: "Hitni prevoz ljubimca", sortOrder: 10 },
  { verticalCode: "PET_SERVICES", code: "PET_WALK_CHECKIN", label: "Šetanje / obilazak ljubimca", hint: "Hitna pomoć za ljubimce", sortOrder: 20 },
];
