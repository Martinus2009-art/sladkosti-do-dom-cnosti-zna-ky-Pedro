# Sladkosti Anna – návrh opráv pred PWA

Táto vetva je určená na kontrolu, nie na nasadenie. Produkty boli obnovené z commitu 8c98ff829f777920837e7eb25959c55a50adabb8 (237 záznamov), následne porovnané 28.12.2026 s verejným zoznamom dodávateľa https://global.ceskecukrovinky.sk/2-vsechno (241 záznamov). Majiteľka potvrdila predaj za bežné katalógové ceny bez dočasných akciových zliav. Dostupnosť nie je rezerváciou tovaru.

## Výsledok porovnania 28.12.2026
- 5 položiek doplnených, 1 odstránená zo zoznamu (Praclíky v mliečnej čokoláde 400g).
- 44 akciových cien bolo identifikovaných; namiesto nich sa zachovali bežné ceny zo zálohy 16.12.2026. Päť nových produktov má cenu zo zoznamu 28.12.2026. Samostatné overenie aktuálneho tlačeného katalógu ešte neprebehlo. Zmenili sa 3 produktové URL a 4 obrázkové URL. Párovanie podľa ID dodávateľa, nie podľa názvu alebo celej URL.
- 238 skladom, 1 posledné kusy, 2 vypredané podľa dodávateľa. V prehliadači sa načítalo 241 náhľadových obrázkov, nie všetky odkazy na veľké fotografie boli samostatne otestované.
- Aktuálnosť katalógových cien, práva k obrázkom a sklad Sladkosti Anna musia byť potvrdené samostatne. Dodávateľ avizuje obnovu objednávok 6.1.

## Kontrola
- Node.js 22; npm install --ignore-scripts; npm test.
- npm run update-products na pracovnej kópii načíta bežné ceny dodávateľa (nie akciové; pri nejasnej zľave bez bežnej ceny zastaví aktualizáciu) a odmietne nulové ceny, chýbajúce obrázkové URL, duplicity, nepovolené URL, prázdne stránky a výrazný pokles počtu produktov (pod 100 alebo pod 90 % predchádzajúceho počtu).
- Denný workflow po schválení vetvy generuje iba artefakt candidate-catalog na kontrolu; necommitne ani nepublikuje ho automaticky.
- FormSubmit nie je zapojený a žiadny formulár neodosiela osobné údaje.

## Pred publikáciou / PWA
1. Overiť živé ceny, voči platnému katalógu, DPH, jednotkové ceny, sklad a práva na obrázky. Získať autorizovaný dátový zdroj dodávateľa.
2. Doplniť identitu predávajúceho, sídlo/miesto podnikania, IČO a príslušné registrácie; overiť registráciu potravinárskeho podniku na RVPS.
3. Doplniť povinné informácie o potravinách pred nákupom (zloženie a alergény, množstvo, výživová deklarácia a ďalšie údaje podľa výrobku); pripraviť obchodné podmienky, reklamácie, odstúpenie s relevantnými výnimkami, dodanie, platby, ochranu osobných údajov.
4. Presunúť predaj na hosting vhodný pre komerčný e-shop; GitHub Pages nie je určený pre transakčný internetový obchod. Pripraviť bezpečné spracovanie dopytov/objednávok mimo verejného repozitára. FormSubmit len po výslovnom schválení.
5. Pre SEO vytvoriť trvalé produktové URL s indexovateľným obsahom až po získaní overených údajov. Zatiaľ nepridávať fiktívne Product/Offer dáta.
6. Pred PWA doplniť ikony, manifest a service worker s network-first stratégiou pre ceny/katalóg, offline označením, bez ukladania údajov zákazníkov. Otestovať Android/iOS, klávesnicu, čítačku obrazovky, chybové stavy a nové verzie.
7. Pred nasadením otestovať reálne obrázky, odkazy, mobilné zobrazenie, crawl a workflow. Nezlučovať bez schválenia majiteľky.

Základná kontrola právnych povinností nie je náhradou individuálneho posúdenia konkrétneho spôsobu predaja.
