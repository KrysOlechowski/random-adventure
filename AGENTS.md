# Praca nad grą

- [Plan etapów](ROADMAP.md) wyznacza granice prac. Kolejny etap wymaga polecenia użytkownika. Aktualizuj [status projektu](docs/PROJECT_STATUS.md) po testach.
- Przed pracą nad kolejnym etapem sprawdź [wymagania](docs/REQUIREMENTS.md), a po ustalenia o stanie wyjściowym i wersjach sięgnij do [audytu](docs/AUDIT.md).
- Silnik w src/engine używa czystego TypeScript. React prezentuje stan, Zustand obsługuje integrację i zapis. Symulacje stosują te same komendy silnika w Node.
- Wejście do komnaty odbywa się przez jej kafelek. Interfejs i boty powinny czerpać informacje z obserwacji silnika. Flagi i losowość zapisuj w stanie. Rozdziel RNG mapy i walk.
- Przy tworzeniu przygody czytaj docs/GENERATION_RULES.md, konfigurację referencyjną i raport. Sięgaj po inne pliki tylko w razie konkretnej potrzeby.
- Nowy świat dodawaj jako konfigurację i assety. Wykorzystuj wspólne warstwy, generuj potrzebne grafiki, czytaj raport zbiorczy i poprawiaj wskazane problemy. Nie wywołuj płatnych API bez zgody użytkownika.
