# Wiarygodność symulacji po etapie 3C

## Odtworzenie pomiarów

Główna próba po poprawkach używa 192 seedów mapy od `830500` dla stacji pomp v2 i 72 od `940500` dla kontroli syntetycznych. Potwierdzenie używa odpowiednio 96 od `860500` i 48 od `950500`. Próby pilotażowe i odtworzenia użyte do znalezienia usterek korzystały z innych zakresów. W obrębie porównania warianty mają wspólne seedy mapy, RNG walki i decyzji bota. Kolejne losowania mogą się rozjechać po pierwszej zmianie komendy.

```sh
node scripts/verify-simulation.mjs --output reports/quality-3c/main
node scripts/verify-simulation.mjs --runs 96 --stress-runs 48 --audit-runs 16 \
  --seed 860500 --stress-seed 950500 --output reports/quality-3c/confirmation
```

Skrypt zapisuje `quality.json` z wersją schematu, liczebnościami, odsetkami, przedziałami Wilsona 95%, pokryciem diagnostyki i limitami. `summary.json` zawiera kwartyle, skrajne wyniki, pary seedów, spotkania, skład talii i przypadki do odtworzenia. `runs.jsonl` zachowuje wszystkie wyniki, a `reward-decisions.jsonl` zawiera wyceny pominiętych nagród. Raport oddziela kompletne wyprawy od anomalii technicznych. Zdiagnozowany błąd decyzji pozostaje w statystyce wyników poprawnych technicznie. Pełne wyniki etapów potwierdzenia i diagnostyki użytej do znalezienia błędów są lokalne. [Raport główny](../reports/quality-3c/main/summary.json) · [Potwierdzenie](../reports/quality-3c/confirmation/summary.json) · [Skrót maszynowy](../reports/quality-3c/main/quality.json)

Pomiary obejmują 2808 i 1744 pełne uruchomienia runnera w odpowiednio 10,3 s i 6,6 s na Node 22.22.3. Czasy skryptu obejmują audyt, kontynuacje, odtworzenia i utworzenie raportu przed zapisem końcowych plików. Pilotaż 96 zwykłych wypraw przed poprawkami trwał 0,41 s. Audyt ma limit 384 stanów na fragment tury. Flagi ograniczają liczbę seedów, a domyślne próby próbkowania dobierania mają po 12 permutacji. Kontynuacje mają najwyżej sześć migawek na kategorię i trzy realizacje RNG na migawkę.

## Walka

Niezależna diagnostyka sprawdza legalne komendy i fazę wrogów do początku następnego dobierania. Przerywa sprawdzanie gałęzi na losowym dobraniu, zmianie fazy lub nieujawnionym wyniku przywołania. Sufiks po ujawnieniu może stanowić nowy fragment. Pominięta wygrana staje się jednoznacznym błędem, gdy alternatywa zachowuje co najmniej tyle samo PŻ. Błąd utraty zdrowia wymaga wyniku końcowego o wyższym PŻ przy równoważnym stanie dalszej walki lub przy tym samym zwycięstwie. Osobno szukamy świadków z tą samą kartą i innym celem, z tymi samymi kartami w innej kolejności oraz obrony, którą da się usunąć bez zmiany mierzonego wyniku. Te reguły wyznaczają dolne oszacowanie. Porównanie pomija część zależności przyszłych tur.

Przed poprawką odtworzenia wykazały dwa mechanizmy pogarszające wynik tuż przed zwycięstwem. Bezpośrednie dobicie było karane za efekt bohatera, który znika wraz z walką, a gwarantowana śmierć ostatniego wroga od trucizny otrzymywała karę za możliwość zmiany jego zamiaru. Regresje w odtworzeniu kończą się teraz przy 40 zamiast 39 PŻ oraz 46 zamiast 43 PŻ. Trzeci test chroni wycenę zestawu zakupów przed zależnością od kolejności listy ofert.

Po poprawkach w podstawowym profilu `planner/competent` sprawdzono 927 z 1007 fragmentów z 40 wypraw. Dla 898 fragmentów wyczerpano wszystkie gałęzie i zweryfikowano rzeczywisty ciąg bez przerwania. W 80 fragmentach faktyczny przebieg zależał od zmiany fazy lub przywołania. Nie wykryto błędu jednoznacznego, zbędnej obrony ani świadków błędnego celu lub kolejności w sprawdzonych fragmentach. W porównaniu `greedy/competent` wykryto błędy w 31/40 wyprawach i 42/914 zweryfikowanych fragmentach, w tym 17 możliwych do uniknięcia zgonów i 25 nieuzasadnionych różnic PŻ. Planer produkcyjnego profilu podstawowego osiągnął limit w 0/13 635 decyzji na dwóch zbiorach. Figurujące obok pokrycie audytu dotyczy innego mianownika.

Talia startowa z dobieraniem i próby siedmiokartowe dały 60 celowanych migawek. Każdą porównano po dwóch pierwszych komendach przy tych samych 12 permutacjach zakrytej puli. Kolejne decyzje na każdej gałęzi korzystają z nowych jawnych obserwacji. Rozkład wygranej, przeżycia lub porażki w bieżącym fragmencie różnił się w 1/60 par migawek. W zebranych próbach dominowały stany przeżywalne. To analiza warunkowa na istniejącym podziale kart między stosy, z ograniczoną liczbą permutacji i bez oceny całej przyszłej walki. Porażka po danym losowaniu nie jest kryterium błędu.

## Talie, złoto i trasy

| Wariant produkcyjny, 192 próby | Wygrane | PŻ przed finałem, % maks. | Końcowe PŻ | Końcowa talia | Utrata PŻ w walce | Tury zakończone komendą | Wydane / pozostałe złoto |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `competent` | 192 | 99,37 | 10,13 | 5,00 | 46,72 | 18,80 | 23,97 / 52,86 |
| `legacy` poza walką | 188 | 98,07 | 16,23 | 7,70 | 37,33 | 18,77 | 33,47 / 42,26 |
| Częstsze przyjęcie darmowej karty | 188 | 99,36 | 10,66 | 5,67 | 45,82 | 17,52 | 25,98 / 50,40 |
| Pomijanie darmowych kart | 192 | 99,29 | 10,33 | 5,00 | 44,95 | 18,73 | 23,46 / 53,23 |
| Oszczędzanie u handlarza | 178 | 98,42 | 6,53 | 5,00 | 50,27 | 18,73 | 3,42 / 71,29 |
| Chętniejsze zakupy u handlarza | 192 | 99,44 | 18,70 | 5,03 | 37,15 | 18,68 | 41,40 / 35,61 |
| Eksploracja dostępnych odnóg przed finałem | 192 | 99,24 | 21,22 | 5,01 | 44,58 | 22,76 | 45,85 / 64,53 |

Wartości w kolumnach poza wygranymi to średnie na wyprawę z porażkami. Odsetek PŻ przed finałem obejmuje wyprawy, które do niego dotarły. Utrata PŻ sumuje spadki zdrowia w walce przed późniejszym leczeniem. Częstsze przyjmowanie dopuszcza najlepszą dostępną darmową kartę po rezygnacji `competent`, gdy jej ocena wynosi przynajmniej −2. Pomijanie darmowych kart zachowuje decyzje o płatnych kartach i usuwaniu. Wariant kupujący rezygnuje z kary za wydanie złota przy korzystnej ofercie i zachowuje rzeczywistą cenę oraz ograniczenie budżetu. Zmiany stanu spowodowane tą jedną interwencją wpływają na późniejsze decyzje i losowania.

- **Talie.** Przy naborze pięciu kart początkowych do ręki sześciokartowa talia ma szansę 5/6 na dobranie konkretnej pojedynczej karty. W podstawowym profilu 658/700 najlepszych pominiętych kart miało ujemny przyrost jeszcze przed progiem akceptacji. W 694/700 największy ujemny składnik dotyczył ofensywy, a w 6/700 elastyczności. Częstszy nabór skracał walki, a w próbie potwierdzającej wygrał 96/96 przy wyniku 188/192 w głównej. Przymus pomijania darmowych kart dał komplet zwycięstw i zbliżony wynik PŻ w obu próbach. Kontynuacje pojedynczych spornych nagród z 18 par realizacji RNG w każdej próbie dały po obu decyzjach komplet zwycięstw oraz przeciwne kierunki różnicy średnich PŻ między próbami.
- **Rozmiar i skład.** W próbie przypiętych przez `fixedDeckSize` talii rozmiary 3–7 wygrały odpowiednio 69, 71, 72, 72 i 68 razy na 72 próby. W kontrolowanej rodzinie z tym samym rdzeniem trzy karty wygrały 53/72, pięć 70/72, a dwa zestawy siedmiu kart 70/72 i 71/72. Siedem z kartami `double` i `safe` dało średnio 16,99 PŻ na końcu przy 14,76 dla rdzenia pięciu i 12,64 dla drugiej talii siedmiokartowej. Ponowne zagrania tej samej kopii w walce częściej stanowiły część wszystkich zagrań przy trzech kartach (1302/2312) niż przy siedmiu (849/2359). To efekt mechanizmu dobierania, bez dowodu na dominację najmniejszej talii. Raport mierzy dostępność opłacalnej energetycznie ofensywy, obrony przy zapowiedzianym ataku i leczenia przy brakujących PŻ. Są to wskaźniki dostępności kategorii, a nie trafności konkretnego zagrania.
- **Ekonomia.** Na 446 wizytach widoczny początkowy asortyment stacji pomp powtarzał sześć pozycji. Z 2676 ofert liczonych raz na wizytę 2468 było choć raz dostępnych do kupienia, 1044 miało dodatnią ocenę korzyści przed ceną, a 427 także po uwzględnieniu ceny. W sklepie kupiono 330 takich pozycji. Chętniejsze zakupy poprawiły średni końcowy wynik PŻ o 8,57 i 8,35 w dwóch próbach, a ograniczenie zakupów pozostawiło 14 i 4 porażki. Na ekranie zwycięstwa złoto nie ma dalszego zastosowania. Same ceny i powtarzalność ograniczają liczbę transakcji, a obserwowany wynik wariantu kupującego wskazuje również koszt wyceny rezerwy przez bota. W wąskim sprawdzeniu nie wykryto zdominowanej decyzji `competent` w 7317 komendach poza walką. Historyczne `legacy` otwierało płatne oferty bez poprawy statystyk 469 razy w obu seriach.
- **Eksploracja.** Przy 1113 obserwowanych odnogach od trasy głównej w pierwszej próbie oba domyślne przebiegi `competent` i `legacy` miały identyczny zbiór odwiedzonych komnat na 192/192 seedach. Na 294/1113 odnogach najbliższe niezużyte stałe źródło leczenia było dalej niż dwa ruchy. Kontrolowana eksploracja odkryła wszystkie komnaty w 147/192 wyprawach, zachowała 192 zwycięstwa i dołożyła średnio około 4 zakończone tury. W syntetycznej, rozgałęzionej mapie sprawdzenie wszystkich odnóg obniżyło wynik z 59/72 do 29/72, a przy starcie z 11 PŻ i bez złota z 33/72 do 5/72. W celowanej migawce bot przy 5 PŻ przeszedł trzy kafelki po znane leczenie i odzyskał 12 PŻ, a przy 40 PŻ wybrał wejście do bossa. Przy znanej pułapce i 5 PŻ z 8 sztukami złota kupił bezpieczne przejście. Przy braku środków przejście kosztowało 4 PŻ zgodnie z ochroną silnika przed śmiercią od tej pułapki.

## Ponowny wynik prepare

```sh
mkdir -p reports/quality-3c
cat > reports/quality-3c/prepare-competent.settings.json <<'JSON'
{"trainRuns":336,"holdoutRuns":336,"deckRuns":336,"maxIterations":1,"validationSeeds":96,"trainSeed":975000,"holdoutSeed":985000,"combatPolicy":"planner","expeditionPolicy":"competent"}
JSON
npm run adventure:prepare -- adventures/sluice-below.json \
  --settings reports/quality-3c/prepare-competent.settings.json \
  --output reports/quality-3c/prepare-competent
```

Powtórzenie z dotychczasową rotacją usuwa z pliku ustawień pola `combatPolicy` i `expeditionPolicy` oraz używa katalogu `prepare-default`. Jedna iteracja ocenia konfigurację neutralną, a pozostałe cele i progi pochodzą z ustawień domyślnych. Po 2352 próbach na profil otrzymano `FAIL` w obu przebiegach. Przy `planner/competent` holdout dał 288/288 wygranych (Wilson 95% 98,68–100%), a przy domyślnej mieszance 175/288 (55,02–66,23%). Historyczne przekroczenie limitu rozpiętości talii nie powtórzyło się. Rozpiętość wyniosła 5,06 i 6,55 pkt proc. przy progu 25. Przed poprawką planera większa próba rotacji na innym zbiorze miała 54,86% i status PASS. Zarówno skład polityk, jak i próbka mają znaczenie przy granicy 60%. W większym teście `planner/competent` wybierał start `mechanic` dla rozmiarów 3 i 7 oraz `keeper` dla 4–6. Sam benchmark `prepare` miesza rozmiar ze zmianą zawartości i wyboru talii startowej. [Raport z aktualnymi politykami](../reports/quality-3c/prepare-competent/balance-report.json) · [Raport z domyślną rotacją](../reports/quality-3c/prepare-default/balance-report.json)

## Wnioski dla Balance Lab

Dwa niezależne komplety zwycięstw i 288/288 w osobnym holdoucie pokazują, że bieżąca wyprawa nasyca wygrywalność tego kompetentnego profilu. Wynik głównej ścieżki nadal odróżnia polityki za pomocą PŻ na końcu, użycia kart, obrażeń i kosztu eksploracji. Brak danych z prób ludzkich ogranicza wnioski o odczuwanej trudności. Przedziały Wilsona opisują udział zwycięstw w grupach seedów. Porównania wariantów wykorzystują pary seedów i pokazują liczbę rozbieżnych wyników oraz rozkłady różnic.

Dostępne dane i odtworzenia wystarczają do rozpoczęcia budowy Balance Lab jako narzędzia pomiarowego. Wyniki powinny pokazywać konfigurację i politykę, pełne rozkłady, liczbę anomalii oraz jawne mianowniki pokrycia. Obszary o mniejszej weryfikowalności to planowanie po zakrytym dobraniu, nieogłoszone zmiany faz i oszacowanie nieznanej odnogi. Wartość zachowania złota i ocena dodatkowej karty pozostają heurystykami z mierzalną wrażliwością na skład talii, zdrowie i trasę.
