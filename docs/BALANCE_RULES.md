# Balans

## Polecenia

```sh
npm run adventure:simulate -- adventures/sluice-below.json 1000
npm run adventure:prepare -- adventures/sluice-below.json
npm run adventure:report
```

`adventure:prepare` waliduje przygodę, symuluje, kalibruje na pierwszym zbiorze seedów, a potem sprawdza wybraną konfigurację na odrębnych seedach. Zapisuje raport zbiorczy w reports/sluice-below/balance-report.json, szczegóły w reports/sluice-below/balance-details.json, wersję kandydującą w reports/sluice-below/balanced-adventure.json i przykładową mapę w reports/sluice-below/generated-layout.json. `adventure:balance` uruchamia ten sam proces bez zapisu przykładowej mapy. Status FAIL daje kod wyjścia 1.

Dostępne opcje to `--output` i `--settings`. Plik ustawień może nadpisać np. `trainRuns`, `holdoutRuns`, `deckRuns`, `maxIterations`, `winRate`, `purchases`, `maxDeckGap` i zakresy w `bounds`. Domyślnie kalibracja ma do sześciu przebiegów po 1000 rozgrywek. Weryfikacja obejmuje 1000 rozgrywek. Porównanie rozmiarów talii używa 180 tych samych trójek seedów dla każdego rozmiaru.

Narzędzie zapisuje wersję kandydującą obok raportu. PASS oznacza spełnienie progów bieżącego skryptu. Przed zastosowaniem kandydata sprawdź wynik na właściwej wersji i zweryfikuj grywalność. Zachowaj poprzednią konfigurację w adventures/legacy, jeśli potrzebują jej zapisy lub odtworzenia. [Wymagania balansu](REQUIREMENTS.md#boty-balance-lab-i-balans)

## Odtwarzanie komend

Do zapisania jednej konkretnej symulacji skopiuj z raportu `map`, `combat`, `bot` i `strategy`. Przy próbie z ustalonym rozmiarem talii dodaj `--deck-size`.

```sh
npm run adventure:simulate -- adventures/sluice-below.json \
  --map 1280785754 --combat 2784433632 --bot 17 --strategy balanced \
  --record /tmp/pompy.json
npm run adventure:replay -- /tmp/pompy.json
npm run adventure:replay -- /tmp/pompy.json --step 10
```

Plik zawiera efektywną konfigurację, ID i wersję wyprawy, wersję formatu i reguł silnika, parametry startowe, zaakceptowane komendy oraz sumy SHA-256 konfiguracji i stanów. Seed bota i nazwa strategii opisują źródło symulacji. Podczas odtworzenia silnik wykonuje zapisane komendy. `--step 0` pokazuje stan początkowy, a `--step N` kończy po N komendach. Bez tej opcji narzędzie odtwarza cały plik. Wynik zawiera stan. Przy niezgodności CLI zwraca kod 1 i numer pierwszego błędnego kroku. Krok 0 oznacza problem przed pierwszą komendą.

**Menu gry → Rejestruj przebieg do odświeżenia** rozpoczyna rejestrację od aktualnej migawki, również podczas wznowionej wyprawy. **Pobierz przebieg** eksportuje JSON w tym samym formacie. Aby objąć całą wyprawę, włącz rejestrację przed wyborem talii. Po odświeżeniu lub rozpoczęciu następnej wyprawy bufor zaczyna się od nowa po ręcznym włączeniu.

`--trace` nadal zapisuje skrócony plik JSONL, przydatny do przeglądu zdarzeń. Do pełnego sprawdzenia stanu użyj `--record`. Seria symulacji bez tych opcji nie zapisuje śladów i nie oblicza sum stanów. Historyczny raport i ślad stacji pomp obejmują v1. [Ślad historyczny](../reports/sluice-below/example-win.jsonl)

## Polityka walki

`balanced` domyślnie używa `planner`. Opcja `--combat-policy greedy` wybiera poprzednią politykę walki. Do odtworzenia historycznego zachowania bota podaj też `--expedition-policy legacy`. Pliki odtworzeń zawierają wykonane komendy, więc ich odczyt jest niezależny od domyślnych polityk.

Planer sprawdza zakończenie tury oraz legalne sekwencje zagrania kart, zmian celu i Skupienia. Używa resolvera kart oraz fazy wrogów ze wspólnego silnika. Punktem wyjścia jest obserwacja gracza. Kolejka przeszukiwania sprawdza krótsze sekwencje jako pierwsze i odrzuca równoważne stany. Limit wynosi 384 unikalne stany na decyzję. `planning.decisions` liczy wywołania planera, `planning.states` zbadane stany, a `planning.limited` decyzje, przy których odrzucono kolejny stan z powodu limitu.

Ocena najpierw uwzględnia zwycięstwo i przeżycie, a przy dalszym starciu porównuje zdrowie, pozostających wrogów, ich obronę, efekty i zużyte zasoby. Wartość niewydanej energii wynika z możliwości, które daje w symulowanej sekwencji. Prognoza posługuje się zapowiedzianymi zamiarami. Siła nieznanego pomocnika jest szacowana na podstawie widocznych wrogów, a nieogłoszona zmiana fazy może zmienić wynik. Dobranie dostaje oszacowaną wartość zależną od dostępnych kart i energii. W gałęzi zachowujemy tylko jawne karty. Po rzeczywistym dobraniu lub zmianie zamiaru bot planuje ponownie. [Planer](../src/simulation/turn-planner.ts)

## Scenariusz i diagnoza z odtworzenia

```sh
node scripts/check-bot.mjs --combat-policy greedy
node scripts/check-bot.mjs --explain --record /tmp/dwie-karty.json
npm run adventure:replay -- /tmp/dwie-karty.json
node scripts/check-bot.mjs --replay /tmp/pompy.json --step 2 --explain
```

Bohater ma 3 PŻ i 2 energii, wróg ma 10 PŻ i atak za 15. `greedy` wybiera Ściankę grodzi i ginie. `planner` zagrywa `shear` i `joint`, wygrywając przy 3 PŻ. `--explain` dodaje rękę, zamiary, sekwencję, rozważane alternatywy, przewidywane konsekwencje i licznik stanów. Raport szczegółowy powstaje na żądanie. [Scenariusz kontrolny](../tests/fixtures/avoidable-defeat.ts)

## Porównanie polityk

```sh
node scripts/compare-bots.mjs --runs 64 --seed 200000
```

Porównanie walk używa tych samych scenariuszy, konfiguracji i polityki `legacy` poza walką. Po rozgrzewce mierzy po sześć serii w przeplatanej kolejności, bez dodatkowego przeszukiwania diagnostycznego w skali każdej tury. Osobny przebieg diagnozuje tury, które faktycznie wystąpiły dla danej polityki. Niezależne przeszukiwanie sprawdza rzeczywiste konsekwencje wszystkich legalnych sekwencji bez dobierania. Ocenia tylko wynik tej tury. Pominięte zwycięstwa liczy wśród tur z wykrytym zwycięskim wariantem, a możliwe do uniknięcia śmierci wśród tur z wykrytym przeżyciem. Przypadki bez rozstrzygnięcia do limitu 1024 stanów są raportowane osobno. Diagnostyka zna rzeczywisty stan do sprawdzenia konsekwencji, a bot otrzymuje wyłącznie obserwację. Liczba wykrytych okazji stanowi dolne oszacowanie, ponieważ pomija sekwencje wymagające dobrania. [Wyniki etapu](PROJECT_STATUS.md#etap-3a-zakończony--planowanie-walki)

## Polityka poza walką

`--expedition-policy legacy|competent` wybiera politykę startu, trasy, interakcji i nagród niezależnie od `--combat-policy`. `balanced` domyślnie używa `competent` i `planner`. Inne strategie domyślnie stosują `legacy`. `random` losuje w walce, jeśli nie podano jawnej polityki walki. W pliku odtworzenia obie wybrane polityki są opisane obok strategii i seedu bota.

```sh
npm run adventure:simulate -- adventures/sluice-below.json 64 --seed 200000 \
  --strategy balanced --combat-policy planner --expedition-policy competent
node scripts/compare-expedition.mjs --runs 64 --seed 200000 --replays /tmp/pompy-3b
node scripts/check-bot.mjs --replay /tmp/pompy-3b/200000-legacy.json --step 50 --explain
```

W kroku mapy, wejścia lub nagrody `check-bot` pokazuje jedną decyzję. `--explain` dla `competent` dodaje alternatywy, punktację, składniki oceny, cel trasy i ewentualny drugi zakup. `legacy` zgłasza wybraną komendę, ponieważ jej priorytety nie tworzą wspólnej skali. Podczas odczytu prefiksu polityka otrzymuje obserwacje z zapisanych komend. Dla oryginalnej polityki i seedu odtwarza to pamięć decyzji z przebiegu. Dla drugiej polityki pozwala sprawdzić rekomendację przy tej samej historii publicznych obserwacji.

`compare-expedition` mierzy czas po rozgrzewce w sześciu przeplatanych seriach. Diagnostyka odbywa się w dodatkowych przebiegach. Dla pierwszych maksymalnie czterech seedów zapisuje i weryfikuje po dwa przebiegi w pamięci, a następnie porównuje rekomendacje na każdej ich migawce poza walką. Flaga `--replays` zachowuje te pliki na dysku. W zestawieniu migawek mogą powtórzyć się wspólne prefiksy. Błędy jednoznaczne to brak komendy lub komenda odrzucona przez silnik. Wąskie reguły dominacji oceniają m.in. płatną ofertę sprzętu bez poprawy statystyk i koszt pułapki, którą da się pewnie rozbroić za darmo. Pozostałe rozbieżności opisują wybory strategiczne lub przypadki bez rozstrzygnięcia. Co najwyżej cztery pary kontynuacji z tej samej migawki diagnozują wpływ pierwszej spornej komendy w jednym rzeczywistym przebiegu RNG. Po obu komendach dalszą wyprawę prowadzi `competent` z `planner`, od nowej instancji bota.

Podsumowanie podaje liczebność, średnią i zakres próby. PŻ przed bossem są mierzone w chwili wybrania wejścia, tylko w wyprawach, które zaczęły finał. Gospodarka, talia i odkrycia obejmują wszystkie wyprawy. Pominięta nagroda oznacza odrzucony łup albo wyjście z nagrody za walkę bez dodania lub wymiany karty. Anulowane oferty kupna mają własny licznik. Zakupy obejmują nabyty towar i wykonaną usługę, w tym opłacone usunięcie karty po walce. Wydane złoto obejmuje również inne obciążenia, np. opłatę za przejście. Powtórzenie ruchu oznacza ponowny marsz tą samą skierowaną krawędzią pomiędzy komnatami w tej samej sekwencji bez odkryć i interakcji. Cykle zasobów walki i pozostałe nieukończone wyprawy ujęto w wynikach końcowych. [Wyniki etapu 3B](PROJECT_STATUS.md#etap-3b-zakończony--decyzje-poza-walką)

## Weryfikacja jakości symulacji

`node scripts/verify-simulation.mjs` uruchamia porównania na niezależnych seedach, audyt walki, testy izolowanych wariantów talii, zakupów i eksploracji oraz zapis porównywalnych migawek. Plik `quality.json` daje przekrój konfiguracji i strategii z liczebnościami, anomaliami i mianownikami pokrycia. W ustawieniach `prepare` pola `combatPolicy` i `expeditionPolicy` są opcjonalne i dotyczą profili innych niż `random`. Ustawienie jednej iteracji umożliwia kontrolę bieżącej konfiguracji przy obowiązujących progach. [Polecenia i wyniki 3C](SIMULATION_QUALITY.md)

## Interpretacja

- Cel 40–60% zwycięstw dotyczy łącznie sześciu strategii świadomych zasad. Strategia losowa służy wyłącznie jako grupa odniesienia. Raport pokazuje wyniki poszczególnych strategii i przedział Wilsona dla odsetka zwycięstw. Kryterium PASS używa oszacowania punktowego.
- Boty widzą obserwację silnika, dostępne karty i znane połączenia. Kolejność dobierania, ukryta zawartość komnat i przyszłe wyniki losowań są dostępne wyłącznie silnikowi. Strategie różnią się wyborem talii, priorytetami kart i zakresem eksploracji.
- Porównanie talii używa tych samych seedów mapy, walki i bota. Sprawdza rozmiary od 3 do 7 kart, z uwzględnieniem limitu, jeśli konfiguracja go określa. Warianty zaczynają z taliami skróconymi lub uzupełnionymi do odpowiedniego rozmiaru. Nagrody pozwalają wymieniać karty w ramach utrzymywanego rozmiaru. Wynik zależy również od składu talii.
- Pole `lateFights` opisuje zwykłe starcia rozpoczęte przy zagrożeniu co najmniej 10 i podaje liczbę walk trwających siedem tur lub dłużej.
- Raport szczegółowy zawiera PŻ tracone i odzyskane w walce, długość walk, przyczyny porażek, bilans złota, strukturę zakupów, dostępność leczenia, wyniki kart i wyposażenia, postęp misji i statystyki starć z modyfikatorami. Porównania wyposażenia i modyfikatorów opisują zaobserwowane wyprawy, więc odzwierciedlają także dobór trasy i strategii.
- Karty energii, dobierania i leczenia wymagają skończonych limitów. Symulator dodatkowo śledzi powtarzające się stany zasobów w jednej turze, nieprawidłowe akcje i wyprawy przekraczające limit komend. Limit 1400 komend dotyczy wyłącznie symulatora.
- Kalibracja ma granice zmian statystyk wrogów, siły efektów i kart, leczenia, cen oraz nagród. Ustawienie `tuneEvents` pozwala korygować górną granicę liczby wydarzeń. Próba zachowuje cele, karty, zamiary przeciwników i mechaniki bossa.

Zakres 40–60% opisuje próg obecnego skryptu. Audyt zawiera wersje historycznych raportów oraz wynik krótkiej próby na stacji pomp v2. Kompetencje polityk i pomiar czasu graczy mają osobne kryteria. [Audyt](AUDIT.md) · [Plan](../ROADMAP.md)
