# Balans

## Polecenia

```sh
npm run adventure:simulate -- adventures/iron-keep.json 1000
npm run adventure:prepare -- adventures/iron-keep.json
npm run adventure:report
```

`adventure:prepare` waliduje przygodę, symuluje, kalibruje na pierwszym zbiorze seedów, a potem sprawdza wybraną konfigurację na odrębnych seedach. Zapisuje raport zbiorczy w reports/balance-report.json, szczegóły w reports/balance-details.json, wersję kandydującą w reports/balanced-adventure.json i przykładową mapę w reports/generated-layout.json. `adventure:balance` uruchamia ten sam proces bez zapisu przykładowej mapy. Status FAIL daje kod wyjścia 1.

Dostępne opcje to `--output` i `--settings`. Plik ustawień może nadpisać np. `trainRuns`, `holdoutRuns`, `deckRuns`, `maxIterations`, `winRate`, `purchases`, `maxDeckGap` i zakresy w `bounds`. Domyślnie kalibracja ma do sześciu przebiegów po 1000 rozgrywek. Weryfikacja obejmuje 1000 rozgrywek. Porównanie rozmiarów talii używa 180 tych samych trójek seedów dla każdego rozmiaru.

Narzędzie zapisuje wersję kandydującą obok raportu. Po uzyskaniu PASS zachowaj poprzednią konfigurację w adventures/legacy i zastosuj nową jako aktywną. Zapisy dopasowują się do wersji przygody.

## Odtwarzanie

Skopiuj z `examples` w raporcie wartości `map`, `combat`, `bot` i `strategy`. Do odtworzenia porównania rozmiarów dodaj `--deck-size`.

```sh
npm run adventure:simulate -- adventures/iron-keep.json --map 100000066 --combat 2286155027 --bot 4259919503 --strategy balanced --trace reports/replay.jsonl
```

Polecenie odtwarza zwycięstwo w wersji 7. Ślad jednej wyprawy zapisuje akcje, komnatę, turę, PŻ, złoto i ostatni komunikat. Przy analizie innej wyprawy użyj wersji konfiguracji i seedów z jej raportu.

Raporty bieżących konfiguracji można odtworzyć poleceniem `adventure:prepare` z opcją `--settings` i plikiem JSON zawierającym `{"maxIterations":1,"trainSeed":200000,"holdoutSeed":100024002}`. Jedna iteracja mierzy aktywną konfigurację bez dalszego strojenia.

## Interpretacja

- Cel 40–60% zwycięstw dotyczy łącznie sześciu strategii świadomych zasad. Strategia losowa służy wyłącznie jako grupa odniesienia. Raport pokazuje wyniki poszczególnych strategii i przedział Wilsona dla odsetka zwycięstw. Kryterium PASS używa oszacowania punktowego.
- Boty widzą obserwację silnika, dostępne karty i znane połączenia. Kolejność dobierania, ukryta zawartość komnat i przyszłe wyniki losowań są dostępne wyłącznie silnikowi. Strategie różnią się wyborem talii, priorytetami kart i zakresem eksploracji.
- Porównanie talii używa tych samych seedów mapy, walki i bota. Sprawdza rozmiary od 3 do 7 kart, z uwzględnieniem limitu, jeśli konfiguracja go określa. Warianty zaczynają z taliami skróconymi lub uzupełnionymi do odpowiedniego rozmiaru. Nagrody pozwalają wymieniać karty w ramach utrzymywanego rozmiaru. Wynik zależy również od składu talii.
- Pole `lateFights` opisuje zwykłe starcia rozpoczęte przy zagrożeniu co najmniej 10 i podaje liczbę walk trwających siedem tur lub dłużej.
- Raport szczegółowy zawiera PŻ tracone i odzyskane w walce, długość walk, przyczyny porażek, bilans złota, strukturę zakupów, dostępność leczenia, wyniki kart i wyposażenia, postęp misji i statystyki starć z modyfikatorami. Porównania wyposażenia i modyfikatorów opisują zaobserwowane wyprawy, więc odzwierciedlają także dobór trasy i strategii.
- Karty energii, dobierania i leczenia wymagają skończonych limitów. Symulator dodatkowo śledzi powtarzające się stany zasobów w jednej turze, nieprawidłowe akcje i wyprawy przekraczające limit komend. Limit 1400 komend dotyczy wyłącznie symulatora.
- Kalibracja ma granice zmian statystyk wrogów, siły efektów i kart, leczenia, cen oraz nagród. Ustawienie `tuneEvents` pozwala korygować górną granicę liczby wydarzeń. Próba zachowuje cele, karty, zamiary przeciwników i mechaniki bossa.

Balans matematyczny ocenia wyniki botów. Docelowy czas wyprawy i grywalność sprawdza się w próbach z graczami.
