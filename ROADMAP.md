# Roadmap

Etap 1 obejmuje przekrój gry potrzebny do sprawdzenia podstawowej pętli. Każdy kolejny etap wymaga osobnego polecenia. Po każdym etapie aktualizujemy status, uruchamiamy odpowiednie testy i zapisujemy wyniki.

| Etap | Zakres | Kryterium ukończenia |
| --- | --- | --- |
| 1. Grywalny fundament | Model stanu i komendy silnika, RNG, jedna konfiguracja JSON, mała mapa, wybór talii, walka, odpoczynek, boss i zapis lokalny | Test w Node odtwarza stan z seedów i komend. Test przeglądarkowy przechodzi od wyboru talii przez mapę i walkę do finału oraz sprawdza wznowienie. Kompilacja przechodzi. |
| 2. Eksploracja proceduralna | Generator układu i zawartości 18–22 komnat, konfigurowalny podział budżetów, zagrożenie, reużywalne warstwy kafelków | Dla serii seedów zgadza się liczba komnat i rozkład nagród. Walidator odrzuca błędne krawędzie, izolowane komnaty i niedostępne cele. Układ jest wygodny na laptopie i touchpadzie. |
| 3. Rozbudowa kart i nagród | Walki 1–3 przeciwników, celowanie, 3 oferty kart, wymiana przy limicie, efekty, wyposażenie, skrzynie i leczenie | Przetestowane limity talii, zużycie kart i premia za trafienie. Test przechodzi od nagrody do zmodyfikowanej następnej walki bez odnowienia poprzedniej nagrody. |
| 4. Wydarzenia, handel i finały | NPC, misje, pułapki, modyfikatory świata, handlarze, blokady finału | Walidator sprawdza ścieżki z celami i terminami. Sklep zależy od liczby wygranych walk. Trudności opcjonalne nie blokują finału bezpowrotnie. |
| 5. Symulacje i balans | Boty oparte na obserwacji gracza, wskaźniki i ekonomia, korekty z limitem, polecenia przygotowania | Raport PASS lub FAIL na niezależnych seedach. Symulacje porównują talie 3–5 kart, mierzą wskaźniki i wykrywają cykle zasobów. |
| 6. Weryfikacja dwóch światów | Loch orków i organiczny świat grzybów, własne konfiguracje oraz grafiki, próby z ludźmi | Obie przygody przechodzą przygotowanie bez zmian silnika i interfejsu. Różnią się topologią, estetyką i strategią. Pomiar z ludźmi weryfikuje zakres 25–40 minut. |
| 7. Generator rozdziałów | Konfigurowalna trasa fabularna, decyzje wpływające na finał, zapowiedziane walki z bossem i trzecia wyprawa | Generator i walidator pilnują kolejności obowiązkowych scen. Zapis zachowuje skutki wyboru. Trzecia wyprawa przechodzi symulacje i test przeglądarkowy od wejścia po epilog. |
