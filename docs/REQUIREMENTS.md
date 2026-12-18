# Wymagania rozwoju Random Adventure

[Stan obecny i zgłoszenia gracza](AUDIT.md) · [Kolejność prac](../ROADMAP.md) · [Status i następne zadanie](PROJECT_STATUS.md)

## Zatwierdzony cel i zasady

Rozwijamy istniejący przeglądarkowy dungeon crawler / roguelite. Wyprawa łączy turową walkę karcianą, proceduralną eksplorację, rozwój talii, wyposażenie, wydarzenia, NPC, misje i bossa. Docelowy aktywny czas wyprawy wynosi 30–60 minut, z preferencją około 40–50 minut. Czas wynika z decyzji, eksploracji i walk. Gra ma wspierać różne strategie, przywiązanie do rozwijanej talii, odczuwalny rozwój bohatera, konsekwencje wyborów i regrywalność przy krótkich tekstach i prostej obsłudze. Karty i wyposażenie pozostają w obrębie wyprawy.

Rozwijamy działające mechanizmy i zachowujemy zmiany użytkownika. Silnik i schematy mają być proste, generyczne i konfigurowalne. Fabuła, nazwy, grafiki i parametry świata należą do konfiguracji. Nowy świat korzystający ze wspólnych mechanik wymaga zawartości i grafik. Używamy lokalnych testów, skryptów i krótkich raportów. Wartości możliwe do ustalenia eksperymentalnie wyznaczamy lokalnie. Po testach aktualizujemy status, a kolejny etap wymaga polecenia użytkownika. Płatne API wymagają jego zgody.

„Gdy stanęły pompy” pozostaje wyprawą testową. „Pod żelazną twierdzą” i „Serce Grzybni” wycofano w etapie 2. Lokalne dane poprzednich wypraw pozostają dostępne w pamięci przeglądarki do ewentualnego odzyskania.

## Walka, karty i rozwój talii

- Zachowujemy tury, karty i energię. Wspólna biblioteka pozwala komponować zwykłe obrażenia pochłaniane przez obronę, przebicie obrony, jej niszczenie, ataki obszarowe, obrażenia okresowe, wielokrotne uderzenia i zakłócanie działań wroga.
- Biblioteka obejmuje również obronę, kontrę, leczenie, regenerację, osłabienie, ogłuszenie, podatność, oczyszczanie negatywnych efektów, przekierowanie ataku, dodatkową energię i dobieranie. Aktywne efekty pokazują wartości i czas działania. Ogień, elektryczność, krwawienie, jad czy promieniowanie mogą opisywać fabularnie wspólne efekty. Zasady mają być czytelne w bieżącej turze.
- Pojedyncza karta może być ulepszona wielokrotnie w jednej wyprawie. Opcje pochodzą ze wspólnej biblioteki i mają reguły kompatybilności. Przykłady to zwiększenie obrażeń, obrony, leczenia, siły lub czasu efektu, zmniejszenie kosztu energii, przebicie, dodatkowe cele, dobieranie i niszczenie obrony. Źródłami mogą być nagrody, wydarzenia, misje i handlarze. Historia karty może budować przywiązanie fabularnie, bez obowiązkowych premii.
- Wybrane rzadkie karty mają oznaczone poświęcenie w zamian za silny efekt. Poświęcona karta trwale opuszcza talię bieżącej wyprawy.
- Wrogowie mają poziomy od 1 do 5, przydatne do doboru spotkań, nagród, balansu i odporności na silne efekty. Statystyki pozostają konfigurowalne dla poszczególnych wrogów. Wrogowie mogą chronić i wspierać sojuszników oraz przywoływać pomocników. Jeśli skuteczność ogłuszenia, przekierowania lub podobnego efektu jest losowa, gracz widzi szansę przed zagraniem karty.
- Konfigurowalne cele walki obejmują ochronę NPC lub obiektu, powstrzymanie specjalnej akcji, przerwanie procesu i reakcję na posiłki. Porażka celu ochrony NPC może zakończyć się jego ucieczką, utratą nagrody, zmianą usług lub inną konsekwencją, przy zachowaniu życia NPC.
- Towarzysze zdobywani podczas wyprawy dają efekty bojowe lub eksploracyjne. Obsługa pozostaje prosta, bez osobnej talii i rozbudowanego ekwipunku.

## Eksploracja, mapa i świat

- Mapa przedstawia heksy połączone rzeczywistymi ścieżkami. Może być rzadka. Wejście odbywa się przez kliknięcie dostępnego kafelka. Gracz może wracać do odkrytych miejsc. Mapa oferuje walki, wydarzenia, handel, NPC, zadania, pułapki, nagrody i wybory z ryzykiem.
- Wybory dają wskazówki o ryzyku przed akcją i czytelną informację po niej. Część konsekwencji może pozostać ukryta do rozstrzygnięcia. Wybrane karty działają także w eksploracji przez wspólne efekty usuwania przeszkód, oczyszczania, ochrony, wykrywania, naprawy lub zakłócania. Konfiguracje różnych scenerii mogą używać tych samych efektów.
- Świat reaguje na działania gracza. Misje mogą liczyć ruchy, a porażka może zmieniać wydarzenia, dostępność NPC, usług lub nagród. Zagrożenie ma wspólne mechanizmy z przyczynami, opisem i skutkami ustalanymi przez świat. Limity wynikają z akcji, bez presji czasu rzeczywistego.
- Gracz może przed wyprawą włączyć ruch przeciwników i ustawić procentową szansę. Po przejściu bohatera na inny heks może przesunąć się najwyżej jedna kwalifikująca się widoczna grupa. Ruch korzysta z istniejącego, dostępnego połączenia. Cel jest odkryty, wolny od innych wrogów i bohatera oraz bezpieczny dla wydarzeń i misji. Bossowie i grupy kluczowe dla fabuły są nieruchomi. Gdy nie ma legalnego ruchu, grupa zostaje na miejscu. Wykonany ruch daje komunikat, bez animacji. Podstawowy balans używa nieruchomych przeciwników, a ruch ma osobną weryfikację techniczną. Ruch NPC jest odłożony.

## Boty, Balance Lab i balans

- Boty podejmują decyzje lokalnie i bez modeli językowych. Gracz i boty wykonują te same komendy silnika. Symulacja działa w Node, bez renderowania. Obserwacja daje botowi tylko informacje dostępne graczowi, w szczególności bez kolejności przyszłych losowań.
- Potrzebne są polityki losowa, początkująca, kompetentna, zaawansowana oraz nastawiona na szukanie dominujących strategii i nadużyć. Poziom kompetencji jest odrębny od strategii. Kompetentna polityka ocenia legalne kombinacje całej tury, w tym kolejność, cele, energię, zamiary, obronę i efekty. Kompetencje trzeba sprawdzić przed interpretowaniem wyniku balansu, również na konkretnych decyzjach z [planu testów botów](../ROADMAP.md#testy-kompetencji-botów).
- Balance Lab to lokalny interfejs webowy wykonujący rzeczywiste symulacje. Pozwala konfigurować parametry gry, wybierać boty i strategie, liczbę prób i seedy, porównywać warianty, oglądać wykresy i rozkłady oraz historię eksperymentów. Obsługuje odtwarzanie przebiegów, diagnostykę przyczyn porażek, analizę kart, ulepszeń, wyposażenia i wrogów, wykrywanie dominujących strategii oraz raporty z rozgrywek użytkownika. Wykorzystuje istniejący runner i skrypty tam, gdzie pasują.
- Lokalny optymalizator mierzy całe wyprawy na wielu seedach, taliach, wyposażeniu, nagrodach i strategiach. Ma ograniczony budżet, szeroko próbuje warianty, dokładniej sprawdza obiecujące konfiguracje i waliduje je na nowych seedach. Porównania używają tych samych scenariuszy, gdzie jest to zasadne.
- Ocena uwzględnia rozkład wyników, skrajne przypadki, różnorodność strategii, jakość decyzji i szacowaną długość wyprawy obok wygrywalności botów. Czas szacujemy z prób ludzkich oraz liczby walk, tur, wydarzeń i decyzji. Czas wykonania symulacji mierzy koszt obliczeń. Wygrywalność botów opisuje ich zachowanie, a wyniki optymalizacji pozostają rekomendacjami do walidacji z ludźmi.

## Pipeline i interfejs gry

1. Codex przygotowuje świat, fabułę, konflikt, cel i bossa oraz konfiguruje treść z istniejących mechanik.
2. Lokalny generator tworzy warianty map, a walidator sprawdza strukturę, dostępność miejsc i wykonalność zależności fabularnych.
3. Boty rozgrywają wyprawy, a optymalizator testuje parametry liczbowe.
4. Skrypty zapisują szczegóły lokalnie i zwracają krótki raport z kluczowymi wskaźnikami i przypadkami do odtworzenia. Codex analizuje wskazane problemy. Użytkownik sprawdza grywalność.

Proces docelowo uruchamia jedno polecenie lub Balance Lab. Codex skupia się na koncepcji, konfiguracji treści i wskazanych przypadkach. Generowanie heksów, próby liczbowe i agregacja logów pozostają lokalne.

Desktop zachowuje ciemny, prosty układ z bohaterem i ekwipunkiem po lewej, mapą pośrodku oraz miejscem, wydarzeniem lub misją po prawej. Zasoby i nawigacja są czytelne. U handlarza potrzebne są jednoczesny podgląd parametrów ofert, własnych kart i aktualnego wyposażenia. Docelowa mapa ma ilustracyjne heksy 2.5D z małymi przestrzennymi obiektami, pozwalającymi pokazać kilka drzew, wrogów lub NPC na jednym kafelku. Dorfromantik i Don't Starve są inspiracjami stylistycznymi. Oprawa ogranicza ozdobniki, podstawki i animacje. Przebudowa następuje po fundamentach silnika i testów.

## Parametry do eksperymentów

- Talia, dobieranie, pierwsza ręka, początkowa i maksymalna energia oraz zasady odrzucania i zachowywania kart.
- Koszty i siła kart oraz efektów, reguły ich interakcji, szanse skuteczności zależne od poziomu wroga. Liczba, koszt, siła i dostępność ulepszeń, w tym kombinacje. Ograniczenia poświęcenia.
- Częstotliwość i wartość nagród, złoto, ceny, wyposażenie, liczba heksów, liczba i trudność spotkań, statystyki wrogów, limity ruchów w misjach, tempo zagrożenia. Sprawdzamy je wspólnie w rzeczywistych wyprawach.
- Wartości liczbowe z istniejących konfiguracji i przykłady służą jako punkt startowy pomiarów. Docelowy przedział czasu jest wymaganiem projektowym.

## Propozycje i wyłączenia

Roboczo do sprawdzenia są jedno poświęcenie na walkę, jeden aktywny towarzysz oraz budżet trudności spotkania z uwzględnieniem zamiarów, ról i synergii przeciwników obok poziomów. Poziomy mogą wpływać na szanse silnych efektów. Przedmioty wzmacniające konkretne rodzaje kart wymagają osobnej decyzji.

Poza zakresem są doświadczenie kart, rozwój za liczbę użyć, poziomowanie i drzewka kart, alternatywne zastosowania bojowe jednej karty wybierane przy zagraniu, złożone warunki oparte na pamiętaniu poprzednich tur, rozbudowane żywioły i tabele odporności, automatyczne skalowanie wszystkich wrogów do rozwoju bohatera, frakcje, walki grup na mapie, pełna autonomiczna symulacja świata, patrolowanie oraz przenoszenie kart i ekwipunku między wyprawami.
