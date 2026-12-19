# Balance Lab

Uruchom w katalogu projektu:

```sh
npm run balance-lab
```

Otwórz [http://127.0.0.1:4174](http://127.0.0.1:4174). Pasek u góry pozwala wybrać wyprawę i plik raportu. W raportach jakości wybierz także serię. Przycisk **Odśwież** ponownie odczytuje katalog i aktualnie wybrany raport.

## Eksperymenty

Wybierz **Eksperymenty**, wyprawę, strategię i polityki bota. Wpisz liczbę symulacji na wariant i początkowy seed albo użyj **Losuj seedy**, aby wylosować początek nowego zakresu. Przy zaznaczonym porównaniu obie konfiguracje używają tych samych trójek seedów mapy, walki i bota. Po kliknięciu **Uruchom eksperyment** panel pokazuje wykonane symulacje i czas. **Otwórz raport** przenosi do przeglądu, skąd dostępne są karty, walka, ekonomia, eksploracja i jakość botów.

| Sekcja | Parametry |
| --- | --- |
| Ekonomia | Mnożniki złota z nagród i cen sklepu, początkowe złoto, koszt leczenia, koszt usunięcia karty w sklepie i po walce. |
| Bohater | Początkowe maksymalne PŻ, bazowa energia, dobór na turę i osobny dobór pierwszej ręki, gdy wyprawa go definiuje. |
| Przeciwnicy | Osobne mnożniki PŻ i zamiarów ataku zwykłych wrogów i bossa. Mnożnik PŻ skaluje też próg fazy. |
| Pozostałe | Mnożnik leczenia bohatera z kart, źródeł na mapie i ofert. |
| Ulepszenia kart | Włączenie ofert, limit na kopię, odstęp w zwycięstwach i mnożnik ceny. |

Wartości domyślne pochodzą z aktywnej konfiguracji. Współczynniki mają zakres 0,25–3 i krok 0,05. Przeliczone dodatnie kwoty, PŻ i zamiary ataku są zaokrąglane do liczb całkowitych z minimum 1. Jeżeli zmienisz indywidualny koszt usługi, zastąpi on cenę wyznaczoną przez mnożnik sklepu. Mnożniki przeciwników działają przed premiami zagrożenia i efektami fabularnymi. Parametry obowiązują tylko w konfiguracji eksperymentu.

Jednocześnie działa jedno zadanie na serwer. Limit wynosi 512 wypraw na wariant. Przycisk **Anuluj** zatrzymuje zadanie pomiędzy wyprawami. Anulowany raport może zawierać wyniki już wykonanych wypraw. Gdy proces Vite zostanie zamknięty w trakcie, zapis rozpoczęcia jest widoczny po restarcie jako przerwany. Średnie i wygrywalność w porównaniu korzystają z par ukończonych po obu stronach, a PŻ przed bossem z par, w których oba boty dotarły do finału. Anomalie są liczone ze wszystkich uruchomień.

Każde zadanie zapisuje `reports/experiments/<id>/summary.json` z datą, statusem, zmienionymi parametrami, efektywną konfiguracją, politykami, seedami i agregatami. Jeśli wybrano porównanie, zapis obejmuje także konfigurację bazową. Do histogramów i tabel panel korzysta z gotowych agregatów. Nie powstają pełne dzienniki komend. Raporty eksperymentów są ignorowane przez Git. Data starszego raportu zastępczo pochodzi z czasu modyfikacji pliku.

## Historia i porównania

Zakładka **Historia** pokazuje lokalne eksperymenty, w tym anulowane i przerwane. Możesz wyszukiwać po nazwie, notatce, wyprawie, strategii lub parametrze, filtrować po statusie i wersji wyprawy oraz zmieniać kolejność listy. **Użyj konfiguracji** wypełnia formularz do edycji. **Ponów na tych samych seedach** uruchamia zapisane warianty i zapisuje osobny raport z odnośnikiem do źródła. Powtórzenie używa aktualnie uruchomionego silnika i zapisanej konfiguracji. W starszych raportach 4B bez jawnej listy seedów powtórzenie korzysta z zapisanego początku zakresu i generatora scenariuszy.

Wybierz od dwóch do pięciu wpisów, kliknij **Porównaj wybrane** i wskaż punkt odniesienia. Tabela dotyczy serii eksperymentalnych. Wygrywalność i odsetek osiągnięcia limitu planera mają różnice w punktach procentowych. Dla pozostałych średnich panel pokazuje też zmianę względną, gdy wartość odniesienia jest niezerowa. Liczebność przy każdej mierze wskazuje jej próbę. Rozkłady używają wspólnych przedziałów i pokazują procent próby w każdym przedziale.

Porównanie zgodności obejmuje wyprawę, wersję, zapisane reguły silnika, strategię, polityki, seedy, liczebności i parametry. Pary łączone są według identyfikatora wyprawy oraz pełnej trójki seedów mapy, walki i bota. Zduplikowane klucze omijamy. Do porównania wyników i różnic trafiają pary zakończone po obu stronach zwycięstwem lub porażką. Miara PŻ przed bossem wymaga dotarcia do finału po obu stronach, a sparowana długość walk jest średnią na wyprawę. Wyniki opisują porównane konfiguracje. Wpływ pojedynczej zmiany wymaga kontrolowanego eksperymentu.

Raporty 4B pozostają dostępne do porównania zbiorczego. Nowe próby zapisują w `experimentTrials` kompaktowy wynik wyprawy z seedami i metrykami, potrzebny do parowania i wspólnych histogramów. Pełny JSON można pobrać z historii. CSV zawiera miary, liczebności i różnice. Krótki Markdown zawiera parametry, najważniejsze wyniki, zgodność seedów i ograniczenia. Panel generuje go lokalnie i pozwala także skopiować go do schowka.

## Efekty i dostępność kart

- Zakładka **Walka** pokazuje liczbę wystąpień efektu i faktyczne zmiany rozliczone przez silnik. Trafienia i Trucizna podają utracone PŻ, Regeneracja podaje odzyskane PŻ, a nałożenie statusu mierzy przyrost jego siły. Kolejne trafienia i oddzielne cele zwiększają licznik. Pochłonięte obrażenia mają własną kolumnę.
- Wyniki spotkań obejmują skład grupy oraz przekrój według najwyższego poziomu w grupie początkowej. Posiłki bossa są częścią jego walki. W przekroju widać wygrane, średnią utratę PŻ i średnią długość walki.
- **Karty i talie** podaje liczbę pojawień kopii karty w ręce, liczbę pojawień z legalnym zagraniem przy dostępnej energii i zagrany odsetek obu mianowników. Ponowne dobranie zagranej kopii liczy się jako kolejne pojawienie. Wybór celu i kolejne decyzje w tej samej ręce nie zwiększają mianownika. Zmiana energii może sprawić, że obecna kopia stanie się grywalna.
- Szczegółowy JSON zawiera również obronę, leczenie, dobranie, niszczenie obrony i oczyszczenie na użycie karty, nałożenia statusów oraz odsetek pominiętych darmowych nagród. Obrażenia Trucizny i leczenie Regeneracji przypisane są do efektu bojowego, ponieważ kilka zagrań może zasilić ten sam status.

### Analiza ulepszeń

Zakładka **Karty i talie** pokazuje zwycięstwa objęte harmonogramem, wyświetlone oferty, oferty w budżecie, zatwierdzenia i wydane złoto. Limit zero pozwala porównać ten sam harmonogram bez ofert. Przekroje obejmują definicję ulepszanej karty, rodzaj ulepszenia, liczbę ulepszeń na końcowych kopiach i średni udział wszystkich ulepszeń wyprawy przypadający na najczęściej ulepszaną kopię. Zagrania i pojawienia w ręce rozpoznają wariant kopii według definicji i kolejności ulepszeń. Popularność wariantu zależy od konfiguracji, dostępnych ofert, stanu talii i decyzji bota.

Lokalne porównanie czterech limitów i dwóch polityk rozkładu można uruchomić przez `node scripts/compare-upgrades.mjs --runs 32 --seed 830500`. Próby parują seedy. Polityka koncentracji preferuje kopie z większą liczbą istniejących ulepszeń spośród opcji z dodatnią oceną. Druga polityka preferuje kopie o najniższym poziomie. Cena i kolejność ofert pozostają zgodne dla obu polityk.

## Rozgrywki i odtwarzanie

Wybierz raport na górnym pasku i przejdź do **Rozgrywek**. Lista obsługuje filtrowanie po seedzie, strategii i wyniku oraz sortowanie m.in. po końcowym zdrowiu, turach, rozmiarze talii i najkrótszej walce. Raporty 3C z `runs.jsonl` pokazują wyniki według grup. Zapisany świadek 3C otwiera oryginalny fragment, jeżeli wskazany plik jest dostępny. Wyniki 3C bez pliku komend pozostają do wglądu. Konfiguracje tych eksperymentów mogły zawierać dodatkowe interwencje w decyzje bota, dlatego panel rekonstruuje wyprawy z zapisanych konfiguracji Balance Lab.

Kliknij **Zrekonstruuj**, aby uruchomić jedną wyprawę z zapisaną konfiguracją, politykami i trójką seedów. Silnik 5B używa reguł v3, a nowa wyprawa „Gdy stanęły pompy” ma konfigurację v4. Pełne zapisy 5A sprzed ulepszeń z regułami v2 nadal przechodzą weryfikację każdej komendy. Rekonstrukcja z raportu wymaga zgodności bieżącej wersji reguł i polityki. Wynik przy nieznanej wersji reguł otrzymuje adnotację o braku zgodności wersji. Rekonstrukcja porównuje wynik, metryki jednostkowe i długości poszczególnych walk. Zgodność miar nie potwierdza historycznej kolejności komend. Gdy raport zachował tylko zestaw seedów, panel oznacza rekonstrukcję jako niezweryfikowaną względem raportu.

We właściwej grze wybierz **Menu gry → Rejestruj przebieg do odświeżenia**, rozegraj wybrany fragment i kliknij **Pobierz przebieg**. W Balance Lab wybierz plik w zakładce **Rozgrywki**. Import działa lokalnie i obsługuje pełny JSON zapisu komend do 5 MiB oraz 3000 kroków. Odtwarzanie weryfikuje wersje, stan początkowy i sumę po każdym kroku. W przypadku rozbieżności wskazuje pierwszy krok. Skrócone ślady JSONL służą do raportowania zdarzeń i nie zawierają sum pełnych stanów.

Pozycja suwaka oznacza liczbę wykonanych komend. Możesz przewijać do następnej walki lub wydarzenia oraz wybierać kroki na osi czasu i wykresie PŻ. **Analizuj decyzję** dotyczy następnej zapisanej komendy z bieżącego stanu. Panel prezentuje ponownie obliczoną rekomendację, dostępne plany i składniki oceny, rezultat zapisanej komendy oraz wynik niezależnego audytu. Przy decyzjach gracza używa kompetentnego profilu jako punktu odniesienia. Polityki zachłanne i losowe mają ograniczone uzasadnienia. Audyt może zatrzymać się na zakrytym dobraniu, zmianie fazy, przywołaniu lub limicie stanów.

Worker przeglądarkowy weryfikuje komendy raz i przechowuje migawki oraz obserwacje w pamięci. Przewijanie odczytuje gotową klatkę. Uruchomienie analizy i rekonstrukcji jest osobną czynnością. Pełne przebiegi nie są zapisywane automatycznie, a analiza nie zmienia zapisu gry. Zarchiwizowane pliki diagnostyczne mogą zaczynać się od migawki, więc nie obejmują całej wyprawy ani wcześniejszej pamięci bota.

## Źródła

| Plik | Zakres |
| --- | --- |
| `summary.json` w formacie 3C, wersja 1 | Agregaty według serii, rozkłady kwartylowe, audyt, eksperymenty parowane i metadane. |
| `runs.jsonl` obok `summary.json` | Opcjonalne wyniki jednostkowe. Zasilają histogramy, zestawienia kart i misji, przyczyny porażek, przykładowe trasy oraz powtórzenia ruchów. |
| `experiments/<id>/summary.json` | Wyniki z interfejsu. Format grup jest zgodny z 3C. Plik zawiera też metadane zadania i obliczone szczegóły. |
| `balance-report.json` | Kryteria i wynik balansu, osobne statystyki strategii, główny holdout bez profilu losowego i benchmark talii startowych. |
| `balance-details.json` obok `balance-report.json` | Opcjonalne statystyki szczegółowe głównego holdoutu, m.in. zagrania kart, zakupy, przyczyny porażek i misje. |

Serwer wyszukuje pliki raportów rekursywnie w `reports/`. Zmienna `BALANCE_LAB_REPORTS` pozwala wskazać inny lokalny katalog. Indeks `quality.json` to skrót tego samego eksperymentu, którego pełne dane panel czyta z `summary.json`. Jeśli dostępny jest tylko historyczny raport balansu, można wygenerować małą serię z rozkładami:

```sh
node scripts/verify-simulation.mjs --runs 12 --stress-runs 6 --audit-runs 4 --output reports/quality-3c/lab-check
```

Raport powstanie w katalogu ignorowanym przez Git. Materiał główny i scenariusze syntetyczne mają osobne grupy. Odsetek zwycięstw i przedział Wilsona w 3C dotyczą ukończonych wypraw danej serii. Mianowniki audytu odnoszą się do fragmentów walki lub decyzji planera. Porównania parowane pochodzą z gotowego raportu i pokazują ukończone pary oraz kierunek różnicy PŻ. `FAIL` kryteriów balansu i wynik techniczny mają osobne oznaczenia.

## Brakujące dane

- Historyczny `prepare` nie zapisuje rozkładów wyników pojedynczych wypraw, czasu wykonania, końcowego zdrowia ani końcowego rozmiaru talii. Gdy brakuje logu 3C, dalej dostępne są zapisane kwartyle.
- Raporty nie przechowują pełnej sekwencji ruchów dla każdej wyprawy. Balance Lab pokazuje kolejność pierwszych odwiedzin i istniejące porównania zbiorów odwiedzonych miejsc.
- Ocena atrakcyjności oferty jest dostępna dla serii z odpowiednią instrumentacją. Raport ma liczbę różnych asortymentów zaobserwowanych w danej wyprawie. Do analizy rotacji pomiędzy seedami i konkretnych grup ofert potrzebne są zapisy asortymentów per wizyta.
- Odsetek zagrań przy dostępności pokazuje wybory bota dla konkretnej talii i starć. Ocena wpływu samej karty wymaga kontrolowanych wariantów. Wyniki botów opisują skuteczność polityk. Ocena trudności i aktywnego czasu graczy wymaga prób ludzkich.
- Audyt fragmentów obejmuje wybrane wyprawy i zatrzymuje się na granicach opisanych w metodzie 3C. [Metoda audytu](SIMULATION_QUALITY.md)

## Architektura i weryfikacja

Balance Lab ma osobny punkt wejścia React i konfigurację Vite z lokalnym API. Serwer odczytuje raporty i waliduje zadania. Worker Node wykonuje je przez istniejące `scenarios` i `run` oraz współdzielone agregaty. W trakcie pracy panel odpytuje serwer o stan, a zapis wyników jest zastępowany atomowo. Produkcyjny build gry korzysta z jej własnego punktu wejścia.

```sh
npm run build
npm test
npm run test:e2e
BALANCE_LAB_VISUAL_CHECK=1 npm run test:e2e -- tests/balance-lab.spec.ts --output=test-results/balance-lab-visual
```

Ostatnie polecenie sprawdza istniejące raporty `quality-3c/main` i `quality-3c/prepare-default` oraz zapisuje zrzuty 1280, 1440 i 1920 px. Testy `lab-experiment.spec.ts` uruchamiają krótkie rzeczywiste próby, sprawdzają anulowanie i ponowny odczyt. Zbiorcza analiza prób ludzkich i automatyczna optymalizacja pozostają w planie dalszego rozwoju.
