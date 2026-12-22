/* ============================================================================
   Gallery content. This is the ONLY file to edit when adding photos or videos.

   One entry per stage of development. Entries show in the order they are
   written here (newest first). `date` and `tag` are optional: give an entry a
   date ("YYYY-MM" or "YYYY-MM-DD") and the page sorts dated entries newest
   first; leave both out and no date/tag row is shown at all.
   Every text field can be a plain string or an object per language; a
   missing language falls back to English, then Slovene.

   {
     title:  { sl: "Revizija 3", en: "Revision 3" },
     text:   { sl: "Kaj je novega ...", en: "What changed ..." },
     photos: [
       { src: "img/pcb-top.jpg", cap: { sl: "Zgornja stran", en: "Top side" } },
       { src: "img/render.jpg", fit: "contain" }   // cap optional; contain = never cropped
     ],
     videos: [
       { yt: "VIDEO_ID", cap: { sl: "Test motorja", en: "Motor test" } }
     ]
   }

   Photos: run
       powershell -ExecutionPolicy Bypass -File tools\gallery-images.ps1 <folder>
   It writes a 1800 px copy to galerija/img/<name>.jpg (opened in the
   lightbox) and a 1000 px one to galerija/img/thumbs/<name>.jpg (shown in the
   grid). Reference the big one as "img/<name>.jpg"; the thumbnail is found by
   itself. Use plain ASCII file names (no č/š/ž or spaces). Add
   fit: "contain"  to a photo that must not be cropped in the grid, such as a
   CAD render; fit: "tall" gives a phone screenshot a tall tile.
   Tabs: cat: "posodobitve" (what is new) or "zgodovina" (how it was made); the page
   shows Vse / Posodobitve / Zgodovina, chosen with ?zavihek=posodobitve|zgodovina.
   A photo with id: "name" can be linked to: galerija/?zavihek=posodobitve#name
   opens that photo in the lightbox (the newsletter's eye links do this).
   Videos: either a video file on the site,
       { src: "vid/name.mp4", poster: "vid/name.jpg", cap: ... }
   (H.264 MP4, ~720p, a few MB; poster = a still shown before play), or
   YouTube: `yt` is the ID from the YouTube link - the part after "v=" in
   youtube.com/watch?v=ID, or after the slash in youtu.be/ID. Nothing is loaded
   from YouTube until the visitor presses play.
   ========================================================================== */
window.HF_GALLERY = [

  {
    cat: "posodobitve", date: "2026-12-22",
    tag: { sl: "V delu", en: "In progress", hr: "U izradi", it: "In corso", de: "In Arbeit" },
    title: { sl: "Zadnja vezja za končno testno serijo", en: "The last boards for the final test series", hr: "Posljednje pločice za završnu testnu seriju", it: "Le ultime schede per la serie di prova finale", de: "Die letzten Platinen für die finale Testserie" },
    text: {
      sl: "Na mizi se sestavljajo zadnja vezja za končno testno serijo: krmilne plošče z modulom ESP32 in modemom SIM7070G ter napajalne plošče. Iz njih nastanejo zadnji testni kosi.",
      en: "The last boards for the final test series are being assembled: controller boards with the ESP32 module and the SIM7070G modem, and the power boards. The last test units are built from them.",
      hr: "Na stolu se sastavljaju posljednje pločice za završnu testnu seriju: upravljačke pločice s modulom ESP32 i modemom SIM7070G te pločice napajanja. Od njih nastaju posljednji testni komadi.",
      it: "Sul banco si montano le ultime schede per la serie di prova finale: schede di controllo con modulo ESP32 e modem SIM7070G, e schede di alimentazione. Da queste nascono le ultime unità di prova.",
      de: "Auf dem Tisch entstehen die letzten Platinen für die finale Testserie: Steuerplatinen mit ESP32-Modul und SIM7070G-Modem sowie die Stromversorgungsplatinen. Daraus werden die letzten Testgeräte."
    },
    photos: [
      { id: "zadnja-vezja", src: "img/ZadnjaVezja.jpg", fit: "tall",
        cap: { sl: "Krmilne in napajalne plošče pod mikroskopom, ob njih modula ESP32 in SIM7070G", en: "Controller and power boards under the microscope, with ESP32 and SIM7070G modules", hr: "Upravljačke pločice i pločice napajanja pod mikroskopom, uz module ESP32 i SIM7070G", it: "Schede di controllo e alimentazione al microscopio, con i moduli ESP32 e SIM7070G", de: "Steuer- und Stromplatinen unter dem Mikroskop, daneben ESP32- und SIM7070G-Module" } }
    ]
  },

  {
    cat: "posodobitve", date: "2026-12-22",
    tag: { sl: "Novo", en: "New", hr: "Novo", it: "Novità", de: "Neu" },
    title: { sl: "Novosti, december 2026", en: "What is new, December 2026", hr: "Novosti, prosinac 2026.", it: "Novità, dicembre 2026", de: "Neu im Dezember 2026" },
    text: {
      sl: "Kaj se je spremenilo od prvih testnih kosov: krmilnico nastaviš prek spleta, več krmilnic poveš na en račun, program se posodobi prek omrežja, uporabiš lahko svojo predplačniško kartico SIM, zgodovina krmljenja pa se hrani na spletu.",
      en: "What has changed since the first test units: set the feeder up on the web, link several feeders to one account, update the program over the network, use your own prepaid SIM card, and keep the feeding history online.",
      hr: "Što se promijenilo od prvih testnih komada: hranilicu postavljaš preko weba, više hranilica povezuješ na jedan račun, program se ažurira preko mreže, možeš koristiti vlastitu prepaid SIM karticu, a povijest hranjenja čuva se na webu.",
      it: "Cosa è cambiato dalle prime unità di prova: configuri la mangiatoia dal web, colleghi più mangiatoie a un solo account, aggiorni il programma via rete, puoi usare la tua SIM prepagata e lo storico delle distribuzioni resta online.",
      de: "Was sich seit den ersten Testgeräten geändert hat: den Futterautomaten im Web einstellen, mehrere Geräte mit einem Konto verbinden, das Programm über das Netz aktualisieren, die eigene Prepaid-SIM verwenden, und der Fütterungsverlauf bleibt online."
    },
    photos: [
      { id: "spletne-nastavitve", src: "img/NovoSpletneNastavitve.jpg", fit: "tall",
        cap: { sl: "Nastavitve prek spleta: čas in količina krmljenja", en: "Settings on the web: feeding time and amount", hr: "Postavke preko weba: vrijeme i količina hranjenja", it: "Impostazioni dal web: orario e quantità", de: "Einstellungen im Web: Fütterungszeit und Menge" } },
      { id: "vec-naprav", src: "img/NovoVecNaprav.jpg", fit: "tall",
        cap: { sl: "Več krmilnic na enem računu", en: "Several feeders on one account", hr: "Više hranilica na jednom računu", it: "Più mangiatoie su un account", de: "Mehrere Geräte in einem Konto" } },
      { id: "posodobitev-omrezje", src: "img/NovoPosodobitev.jpg", fit: "tall",
        cap: { sl: "Posodobitev programa prek omrežja", en: "Updating the program over the network", hr: "Ažuriranje programa preko mreže", it: "Aggiornamento del programma via rete", de: "Programm-Update über das Netz" } },
      { id: "predplacniska-sim", src: "img/NovoPredplacniskaSIM.jpg", fit: "tall",
        cap: { sl: "Tvoja predplačniška kartica SIM", en: "Your own prepaid SIM card", hr: "Tvoja prepaid SIM kartica", it: "La tua SIM prepagata", de: "Deine eigene Prepaid-SIM" } },
      { id: "zgodovina-naprave", src: "img/NovoZgodovina.jpg", fit: "tall",
        cap: { sl: "Zgodovina krmljenja na spletu: koliko je šlo v 30 dneh", en: "Feeding history online: how much went out in 30 days", hr: "Povijest hranjenja na webu: koliko je izbačeno u 30 dana", it: "Storico online: quanto mangime in 30 giorni", de: "Fütterungsverlauf online: wie viel in 30 Tagen" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Na terenu", en: "Out in the field", hr: "Na terenu", it: "Sul campo", de: "Im Einsatz" },
    text: {
      sl: "Testni kos v gozdu: krmilnica na sodu, obešena na drevo. Ob urniku sama izvrže krmo in po vsakem krmljenju pošlje SMS s stanjem: koliko krme je ostalo, zdravje motorja in kdaj je naslednje krmljenje. Krmilnica se pritrdi na pokrov soda, sod pa zapre z obročem.",
      en: "A test unit in the forest: the feeder on a barrel, hung on a tree. It throws out feed on schedule and texts its status after every feeding: how much feed is left, motor health and when the next feeding is. The feeder mounts on the barrel lid, and a clamp ring closes the barrel.",
      hr: "Testni komad u šumi: hranilica na bačvi, obješena na stablo. Prema rasporedu sama izbacuje hranu i nakon svakog hranjenja šalje SMS sa stanjem: koliko je hrane ostalo, zdravlje motora i kada je sljedeće hranjenje. Hranilica se pričvršćuje na poklopac bačve, a bačva se zatvara obručem.",
      it: "Un'unità di prova nel bosco: la mangiatoia sul fusto, appesa a un albero. Distribuisce il mangime secondo l'orario e dopo ogni distribuzione invia un SMS con lo stato: quanto mangime resta, lo stato del motore e quando sarà la prossima distribuzione. La mangiatoia si monta sul coperchio del fusto, che si chiude con un anello di serraggio.",
      de: "Ein Testgerät im Wald: der Futterautomat auf einem Fass, an einen Baum gehängt. Er wirft das Futter nach Zeitplan aus und schickt nach jeder Fütterung eine SMS mit dem Status: wie viel Futter übrig ist, Motorzustand und wann die nächste Fütterung ist. Der Futterautomat sitzt auf dem Fassdeckel, das Fass wird mit einem Spannring verschlossen."
    },
    photos: [
      { src: "img/TerenMihaKrmilnica.jpg", fit: "tall",
        cap: { sl: "Krmilnica na drevesu", en: "The feeder on a tree", hr: "Hranilica na stablu", it: "La mangiatoia sull'albero", de: "Der Futterautomat am Baum" } },
      { src: "img/TerenSMS.jpg",
        cap: { sl: "SMS po krmljenju", en: "The text after a feeding", hr: "SMS nakon hranjenja", it: "L'SMS dopo la distribuzione", de: "Die SMS nach der Fütterung" } },
      { src: "img/KrmilnicaNaSodu.jpg",
        cap: { sl: "Krmilnica na pokrovu soda", en: "The feeder on the barrel lid", hr: "Hranilica na poklopcu bačve", it: "La mangiatoia sul coperchio del fusto", de: "Der Futterautomat auf dem Fassdeckel" } }
    ],
    videos: [
      { src: "vid/Izmet.mp4", poster: "vid/Izmet.jpg",
        cap: { sl: "Izmet krme (8 s)", en: "Throwing out feed (8 s)", hr: "Izbacivanje hrane (8 s)", it: "Distribuzione del mangime (8 s)", de: "Futterauswurf (8 s)" } },
      { src: "vid/ZapiranjeSoda.mp4", poster: "vid/ZapiranjeSoda.jpg",
        cap: { sl: "Krmilnica na pokrov, zapiranje soda", en: "Feeder onto the lid, closing the barrel", hr: "Hranilica na poklopac, zatvaranje bačve", it: "Mangiatoia sul coperchio, chiusura del fusto", de: "Futterautomat auf den Deckel, Fass verschließen" } }
    ]
  },

  {
    cat: "posodobitve",
    title: { sl: "Aplikacija", en: "The app", hr: "Aplikacija", it: "L'app", de: "Die App" },
    text: {
      sl: "Trenutna aplikacija na enem zaslonu pokaže vse, kar potrebuješ: koliko krme je še v sodu, stanje baterije in signala ter kdaj bo naslednje krmljenje. Z enim gumbom lahko nakrmiš takoj.",
      en: "The current app shows everything you need on one screen: how much feed is left in the barrel, battery and signal, and when the next feeding is. One button feeds right away.",
      hr: "Trenutna aplikacija na jednom zaslonu prikazuje sve što trebaš: koliko je hrane ostalo u bačvi, stanje baterije i signala te kada je sljedeće hranjenje. Jednim gumbom možeš nahraniti odmah.",
      it: "L'app attuale mostra tutto ciò che serve in una schermata: quanto mangime resta nel fusto, batteria e segnale, e quando sarà la prossima distribuzione. Un pulsante distribuisce subito.",
      de: "Die aktuelle App zeigt alles Wichtige auf einem Bildschirm: wie viel Futter noch im Fass ist, Akku und Signal und wann die nächste Fütterung ist. Ein Knopf füttert sofort."
    },
    photos: [
      { src: "img/NovaAplikacija.jpg", fit: "tall",
        cap: { sl: "Pregled: krma, baterija, signal, naslednje krmljenje", en: "Overview: feed, battery, signal, next feeding",
               hr: "Pregled: hrana, baterija, signal, sljedeće hranjenje", it: "Panoramica: mangime, batteria, segnale, prossima distribuzione",
               de: "Übersicht: Futter, Akku, Signal, nächste Fütterung" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Najnovejši 3D-tiski", en: "The latest 3D prints", hr: "Najnoviji 3D ispisi",
             it: "Le ultime stampe 3D", de: "Die neuesten 3D-Drucke" },
    text: {
      sl: "Sveže z 3D-tiskalnika, pripravljeno za sestavljanje testnih kosov: lijak z ohišjem za elektroniko, pokrov s tesnilnim utorom, ohišje baterije, spodnji del z nosilcem motorja, rotor za doziranje krme in motor z reduktorjem. Vse iz ASA, ki zdrži sonce in dež.",
      en: "Fresh off the 3D printer and ready for assembling the test units: the funnel with the electronics housing, a lid with a seal groove, the battery housing, the base with the motor mount, the feed-dosing rotor and the geared motor. All in ASA, which stands up to sun and rain.",
      hr: "Tek izašlo s 3D pisača, spremno za sastavljanje testnih komada: lijevak s kućištem za elektroniku, poklopac s utorom za brtvu, kućište baterije, donji dio s nosačem motora, rotor za doziranje hrane i motor s reduktorom. Sve od ASA, koji podnosi sunce i kišu.",
      it: "Appena uscito dalla stampante 3D, pronto per assemblare le unità di prova: l'imbuto con il vano elettronica, un coperchio con scanalatura per la guarnizione, il vano batteria, la base con il supporto motore, il rotore di dosaggio del mangime e il motoriduttore. Tutto in ASA, che resiste a sole e pioggia.",
      de: "Frisch aus dem 3D-Drucker und bereit für den Zusammenbau der Testgeräte: der Trichter mit dem Elektronikgehäuse, ein Deckel mit Dichtungsnut, das Akkugehäuse, das Unterteil mit der Motorhalterung, der Dosierrotor für das Futter und der Getriebemotor. Alles aus ASA, das Sonne und Regen standhält."
    },
    photos: [
      { src: "img/ZgorajNovi3Dprinti1.jpg",
        cap: { sl: "Vsi deli, pogled z ene strani", en: "All the parts, seen from one side", hr: "Svi dijelovi, pogled s jedne strane",
               it: "Tutte le parti, vista da un lato", de: "Alle Teile, von der einen Seite" } },
      { src: "img/ZgorajNovi3Dprinti2.jpg",
        cap: { sl: "Isti deli z druge strane", en: "The same parts from the other side", hr: "Isti dijelovi s druge strane",
               it: "Le stesse parti dall'altro lato", de: "Dieselben Teile von der anderen Seite" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Nova baterijska enota", en: "New battery unit", hr: "Nova baterijska jedinica",
             it: "Nuova unità batteria", de: "Neue Akkueinheit" },
    text: {
      sl: "Baterija in napajanje v enem kosu namesto dveh ločenih paketov: polnjenje prek USB, varovalke na vsaki veji in napajalni del za motor.",
      en: "Battery and power supply in one piece instead of two separate packs: USB charging, a fuse on every branch and the power stage for the motor.",
      hr: "Baterija i napajanje u jednom komadu umjesto dva odvojena paketa: punjenje preko USB-a, osigurači na svakoj grani i napajanje za motor.",
      it: "Batteria e alimentazione in un unico pezzo invece di due pacchi separati: ricarica via USB, un fusibile su ogni ramo e lo stadio di potenza per il motore.",
      de: "Akku und Stromversorgung in einem Teil statt zwei getrennter Packs: Laden über USB, eine Sicherung in jedem Zweig und die Leistungsstufe für den Motor."
    },
    photos: [
      { src: "img/NovaBaterija.jpg",
        cap: { sl: "Izdelana baterijska enota", en: "The finished battery unit", hr: "Gotova baterijska jedinica",
               it: "L'unità batteria finita", de: "Die fertige Akkueinheit" } },
      { src: "img/3DBaterijaCAD.jpg", fit: "contain",
        cap: { sl: "3D-model baterijske plošče", en: "3D model of the battery board", hr: "3D model baterijske pločice",
               it: "Modello 3D della scheda batteria", de: "3D-Modell der Akkuplatine" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Ohišje", en: "The housing", hr: "Kućište", it: "Il contenitore", de: "Das Gehäuse" },
    text: {
      sl: "Ohišje je natisnjeno iz ASA – materiala, ki je obstojen na UV-svetlobo in odporen na dež, zato zdrži celo leto na prostem. Ni pa namenjeno potapljanju v vodo. Elektronika sedi v ločenem predelu, krma pa teče skozi lijak po sredini.",
      en: "The housing is printed in ASA, a material that resists UV light and rain, so it lasts all year outdoors. It is not made to be submerged in water. The electronics sit in their own compartment while the feed runs through the funnel in the middle.",
      hr: "Kućište je ispisano od ASA – materijala otpornog na UV svjetlost i kišu, pa izdrži cijelu godinu na otvorenom. Nije predviđeno za potapanje u vodu. Elektronika je u zasebnom odjeljku, a hrana prolazi kroz lijevak u sredini.",
      it: "Il contenitore è stampato in ASA, un materiale resistente ai raggi UV e alla pioggia, quindi dura tutto l'anno all'aperto. Non è fatto per essere immerso in acqua. L'elettronica sta in un vano separato, mentre il mangime scorre nell'imbuto centrale.",
      de: "Das Gehäuse wird aus ASA gedruckt, einem UV- und regenbeständigen Material, und hält so das ganze Jahr im Freien. Untertauchen in Wasser verträgt es nicht. Die Elektronik sitzt in einem eigenen Fach, das Futter läuft durch den Trichter in der Mitte."
    },
    photos: [
      { src: "img/OhisjeStranskiPogled.jpg", fit: "contain",
        cap: { sl: "Deli ohišja, stranski pogled", en: "Housing parts, side view", hr: "Dijelovi kućišta, bočni pogled",
               it: "Parti del contenitore, vista laterale", de: "Gehäuseteile, Seitenansicht" } },
      { src: "img/StaroOhisjePrerez.jpg", fit: "contain",
        cap: { sl: "Prerez: lijak za krmo in predal za elektroniko", en: "Cross-section: feed funnel and electronics bay",
               hr: "Presjek: lijevak za hranu i odjeljak za elektroniku", it: "Sezione: imbuto del mangime e vano elettronica",
               de: "Schnitt: Futtertrichter und Elektronikfach" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Tipala za krmo", en: "Feed sensors", hr: "Senzori za hranu", it: "Sensori del mangime", de: "Futtersensoren" },
    text: {
      sl: "Majhne ploščice s parom IR oddajnik–sprejemnik. Ko krma prekrije žarek, krmilnica ve, da je v posodi še hrana; ko žarek pride skozi, vam sporoči, da je posoda prazna.",
      en: "Small boards with an IR transmitter–receiver pair. While feed blocks the beam the feeder knows there is food left; once the beam gets through, it tells you the hopper is empty.",
      hr: "Male pločice s parom IR odašiljač–prijemnik. Dok hrana prekriva zraku, hranilica zna da hrane još ima; kad zraka prođe, javlja vam da je spremnik prazan.",
      it: "Piccole schede con una coppia trasmettitore–ricevitore IR. Finché il mangime copre il raggio il distributore sa che c'è ancora cibo; quando il raggio passa, ti avvisa che il serbatoio è vuoto.",
      de: "Kleine Platinen mit einem IR-Sender–Empfänger-Paar. Solange Futter den Strahl verdeckt, weiß der Automat, dass noch Futter da ist; kommt der Strahl durch, meldet er einen leeren Behälter."
    },
    photos: [
      { src: "img/SenzorskaTipalaZaHrano.jpg", fit: "contain",
        cap: { sl: "Panel s 12 pari tipal", en: "A panel of 12 sensor pairs", hr: "Panel s 12 parova senzora",
               it: "Pannello con 12 coppie di sensori", de: "Nutzen mit 12 Sensorpaaren" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Prva produkcijska enota", en: "First production unit", hr: "Prva proizvodna jedinica",
             it: "Prima unità di produzione", de: "Erste Serieneinheit" },
    text: {
      sl: "ESP32 in SIM7070G sta zdaj na eni plošči, z ločenima antenama za mobilno omrežje in GPS ter režo za SIM. Od načrta do izdelane plošče.",
      en: "The ESP32 and the SIM7070G now sit on one board, with separate antennas for the mobile network and GPS and a SIM slot. From design to finished board.",
      hr: "ESP32 i SIM7070G sada su na jednoj pločici, s odvojenim antenama za mobilnu mrežu i GPS te utorom za SIM. Od nacrta do gotove pločice.",
      it: "ESP32 e SIM7070G ora sono su un'unica scheda, con antenne separate per la rete mobile e il GPS e uno slot SIM. Dal progetto alla scheda finita.",
      de: "ESP32 und SIM7070G sitzen jetzt auf einer Platine, mit getrennten Antennen für Mobilfunk und GPS und einem SIM-Steckplatz. Vom Entwurf zur fertigen Platine."
    },
    photos: [
      { src: "img/PrvaProdukcijskaEnota.jpg",
        cap: { sl: "Sestavljena plošča z antenama za LTE in GPS", en: "The assembled board with LTE and GPS antennas",
               hr: "Sastavljena pločica s antenama za LTE i GPS", it: "La scheda assemblata con antenne LTE e GPS",
               de: "Die bestückte Platine mit LTE- und GPS-Antenne" } },
      { src: "img/3D_ProdukcijskaEnotaCAD.jpg", fit: "contain",
        cap: { sl: "3D-model iste plošče", en: "3D model of the same board", hr: "3D model iste pločice",
               it: "Modello 3D della stessa scheda", de: "3D-Modell derselben Platine" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Testni modul", en: "Test module", hr: "Testni modul", it: "Modulo di prova", de: "Testmodul" },
    text: {
      sl: "Vmesni korak pred produkcijo: vse na eni plošči, IR oddajnik in sprejemnik pa na stranskih krilcih, ki se zložita ob steno posode za krmo.",
      en: "A step before production: everything on one board, with the IR transmitter and receiver on side tabs that fold against the wall of the feed hopper.",
      hr: "Korak prije proizvodnje: sve na jednoj pločici, a IR odašiljač i prijemnik na bočnim krilcima koja se preklope uz stijenku spremnika.",
      it: "Un passo prima della produzione: tutto su un'unica scheda, con trasmettitore e ricevitore IR su alette laterali che si piegano contro la parete del serbatoio.",
      de: "Ein Schritt vor der Serie: alles auf einer Platine, IR-Sender und -Empfänger auf seitlichen Laschen, die an die Wand des Futterbehälters geklappt werden."
    },
    photos: [
      { src: "img/StariModulTestni1.jpg", fit: "contain",
        cap: { sl: "Krilci za IR oddajnik in sprejemnik", en: "Tabs for the IR transmitter and receiver",
               hr: "Krilca za IR odašiljač i prijemnik", it: "Alette per trasmettitore e ricevitore IR",
               de: "Laschen für IR-Sender und -Empfänger" } },
      { src: "img/StariModulTestni.jpg", fit: "contain",
        cap: { sl: "Krilci zložena navzdol", en: "Tabs folded down", hr: "Krilca preklopljena prema dolje",
               it: "Alette piegate verso il basso", de: "Laschen nach unten geklappt" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Kapacitivno zaznavanje krme", en: "Capacitive feed sensing", hr: "Kapacitivno otkrivanje hrane",
             it: "Rilevamento capacitivo del mangime", de: "Kapazitive Futtererkennung" },
    text: {
      sl: "Ena prvih izvedb je krmo zaznavala brez stika – skozi steno posode, z veliko bakreno ploskvijo na plošči. Ideja je bila elegantna, a tipala z IR žarkom so se izkazala za bolj zanesljiva.",
      en: "One of the first versions sensed the feed without touching it – through the hopper wall, using a large copper pad on the board. Elegant idea, but the IR-beam sensors proved more reliable.",
      hr: "Jedna od prvih izvedbi otkrivala je hranu bez dodira – kroz stijenku spremnika, velikom bakrenom površinom na pločici. Elegantna ideja, ali IR senzori pokazali su se pouzdanijima.",
      it: "Una delle prime versioni rilevava il mangime senza contatto – attraverso la parete del serbatoio, con una grande piazzola di rame sulla scheda. Idea elegante, ma i sensori a raggio IR si sono rivelati più affidabili.",
      de: "Eine der ersten Versionen erkannte das Futter berührungslos – durch die Behälterwand, mit einer großen Kupferfläche auf der Platine. Eine elegante Idee, doch die IR-Strahl-Sensoren erwiesen sich als zuverlässiger."
    },
    photos: [
      { src: "img/KapacitivnoZaznavanje.jpg", fit: "contain",
        cap: { sl: "Spodaj levo: kapacitivna ploskev", en: "Bottom left: the capacitive pad", hr: "Dolje lijevo: kapacitivna površina",
               it: "In basso a sinistra: la piazzola capacitiva", de: "Unten links: die kapazitive Fläche" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Vmesna enota z modemom SIM7070G", en: "Interim unit with the SIM7070G modem",
             hr: "Međujedinica s modemom SIM7070G", it: "Unità intermedia con il modem SIM7070G",
             de: "Zwischenstufe mit dem SIM7070G-Modem" },
    text: {
      sl: "Prehod na modem SIM7070G (LTE-M / NB-IoT in GPS), sprva na zamenljivi kartici mPCIe ob mikrokrmilniku ESP32. Tu so nastali prvi testi lokacije: položaji, ki jih je sporočil modem, preverjeni na satelitski karti.",
      en: "The move to the SIM7070G modem (LTE-M / NB-IoT and GPS), first on a swappable mPCIe card next to the ESP32 microcontroller. This is where the first location tests happened: positions reported by the modem, checked on a satellite map.",
      hr: "Prelazak na modem SIM7070G (LTE-M / NB-IoT i GPS), isprva na zamjenjivoj mPCIe kartici uz mikrokontroler ESP32. Ovdje su nastali prvi testovi lokacije: položaji koje je javio modem, provjereni na satelitskoj karti.",
      it: "Il passaggio al modem SIM7070G (LTE-M / NB-IoT e GPS), prima su una scheda mPCIe sostituibile accanto al microcontrollore ESP32. Qui sono nati i primi test di posizione: le coordinate inviate dal modem, verificate su una mappa satellitare.",
      de: "Der Wechsel zum SIM7070G-Modem (LTE-M / NB-IoT und GPS), zunächst auf einer austauschbaren mPCIe-Karte neben dem ESP32-Mikrocontroller. Hier entstanden die ersten Standorttests: vom Modem gemeldete Positionen, geprüft auf einer Satellitenkarte."
    },
    photos: [
      { src: "img/mPCIE_VmesnaEnota.jpg",
        cap: { sl: "SIM7070G na kartici mPCIe nad ploščo z ESP32", en: "SIM7070G on an mPCIe card above the ESP32 board",
               hr: "SIM7070G na mPCIe kartici iznad pločice s ESP32", it: "SIM7070G su scheda mPCIe sopra la scheda ESP32",
               de: "SIM7070G auf einer mPCIe-Karte über der ESP32-Platine" } },
      { src: "img/TestiranjeLokacije.jpg",
        cap: { sl: "Test GPS: zaporedni položaji (rumene točke) na satelitski karti", en: "GPS test: successive positions (yellow dots) on a satellite map",
               hr: "Test GPS-a: uzastopni položaji (žute točke) na satelitskoj karti", it: "Test GPS: posizioni successive (punti gialli) su mappa satellitare",
               de: "GPS-Test: aufeinanderfolgende Positionen (gelbe Punkte) auf einer Satellitenkarte" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Prva aplikacija", en: "The first app", hr: "Prva aplikacija", it: "La prima app", de: "Die erste App" },
    text: {
      sl: "Že prva različica se je nastavljala s telefonom prek WiFi krmilnice na 192.168.4.1 – brez namestitve. Izbira jezika, pogoji uporabe, čarovnik v treh korakih, nastavitve krmljenja in dodatne telefonske številke. Ob strani še prvi SMS-ukazi. Primerjajte s sedanjo aplikacijo, ki jo lahko preizkusite na tej strani.",
      en: "Even the first version was set up with a phone over the feeder's WiFi at 192.168.4.1 – nothing to install. Language choice, terms of use, a three-step wizard, feeding settings and extra phone numbers. Alongside, the first SMS commands. Compare it with today's app, which you can try on this site.",
      hr: "Već se prva verzija postavljala mobitelom preko WiFi-ja hranilice na 192.168.4.1 – bez instalacije. Odabir jezika, uvjeti korištenja, čarobnjak u tri koraka, postavke hranjenja i dodatni brojevi telefona. Uz to prve SMS naredbe. Usporedite s današnjom aplikacijom koju možete isprobati na ovoj stranici.",
      it: "Già la prima versione si configurava con il telefono tramite il WiFi del distributore su 192.168.4.1 – senza installare nulla. Scelta della lingua, condizioni d'uso, procedura guidata in tre passi, impostazioni di alimentazione e numeri aggiuntivi. Accanto, i primi comandi SMS. Confrontala con l'app di oggi, che puoi provare su questo sito.",
      de: "Schon die erste Version wurde per Handy über das WLAN des Automaten unter 192.168.4.1 eingerichtet – ohne Installation. Sprachwahl, Nutzungsbedingungen, ein Assistent in drei Schritten, Fütterungseinstellungen und weitere Telefonnummern. Daneben die ersten SMS-Befehle. Vergleichen Sie mit der heutigen App, die Sie auf dieser Seite ausprobieren können."
    },
    photos: [
      { src: "img/StaraAplikacija1.jpg", fit: "tall",
        cap: { sl: "Začetni zaslon in izbira jezika", en: "Start screen and language choice", hr: "Početni zaslon i odabir jezika",
               it: "Schermata iniziale e scelta della lingua", de: "Startbildschirm und Sprachwahl" } },
      { src: "img/StaraAplikacija2.jpg", fit: "tall",
        cap: { sl: "Pogoji uporabe", en: "Terms of use", hr: "Uvjeti korištenja", it: "Condizioni d'uso", de: "Nutzungsbedingungen" } },
      { src: "img/StaraAplikacija3.jpg", fit: "tall",
        cap: { sl: "Čarovnik, 1. korak: krmljenje", en: "Wizard, step 1: feeding", hr: "Čarobnjak, 1. korak: hranjenje",
               it: "Procedura guidata, passo 1: alimentazione", de: "Assistent, Schritt 1: Fütterung" } },
      { src: "img/StaraAplikacija4.jpg", fit: "tall",
        cap: { sl: "Nastavitve krmilnika", en: "Feeder settings", hr: "Postavke hranilice",
               it: "Impostazioni del distributore", de: "Einstellungen des Automaten" } },
      { src: "img/StaraAplikacija5.jpg", fit: "tall",
        cap: { sl: "Dodatne telefonske številke", en: "Extra phone numbers", hr: "Dodatni brojevi telefona",
               it: "Numeri di telefono aggiuntivi", de: "Weitere Telefonnummern" } },
      { src: "img/StaraAplikacijaSMS.jpg", fit: "tall",
        cap: { sl: "Prvi SMS-ukazi", en: "The first SMS commands", hr: "Prve SMS naredbe",
               it: "I primi comandi SMS", de: "Die ersten SMS-Befehle" } }
    ]
  },

  {
    cat: "zgodovina",
    title: { sl: "Prva generacija", en: "First generation", hr: "Prva generacija",
             it: "Prima generazione", de: "Erste Generation" },
    text: {
      sl: "Prva serija tiskanin: krmiljenje motorja, priključek za baterijo in modul SIM800L za SMS. Baterija je bila razdeljena na dva ločena paketa v 3D-tiskanih ohišjih.",
      en: "The first batch of boards: motor control, a battery connector and a SIM800L module for SMS. The battery was split into two separate packs in 3D-printed housings.",
      hr: "Prva serija pločica: upravljanje motorom, priključak za bateriju i modul SIM800L za SMS. Baterija je bila podijeljena u dva odvojena paketa u 3D-ispisanim kućištima.",
      it: "Il primo lotto di schede: controllo del motore, connettore batteria e modulo SIM800L per gli SMS. La batteria era divisa in due pacchi separati in custodie stampate in 3D.",
      de: "Die erste Serie von Platinen: Motorsteuerung, Akkuanschluss und ein SIM800L-Modul für SMS. Der Akku war auf zwei getrennte Packs in 3D-gedruckten Gehäusen aufgeteilt."
    },
    photos: [
      { src: "img/StaraTiskaninaSIM800L.jpg",
        cap: { sl: "Prve tiskanine z modulom SIM800L", en: "The first boards with the SIM800L module",
               hr: "Prve pločice s modulom SIM800L", it: "Le prime schede con il modulo SIM800L",
               de: "Die ersten Platinen mit dem SIM800L-Modul" } },
      { src: "img/StaraDvaBaterijaksPaketa.jpg",
        cap: { sl: "Stara baterija: dva paketa v 3D-tiskanih ohišjih", en: "The old battery: two packs in 3D-printed housings",
               hr: "Stara baterija: dva paketa u 3D-ispisanim kućištima", it: "La vecchia batteria: due pacchi in custodie stampate in 3D",
               de: "Der alte Akku: zwei Packs in 3D-gedruckten Gehäusen" } }
    ]
  }

];
