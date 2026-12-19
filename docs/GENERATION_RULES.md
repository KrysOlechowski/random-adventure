# Generowanie przygód

Konfiguracja referencyjna to adventures/sluice-below.json. Model danych znajdziesz w src/engine/types.ts. Gra automatycznie wykrywa aktywne konfiguracje JSON w katalogu adventures. Przy zmianie konfiguracji podnieś jej wersję i zachowaj poprzedni plik w adventures/legacy, jeśli ma nadal obsługiwać zapisane wyprawy. Grafiki wskazuj ścieżkami od katalogu public.

- `generation.size` określa zakres liczby komnat, a `generation.mainPath` długość drogi od wejścia do bossa wraz z oboma końcami.
- `generation.required` ustala kolejność rodzajów komnat na drodze do finału. Stacja pomp umieszcza na tej trasie cztery rozdziały.
- `generation.counts` ustala budżety walk, odpoczynków, skrzyń, NPC, pułapek i wydarzeń. Generator rezerwuje komnaty wymagane na trasie głównej i minima dla pozostałych rodzajów przed wylosowaniem dodatkowych komnat. Niewykorzystany budżet wypełnia pustymi komnatami.
- `generation.templates` przechowuje pule zawartości według rodzaju. Walki wskazują od jednego do trzech przeciwników przez pole enemies. Suma ich nagród daje złoto za starcie. Odpoczynki określają jednorazowe leczenie, a skrzynie wskazują wyposażenie i opcjonalne złoto lub leczenie. Generator tasuje zwykłe pule przed powtórkami. Szablony NPC z misją wymaganą do finału mają pierwszeństwo, a kolejne miejsca zajmują pozostali zleceniodawcy i NPC oferujący pomoc.

```sh
npm run adventure:generate -- adventures/sluice-below.json 45
npm run adventure:validate -- adventures/sluice-below.json 10000
```

Pierwsze polecenie wypisuje układ JSON z budżetem komnat, złota i leczenia. Pula ofert kart jest w rules.deck.rewards, a wyposażenie w items. Pole `rules.deck.removeAfterBattle` określa cenę opcjonalnego usunięcia jednej karty po zwykłej walce. Dawne konfiguracje z `rules.deck.max` pozwalają wymieniać karty przy limicie. Karty dobierania i energii wymagają limitu użyć. Drugie polecenie sprawdza wskazaną liczbę kolejnych seedów od zera i przy błędzie wskazuje seed do odtworzenia. Walidator sprawdza m.in. pola, dwukierunkowe przejścia, zasięg wejścia, układ rozgałęzień, osiągalność finału i wymaganą kolejność komnat. Walidacja mapy mierzy osiągalność strukturalną. Przejście walk zależy od gry.

Sekcja expedition opisuje misje, blokadę bossa, modyfikatory i handlarza. Pole npc.quest wiąże szablon NPC z misją. Cel wins liczy zwykłe zwycięstwa, a visit wskazuje znacznik site. Znacznik może znajdować się w szablonie albo zostać przydzielony przez generator. Dla misji czasowej walidator liczy nowe komnaty na drodze od zleceniodawcy do celu z uwzględnieniem odwiedzin koniecznych do dotarcia do NPC. Trasa do zleceniodawcy i celu omija zamknięty finał. Misje wymagane do otwarcia finału muszą być bezterminowe.

Pułapka określa koszt przejścia w PŻ oraz opcjonalną opłatę lub próg statystyki. Mechanizm zawiera wskazówkę i dwie czynności, z których jedna rozbraja pułapkę. Wydarzenie podaje jednorazowe wybory. Pole `energy` zwiększa bazową energię do `rules.maxEnergy`, a `card` przyznaje kopię, jeśli talia ma miejsce. Wybór może też zmienić złoto, PŻ lub aktywować modyfikator na 2–5 odkryć. Sklep określa numery wygranych i asortyment z cenami per oferta.

Opcjonalne `expedition.story` dodaje wstęp, odprawę przed finałem, epilog i rozdziały. Wyprawa bez rozdziałów może podać wstęp w polu `intro`. Gracz widzi wstęp przed wyborem talii i w dzienniku misji. Pole `chapter.slot` jest indeksem od zera w `generation.required`. Generator rozstawia wymagane rodzaje komnat na losowanej trasie, po czym podstawia treść `chapter.room` we właściwych miejscach. Rozdział może wymagać wygrania walki, rozstrzygnięcia wydarzenia lub pułapki albo otwarcia skrzyni. Rozdziały zwiększają postęp po rozstrzygnięciu komnaty i otwierają finał po ukończeniu całej sekwencji. Walidator sprawdza ich kolejność, budżet mapy oraz darmową opcję w każdym obowiązkowym wydarzeniu.

Wybór wydarzenia zapisuje się przy identyfikatorze rozdziału. Jego pole `finale` może obniżyć początkowe PŻ bossa albo dodać bohaterowi blok na otwarcie walki. Własny fragment epilogu opisuje konsekwencję tego wyboru. Przykład użycia wszystkich pól znajduje się w `adventures/sluice-below.json`.

Do odtworzenia wyprawy użyj wersjonowanego pliku komend z konfiguracją i seedami. Interfejs i boty korzystają z obserwacji silnika. Projektuj najpierw wyróżnik świata oraz bossa, potem dobieraj karty, cele, rozmieszczenie i grafiki. Uruchom `npm run adventure:prepare -- adventures/<świat>.json --output reports/<świat>` i sprawdź `balance-report.json` w katalogu wyjściowym. Przy FAIL odtwórz wskazane seedy i zbadaj przyczynę. [Zasady balansu](BALANCE_RULES.md)

Pole `sacrifice` na rzadkiej karcie zawiera uporządkowaną listę efektów wykonywanych po jej poświęceniu. Ustawienie `rules.finaleRewards: false` wyłącza wypłatę złota za finał, w tym złota z celu walki. Po zwycięstwie gra od razu pokazuje podsumowanie. Bieżąca konfiguracja to [Gdy stanęły pompy v8](../adventures/sluice-below.json). Zapisy wcześniejszych wypraw obsługują [archiwum v7](../adventures/legacy/sluice-below-v7.json) i [archiwum v6](../adventures/legacy/sluice-below-v6.json).

Komnata walki może definiować `objective` typu `protect` (postać lub obiekt atakowane przez kroki z celem `objective`), `defeat` albo `prevent`. Zamiar wroga może mieć etykietę `special`, zapowiedź `prepares` i limit `uses` z opcjonalnym `fallbackAttack`. Kroki `block` i `status: might` mogą wskazywać `ally`. Karta może mieć jeden krok zakłócenia z bazową szansą procentową `chance`. Szansa spada o 10 p.p. za każdy poziom wroga powyżej pierwszego.

## Trasy i reakcje wyprawy 5E

- `generation.route.spine` przydziela pulę komnat każdej pozycji od wejścia po finał. Generator wybiera z pul według seedu mapy i losuje stronę odbicia planu. `generation.required` odpowiada rodzajom pozycji wewnętrznych. Rozdział nadpisuje zawartość swojej pozycji.
- `branches` wychodzą z pozycji `from`. Jeśli podano `to`, odnoga ma `to - from + 1` komnat i wraca na trasę główną. `shortcuts` łączy pozycję `from` z pozycją trzy pola dalej, a dwie pominięte komnaty tworzą obejście. `generation.mainPath` mierzy najkrótszą trasę po połączeniach. Cele misji w tym układzie mają jawny `site`.
- `preview` daje wskazówkę na sąsiednim kafelku. Misja z `clock: "moves"` liczy każde przejście od przyjęcia zlecenia. `relief` obniża zagrożenie po wykonaniu misji. `finale` i `missed` określają wsparcie i epilog.
- `expedition.pressure` określa wzrost przy odkryciu, tekst przyczyny i progi. Kolejne progi mogą zmniejszać leczenie z odpoczynku i zamykać nieodkryte odnogi końcowe z `floodedAt`. Wydarzenia modyfikują poziom przez `pressure`, a niepowodzenie celu walki przez `failurePressure`.
- Przy jednoczesnym użyciu `expedition.pressure` i `rules.threat` premie zwykłych wrogów zależą od bieżącego zagrożenia. Bez `expedition.pressure` progi premii liczą odkrycia. Opcjonalne `pressure.recovery` podaje komunikat po spadku poniżej pierwszego progu.
- Wydarzenie z `use` wymaga kopii karty zawierającej pasujący efekt, z uwzględnieniem ulepszeń. Wybrana kopia opuści następną walkę i wróci po zwycięstwie. `risk` opisuje szansę sukcesu i koszt porażki. Ryzyko eksploracji korzysta z osobnego zapisywanego strumienia wyprowadzonego z seedu mapy.
- `merchant.selection` określa liczbę losowanych towarów obok stałych usług. Pierwszeństwo mają rzadziej pokazywane towary, a seed rozstrzyga remisy. Asortyment i zakupy zapisują się dla konkretnej komnaty.
