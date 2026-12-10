1. Concept și Obiectiv

- Produs: Modul de generare de conținut spontan din public (UGC – User-Generated Content), inspirat ca mecanică din BeReal (dar poziționat sub branding propriu, ex. Festival Pulse), gândit pentru festivaluri și concerte (caz de referință: Nibiru / Beach, Please!).
- Integrare: Funcționalitate integrabilă ușor în aplicația existentă a festivalului (backend dedicat + integrare minimă în UI-ul existent), astfel încât participanții să nu instaleze o aplicație separată.
- Scop dublu:
  - Pentru utilizatori: Experiență gamificată tip campanie/tombolă cu premii + un timeline personal al momentelor de la festival, ușor de distribuit pe Instagram/TikTok.
  - Pentru organizatori și artiști: Flux constant de clipuri autentice din perspective multiple ale publicului (material de marketing, aftermovie, promovare pentru ziua următoare sau videoclipuri muzicale), plus date de tip analytics/heatmap (unde și când folosesc participanții telefonul, zone populare vs. zone moarte, cozi, performanța standurilor de sponsori).

2. Fluxul Utilizatorului (User Flow)
1. Opt-in bazat pe locație / check-in: La intrarea în festival (verificată prin geolocalizare sau check-in în aplicație), utilizatorul primește o invitație de a se înscrie în campanie/tombolă. Doar cei înscriși și prezenți fizic primesc notificări.
1. Notificare sincronizată: Utilizatorul primește o notificare push (ideal Live Notification, cu prioritate mare și vibrație) care îl invită să filmeze pe loc. Notificarea are o fereastră de expirare (ex. 10–30 minute sau max. 1 oră) pentru a păstra spontaneitatea și a nu deranja utilizatorii noaptea târziu.
1. Captură video:
   - Durată: Maxim 10 secunde (opțional dual-camera, stil BeReal).
   - Compresie: ~720p (~2–3 MB/clip) pentru a limita consumul de date și stocare.
1. Upload asincron: Clipul se salvează local pe dispozitiv și se încarcă automat pe server atunci când conexiunea permite, fără a bloca rețeaua la upload simultan.
1. Recompensare (Tombolă / Campanie): Participanții care filmează la timp intră în tragerea la sorți (sau selecția de finaliști). Premiile pot fi oferite chiar a doua zi de festival (ex. token-uri în aplicație pentru băuturi, merch semnat, bilete, întâlnire cu artistul, apariție în clipul oficial, premii de la sponsori).

1. Distribuția Notificărilor și Sincronizarea cu Scena

- Scara de referință: O zi aglomerată de festival tip Nibiru (~20.000–90.000 participanți; estimare de lucru pe ~50.000 de utilizatori înscriși).
- Tipuri de triggere:
  - Momente cheie (1–2 ori pe seară): Sincronizate cu momente de vârf ale headlinerilor (ex. înainte de un refren important pe Main Stage / Secondary Stage) sau inițiate împreună cu un artist partener pentru a genera tracțiune.
  - Momente aleatorii: Distribuite pe tot parcursul serii (urmând curba de aglomerație – clopotul lui Gauss), pentru a acoperi și începutul, și finalul festivalului, precum și zonele din afara scenei.
- Trimitere pe loturi (Batching):
  - Notificările nu se trimit la toți utilizatorii deodată (previne căderea serverului și evită blocarea vizibilității la scenă cu mii de telefoane ridicate simultan).
  - Obiectiv: acoperire cât mai bună a evenimentului, cu distribuție echitabilă (fiecare utilizator înscris primește cel puțin o notificare pe seară). Formulele exacte de batching rămân de stabilit ulterior.
- Sincronizare cu backstage-ul și mecanism de Buffer:
  - Sursa trigger-ului: Fie prin standardul SMPTE Timecode (unde producția folosește playback rig – Ableton, QLab), fie printr-un panou de admin cu buton manual operat din backstage pe baza desfășurătorului.
  - Livrare cu Buffer: Comanda se trimite din server în avans (cu câteva zeci de secunde sau 1–2 minute înainte de momentul țintă, ex. la începutul piesei), conținând timestamp-ul exact la care aplicația trebuie să afișeze notificarea local. Astfel, notificarea apare sincronizat pe telefoane chiar și cu latență de rețea.

4. Procesare și Livrare Conținut (Backend)

- Filtrare AI automată: Un filtru AI elimină automat clipurile inutilizabile (junk – negre, foarte mișcate, inadecvate), astfel încât echipa de marketing să nu sorteze manual mii de fișiere.
- Aliniere pe metadate: Clipurile valide sunt grupate și aliniate automat pe baza timestamp-ului din metadate, oferind editorilor video materiale gata ordonate pe momente ale concertului.
- Colaj promoțional (opțional): Un singur colaj generat la final de zi/festival (ex. cu 5–10 finaliști + artistul implicat), utilizabil ca material de promovare pentru a doua zi.

5. Cerințe pentru Demo-ul de Hackathon

- Prototip funcțional:
  - Aplicație mobilă (standalone pentru demo, prezentată ca modul integrabil) + panou de control/master (laptop/server).
  - Demonstrația buffer-ului: Trigger trimis din master care ajunge cu întârzieri simulate diferite pe 3 telefoane, dar afișează notificarea sincronizat la exact aceeași secundă.
  - Simularea distribuției pe loturi (ex. 30.000 de înscriși) și a upload-ului asincron.
- Material de prezentare: Un scurt video/infografic (eventual generat cu AI) care arată vizual cum funcționează experiența într-un festival real și rezultatul final pentru organizatori.
