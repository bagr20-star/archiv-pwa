# Zdravotní archiv · PWA 0.7.1

Samostatná česká webová verze pro mobil a počítač. Obsahuje pět záložek **Dnes, Dokumenty, Výsledky, Léky a Péče**. Nastavení otevřete ozubeným kolem na obrazovce Dnes nebo v části Péče.

## Novinky ve verzi 0.7.1

- **Nastavení → Zašifrovat archiv → Face ID a přístupový klíč.** Po vytvoření klíče zadejte heslo archivu a potvrďte propojení. Při dalším odemykání zvolte přístupový klíč. Zařízení rozhoduje, zda použije Face ID, Touch ID či kód. Je potřeba kompatibilní správce klíčů s [WebAuthn PRF](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes). Pokud správce klíčů PRF nepodporuje, funguje dál heslo. Propojení je místní, po přenosu dat na jiné zařízení ho nastavte znovu. Odpojení v aplikaci nemaže klíč ze systémového správce.
- **Péče → Apple Zdraví → Seznam léků.** Ve Zdraví otevřete [Léky a export do PDF](https://support.apple.com/guide/iphone/track-your-medications-iph811670c81/ios). Vyberte uložené PDF v Archivu. Zkontrolujte jednotlivé návrhy, zvláště čas a množství. Pokud text nebo rozložení není rozpoznáno, doplňte lék ručně.
- **Péče → Apple Zdraví → Měření.** Ze Zdraví vyberte [export všech zdravotních dat](https://support.apple.com/cs-cz/guide/iphone/-iph5ede58c3d/ios). Vyberte ZIP nebo rozbalené hlavní XML. Z nejnovějších hodnot pro každý podporovaný typ označte ty, které chcete uložit. Patří sem hmotnost, výška, BMI, tělesný tuk, systolický a diastolický tlak, tep, klidový tep, glykémie, saturace, teplota a dechová frekvence. Hodnoty mají vlastní čas měření a jednotku ze Zdraví. Jednotlivé položky mohou pocházet z různých okamžiků. Archiv ukládá jen potvrzené hodnoty, původní ZIP ani XML neukládá. XML má limit 2 GB. Při potížích s velkým nebo nepodporovaným ZIPem vyberte rozbalené XML.

## Nasazení

1. Rozbalte ZIP. Do kořene samostatného webu s HTTPS nahrajte celý obsah včetně složky `reader`. Soubor `index.html` musí ležet přímo v kořeni nasazení. Aplikace se nesestavuje a nepotřebuje serverovou databázi.
2. Pro GitHub Pages lze použít samostatný repozitář například `archiv-pwa`. Nahrajte do něj pouze soubory PWA a přes **Settings → Pages** vyberte nasazení z větve `main` a adresáře `/(root)`. Vyčkejte na adresu nasazení. Pro citlivá data použijte vlastní důvěryhodnou doménu oddělenou od dalších webových aplikací.
3. Na iPhonu otevřete výslednou HTTPS adresu v Safari. Zvolte **Sdílet → Přidat na plochu** a potvrďte přidání. Poté aplikaci poprvé spusťte z ikony ještě online. Profil i skutečné dokumenty zakládejte přímo v této instalaci.
4. V Nastavení dole vyčkejte na text **Připraveno pro práci offline.** Před použitím skutečných dokumentů ověřte opětovné spuštění v režimu letadlo, zapněte šifrování a vyzkoušejte obnovu zálohy s ukázkovými daty.

Do repozitáře ani na hosting nepatří zdravotní dokumenty, zálohy, klíče, osobní údaje ani původní Xcode projekt. Zveřejnění kódu PWA samo o sobě nepřenese údaje z telefonu.

## První použití

- Profil můžete založit bez jména. Další členy rodiny přidáte přes nabídku profilu. Každý profil má vlastní přehled, dokumenty, léky a kontakty.
- Přes **Dnes → Přidat zprávu** vyfotíte stránky nebo vyberete fotografii či PDF. Více souborů z jednoho výběru se spojí do jedné zprávy. Pro samostatné dokumenty použijte po uložení **Přidat další zprávu**. Limit jednoho importu je 32 MB a jednoho PDF 50 stran.
- Textová PDF se čtou přímo. Pro obrázky a stránky bez dostatečného textu je přibalené české OCR. Rozpoznání může zaměnit názvy, jednotky, číslice i kontakty. Před potvrzením vždy porovnejte údaje s originálem. Přes **Upravit zprávu** opravíte text a datum. Již přijaté položky se upravují samostatně.
- **Ke kontrole** po importu ukáže návrhy dané zprávy. Stejné tlačítko na obrazovce Dnes zobrazí návrhy celého profilu. Výsledky zobrazují zachycené hodnoty s referenčními mezemi ze zpráv. Automatická kontrola je orientační, může přehlédnout údaje nebo hlásit falešné shody.
- V části **Léky** nastavíte rozvrh, potvrdíte užití, odložíte nebo vynecháte dávku a uvidíte zásoby a historii. V části **Péče** najdete pojišťovnu, kontakty, termíny, úkoly, časovou osu a souhrn pro lékaře. Souhrn lze uložit do PDF přes systémový tisk.

## Uložení a přenos dat

Data a originály jsou v IndexedDB v konkrétním prohlížeči a instalaci. PWA nemá automatický přístup k datům nativního Archivu ani synchronizaci mezi zařízeními. Přenos zálohy funguje mezi instalacemi této PWA. Po smazání dat webu, změně adresy či odstranění aplikace nemusí být místní archiv dostupný.

- V **Nastavení → Zašifrovat archiv** lze zapnout heslo pro všechny profily. Před zapnutím jsou uložené bez aplikačního šifrování. Používá se AES-GCM a odvození klíče PBKDF2. Při spuštění nebo po návratu z pozadí po minutě je potřeba archiv odemknout. Ztracené heslo nelze obnovit.
- Pravidelně zvolte **Stáhnout šifrovanou zálohu**. Soubor `.za` obsahuje všechny profily včetně originálů. Heslo zálohy může být odlišné. Uložte soubor mimo úložiště aplikace. **Obnovit ze zálohy** po potvrzení nahradí všechny místní záznamy. Před obnovou si zazálohujte současný stav.
- Exportované originály, PDF a kalendářové soubory nejsou součástí ochrany heslem. Při práci s velkým množstvím snímků závisí kapacita a rychlost ukládání na prohlížeči a dostupné paměti.
- Lokální souhrn a rozpoznávání fungují bez připojení. Volitelná online analýza vyžaduje vlastní HTTPS bránu podle `AI_GATEWAY.md` a povolení přístupu z domény aplikace. Před odesláním zkontrolujte náhled obsahu. Token brány zůstává jen v paměti. Při otevření externího vyhledávání se zadaný výraz předá vybrané službě.

## Rozdíly oproti iOS

- Přístupový klíč je volitelný doplněk k heslu. Zdraví předává údaje přes export souborů. Automatické čtení a zápis přes [HealthKit](https://developer.apple.com/documentation/xcode/configuring-healthkit-access) vyžadují nativní aplikaci.
- Fotoaparát používá systémový výběr fotografií. Automatické ořezávání skenů jako ve VisionKit není implementované.
- Připomínky v aplikaci vyžadují otevřenou aktivní stránku. Pro dalších sedm kalendářních dnů včetně dneška lze stáhnout přehled do Kalendáře přes **Léky → Dnes → Připomínky do Kalendáře**. Soubor vynechá názvy léků. Importované události se při změnách rozvrhu samy neupraví. Termíny návštěv se přidávají rovněž souborem `.ics`. Po importu ověřte události a upozornění v Kalendáři.
- Krabička 7 × 3 je testovací simulace bez připojení k fyzickému zařízení. Otevření víčka nemění stav užití dávky.

## Místní vývoj

V této složce spusťte `python3 -m http.server 8797 --bind 127.0.0.1` a na stejném Macu otevřete [náhled](http://127.0.0.1:8797/). Otevření souboru přímo z disku nepodporuje offline instalaci. Na Node.js 24 spustí `node test.mjs` testy zpracování textu, rozvrhů a záloh. Při změnách statických souborů upravte označení cache v `sw.js`. Po nasazení aktualizace zavřete všechna okna aplikace a otevřete ji online.

Licence PDF.js, Tesseract.js, českého jazykového modelu a ikon Lucide jsou ve složce `reader`.
