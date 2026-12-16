# Generowanie przygód

Konfiguracja referencyjna to adventures/iron-keep.json. Model danych znajdziesz w src/engine/types.ts. Gra automatycznie wykrywa aktywne konfiguracje JSON w katalogu adventures. Przy zmianie konfiguracji podnieś jej wersję i zachowaj poprzedni plik w adventures/legacy, jeśli ma nadal obsługiwać zapisane wyprawy. Grafiki wskazuj ścieżkami od katalogu public.

- `generation.size` określa zakres liczby komnat, a `generation.mainPath` długość drogi od wejścia do bossa wraz z oboma końcami.
- `generation.required` ustala kolejność rodzajów komnat na drodze do finału. Konfiguracja twierdzy daje Żelaznego więźnia, skrzynię, dwie walki, pułapkę, odpoczynek i trzecią walkę.
- `generation.counts` ustala budżety walk, odpoczynków, skrzyń, NPC, pułapek i wydarzeń. Generator rezerwuje komnaty wymagane na trasie głównej i minima dla pozostałych rodzajów przed wylosowaniem dodatkowych komnat. Niewykorzystany budżet wypełnia pustymi komnatami.
- `generation.templates` przechowuje pule zawartości według rodzaju. Walki wskazują od jednego do trzech przeciwników przez pole enemies. Suma ich nagród daje złoto za starcie. Odpoczynki określają jednorazowe leczenie, a skrzynie wskazują wyposażenie i opcjonalne złoto lub leczenie. Generator tasuje zwykłe pule przed powtórkami. Szablony NPC z misją wymaganą do finału mają pierwszeństwo, a kolejne miejsca zajmują pozostali zleceniodawcy i NPC oferujący pomoc.

```sh
npm run adventure:generate -- adventures/iron-keep.json 45
npm run adventure:validate -- adventures/iron-keep.json 10000
```

Pierwsze polecenie wypisuje układ JSON z budżetem komnat, złota i leczenia. Pula ofert kart jest w rules.deck.rewards, a wyposażenie w items. Pole `rules.deck.removeAfterBattle` określa cenę opcjonalnego usunięcia jednej karty po zwykłej walce. Dawne konfiguracje z `rules.deck.max` pozwalają wymieniać karty przy limicie. Karty dobierania i energii wymagają limitu użyć. Drugie polecenie sprawdza wskazaną liczbę kolejnych seedów od zera i przy błędzie wskazuje seed do odtworzenia. Walidator sprawdza m.in. pola, dwukierunkowe przejścia, zasięg wejścia, układ rozgałęzień, osiągalność finału i wymaganą kolejność komnat. Walidacja mapy mierzy osiągalność strukturalną. Przejście walk zależy od gry.

Sekcja expedition opisuje misje, blokadę bossa, modyfikatory i handlarza. Pole npc.quest wiąże szablon NPC z misją. Cel wins liczy zwykłe zwycięstwa, a visit wskazuje znacznik site. Znacznik może znajdować się w szablonie albo zostać przydzielony przez generator. Dla misji czasowej walidator liczy nowe komnaty na drodze od zleceniodawcy do celu z uwzględnieniem odwiedzin koniecznych do dotarcia do NPC. Trasa do zleceniodawcy i celu omija zamknięty finał. Misje wymagane do otwarcia finału muszą być bezterminowe.

Pułapka określa koszt przejścia w PŻ oraz opcjonalną opłatę lub próg statystyki. Mechanizm zawiera wskazówkę i dwie czynności, z których jedna rozbraja pułapkę. Wydarzenie podaje jednorazowe wybory ze zmianą złota, PŻ lub aktywacją modyfikatora na 2–5 odkryć. Sklep określa numery wygranych i asortyment z cenami per oferta.

Opcjonalne `expedition.story` dodaje wstęp, odprawę przed finałem, epilog i rozdziały. Wyprawa bez rozdziałów może podać wstęp w polu `intro`. Gracz widzi wstęp przed wyborem talii i w dzienniku misji. Pole `chapter.slot` jest indeksem od zera w `generation.required`. Generator rozstawia wymagane rodzaje komnat na losowanej trasie, po czym podstawia treść `chapter.room` we właściwych miejscach. Rozdział może wymagać wygrania walki, rozstrzygnięcia wydarzenia lub pułapki albo otwarcia skrzyni. Rozdziały zwiększają postęp po rozstrzygnięciu komnaty i otwierają finał po ukończeniu całej sekwencji. Walidator sprawdza ich kolejność, budżet mapy oraz darmową opcję w każdym obowiązkowym wydarzeniu.

Wybór wydarzenia zapisuje się przy identyfikatorze rozdziału. Jego pole `finale` może obniżyć początkowe PŻ bossa albo dodać bohaterowi blok na otwarcie walki. Własny fragment epilogu opisuje konsekwencję tego wyboru. Przykład użycia wszystkich pól znajduje się w `adventures/sluice-below.json`.

Zapisz wersję konfiguracji, seed mapy, niezależny seed walki i kolejność komend do odtworzenia rozgrywki. Interfejs i boty korzystają z obserwacji silnika. Projektuj najpierw wyróżnik świata oraz bossa, potem dobieraj karty, cele, rozmieszczenie i grafiki. Uruchom `npm run adventure:prepare -- adventures/<świat>.json` i sprawdź reports/balance-report.json. Raport PASS pozwala użyć wygenerowanego kandydata. Przy FAIL odtwórz wskazane seedy i popraw konkretne problemy. Parametry i tryb odtwarzania są w [zasadach balansu](BALANCE_RULES.md).

## Konfiguracje referencyjne

- adventures/iron-keep.json to aktywna wersja 8 Żelaznej Twierdzy. Poprzednią wersję zachowano w adventures/legacy/iron-keep-v7.json.
- adventures/mycelial-hollow.json to aktywna wersja 5 Serca Grzybni. Poprzednią wersję zachowano w adventures/legacy/mycelial-hollow-v4.json.
- adventures/sluice-below.json to aktywna wersja 2 wyprawy Gdy stanęły pompy. Dłuższy główny korytarz i cztery rozdziały wynikają z konfiguracji tej przygody.
