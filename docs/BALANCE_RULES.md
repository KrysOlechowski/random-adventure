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

`balanced` domyślnie używa `planner`. Opcja `--combat-policy greedy` odtwarza poprzednią politykę walki przy tych samych seedach i tej samej strategii poza walką. Pozostałe strategie zachowują swoje domyślne zachowanie, w tym `random`. Użyj `greedy` przy porównaniu z historycznym śladem bota. Wersjonowane pliki odtworzeń już zawierają komendy.

Planer sprawdza zakończenie tury oraz legalne sekwencje zagrania kart, zmian celu i Skupienia. Używa resolvera kart oraz fazy wrogów ze wspólnego silnika. Punktem wyjścia jest obserwacja gracza. Kolejka przeszukiwania sprawdza krótsze sekwencje jako pierwsze i odrzuca równoważne stany. Limit wynosi 384 unikalne stany na decyzję. `planning.decisions` liczy wywołania planera, `planning.states` zbadane stany, a `planning.limited` decyzje, przy których odrzucono kolejny stan z powodu limitu.

Ocena najpierw uwzględnia zwycięstwo i przeżycie, a przy dalszym starciu porównuje zdrowie, pozostających wrogów, ich obronę, efekty i zużyte zasoby. Wartość niewydanej energii wynika z możliwości, które daje w symulowanej sekwencji. Prognoza posługuje się zapowiedzianymi zamiarami. Siła nieznanego pomocnika jest szacowana na podstawie widocznych wrogów, a nieogłoszona zmiana fazy może zmienić wynik. Dobranie dostaje oszacowaną wartość zależną od dostępnych kart i energii. W gałęzi zachowujemy tylko jawne karty. Po rzeczywistym dobraniu lub zmianie zamiaru bot planuje ponownie. [Planer](../src/simulation/turn-planner.ts)

## Scenariusz i diagnoza z odtworzenia

```sh
node scripts/check-bot.mjs --combat-policy greedy
node scripts/check-bot.mjs --explain --record /tmp/dwie-karty.json
npm run adventure:replay -- /tmp/dwie-karty.json
node scripts/check-bot.mjs --replay /tmp/pompy.json --step 2 --explain
```

Bohater ma 3 PŻ i 2 energii, wróg ma 10 PŻ i atak za 15. `greedy` wybiera Ściankę grodzi i ginie. `planner` zagrywa `shear` i `joint`, wygrywając przy 3 PŻ. `--explain` dodaje rękę, zamiary, sekwencję, rozważane alternatywy, przewidywane konsekwencje i licznik stanów. Dla dowolnego zapisanego przebiegu wskaż krok, w którym trwa walka. Raport szczegółowy powstaje na żądanie. [Scenariusz kontrolny](../tests/fixtures/avoidable-defeat.ts)

## Porównanie polityk

```sh
node scripts/compare-bots.mjs --runs 64 --seed 200000
```

Porównanie wykonuje obie polityki na tych samych scenariuszach i konfiguracji, w tym samym profilu decyzji poza walką. Po rozgrzewce mierzy po sześć serii w przeplatanej kolejności, bez dodatkowego przeszukiwania diagnostycznego w skali każdej tury. Osobny przebieg diagnozuje tury, które faktycznie wystąpiły dla danej polityki. Niezależne przeszukiwanie sprawdza rzeczywiste konsekwencje wszystkich legalnych sekwencji bez dobierania. Ocenia tylko wynik tej tury. Pominięte zwycięstwa liczy wśród tur z wykrytym zwycięskim wariantem, a możliwe do uniknięcia śmierci wśród tur z wykrytym przeżyciem. Przypadki bez rozstrzygnięcia do limitu 1024 stanów są raportowane osobno. Diagnostyka zna rzeczywisty stan do sprawdzenia konsekwencji, a bot otrzymuje wyłącznie obserwację. Liczba wykrytych okazji stanowi dolne oszacowanie, ponieważ pomija sekwencje wymagające dobrania. [Wyniki etapu](PROJECT_STATUS.md#etap-3a-zakończony--planowanie-walki)

## Interpretacja

- Cel 40–60% zwycięstw dotyczy łącznie sześciu strategii świadomych zasad. Strategia losowa służy wyłącznie jako grupa odniesienia. Raport pokazuje wyniki poszczególnych strategii i przedział Wilsona dla odsetka zwycięstw. Kryterium PASS używa oszacowania punktowego.
- Boty widzą obserwację silnika, dostępne karty i znane połączenia. Kolejność dobierania, ukryta zawartość komnat i przyszłe wyniki losowań są dostępne wyłącznie silnikowi. Strategie różnią się wyborem talii, priorytetami kart i zakresem eksploracji.
- Porównanie talii używa tych samych seedów mapy, walki i bota. Sprawdza rozmiary od 3 do 7 kart, z uwzględnieniem limitu, jeśli konfiguracja go określa. Warianty zaczynają z taliami skróconymi lub uzupełnionymi do odpowiedniego rozmiaru. Nagrody pozwalają wymieniać karty w ramach utrzymywanego rozmiaru. Wynik zależy również od składu talii.
- Pole `lateFights` opisuje zwykłe starcia rozpoczęte przy zagrożeniu co najmniej 10 i podaje liczbę walk trwających siedem tur lub dłużej.
- Raport szczegółowy zawiera PŻ tracone i odzyskane w walce, długość walk, przyczyny porażek, bilans złota, strukturę zakupów, dostępność leczenia, wyniki kart i wyposażenia, postęp misji i statystyki starć z modyfikatorami. Porównania wyposażenia i modyfikatorów opisują zaobserwowane wyprawy, więc odzwierciedlają także dobór trasy i strategii.
- Karty energii, dobierania i leczenia wymagają skończonych limitów. Symulator dodatkowo śledzi powtarzające się stany zasobów w jednej turze, nieprawidłowe akcje i wyprawy przekraczające limit komend. Limit 1400 komend dotyczy wyłącznie symulatora.
- Kalibracja ma granice zmian statystyk wrogów, siły efektów i kart, leczenia, cen oraz nagród. Ustawienie `tuneEvents` pozwala korygować górną granicę liczby wydarzeń. Próba zachowuje cele, karty, zamiary przeciwników i mechaniki bossa.

Zakres 40–60% opisuje próg obecnego skryptu. Audyt zawiera wersje historycznych raportów oraz wynik krótkiej próby na stacji pomp v2. Kompetencje polityk i pomiar czasu graczy mają osobne kryteria. [Audyt](AUDIT.md) · [Plan](../ROADMAP.md)
