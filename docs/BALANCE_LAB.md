# Balance Lab

Uruchom w katalogu projektu:

```sh
npm run balance-lab
```

Otwórz [http://127.0.0.1:4174](http://127.0.0.1:4174). Pasek u góry pozwala wybrać wyprawę i plik raportu. W raportach jakości wybierz także serię. Przycisk **Odśwież** ponownie odczytuje katalog i aktualnie wybrany raport.

## Źródła

| Plik | Zakres |
| --- | --- |
| `summary.json` w formacie 3C, wersja 1 | Agregaty według serii, rozkłady kwartylowe, audyt, eksperymenty parowane i metadane. |
| `runs.jsonl` obok `summary.json` | Opcjonalne wyniki jednostkowe. Zasilają histogramy, zestawienia kart i misji, przyczyny porażek, przykładowe trasy oraz powtórzenia ruchów. |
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
- Częstotliwość zagrywania kart mierzy użycie. Ocena siły kart wymaga kontrolowanych wariantów. Wyniki botów opisują skuteczność polityk. Ocena trudności i aktywnego czasu graczy wymaga prób ludzkich.
- Audyt fragmentów obejmuje wybrane wyprawy i zatrzymuje się na granicach opisanych w metodzie 3C. [Metoda audytu](SIMULATION_QUALITY.md)

## Architektura i weryfikacja

Balance Lab ma osobny punkt wejścia React i osobną konfigurację Vite z lokalnym API odczytu. API kataloguje raporty i agreguje wybraną serię na żądanie, wykorzystując istniejące statystyki symulacji. Produkcyjny build gry korzysta z jej własnego punktu wejścia.

```sh
npm run build
npm test
npm run test:e2e
BALANCE_LAB_VISUAL_CHECK=1 npm run test:e2e -- tests/balance-lab.spec.ts --output=test-results/balance-lab-visual
```

Ostatnie polecenie sprawdza istniejące raporty `quality-3c/main` i `quality-3c/prepare-default` oraz zapisuje zrzuty 1280, 1440 i 1920 px. Etap 4B obejmuje pogłębienie diagnostyki, powiązanie miar z przebiegami i import prób graczy. Uruchamianie runnera z UI, konfiguracja zleceń, historia eksperymentów, rozbudowane porównania i interaktywne odtwarzanie pozostają w planie dalszego rozwoju.
