# Architektura i decyzje

Silnik dostaje definicję świata, stan oraz komendę. Wynik zawiera następną migawkę stanu. Niedozwolona komenda pozostawia poprzednią migawkę. UI odczytuje wyłącznie widok zwrócony przez funkcję obserwacji tam, gdzie gra ukrywa informacje. Boty wywołują tę samą funkcję. Stan jest zwykłymi danymi i można go zapisać lokalnie. Pamięć przeglądarki działa poza silnikiem.

Mapa i jej warianty używają generatora z ziarnem mapy. Tasowania używają osobnego ziarna walki i zapisanego kursora RNG. Wznowienie korzysta z migawki, a deterministyczne odtworzenie z konfiguracji, seedów i tych samych komend. Odtwarzanie komend ma własny wersjonowany format.

Wybór talii odbywa się w widoku wejścia. Generator buduje ortogonalne drzewo, najpierw losując drogę do finału, a potem rozbudowując odnogi. Walidator przechodzi drzewo od wejścia i sprawdza całą drogę do bossa wraz z budżetem i kolejnością wymaganych komnat. Silnik zapisuje ukończony układ w migawce. Ukryte komnaty mają techniczne identyfikatory wymieszane niezależnie od kolejności ich budowania.

Starsze zapisy odczytują reguły świata według identyfikatora oraz wersji. Rozpoczęcie wyprawy używa aktualnej wersji konfiguracji. Interfejs oddziela warstwy podłoża, ścian, przejść i znaczników. Kamera kadruje okolice bohatera, a przegląd odkrytej planszy dopasowuje skalę do widocznych komnat.


Walka przechowuje listę przeciwników z własnym zdrowiem, obroną, efektami i indeksem zamiaru. Silnik rozstrzyga akcje oraz nagrody jako komendy. W trakcie nagrody ruch pozostaje zablokowany, a odebranie złota i oznaczenie komnaty jako rozstrzygniętej zachodzą w tym samym przejściu stanu. Migawki zapisują również oferty kart i znalezisko oczekujące na decyzję.

Migracja zapisu z etapów 1–2 przekształca pojedynczego przeciwnika i jego zamiar w listę z jednym uczestnikiem. Archiwalne konfiguracje zachowują własne układy, statystyki i rodzaje nagród.


Stan wyprawy zapisuje misje, daty końca modyfikatorów liczone w odkryciach i stan bieżącej wizyty handlarza. Komenda wejścia sprawdza blokadę przed zmianą komnaty. Oferty sprzętu i kart zachowują identyfikator zakupu do momentu potwierdzenia, kiedy zmiana ekwipunku lub talii, płatność oraz stan sklepu zapisują się razem.

Walidacja misji korzysta z dróg po wygenerowanym drzewie. Oddziela dojście do NPC od nowych odkryć wymaganych, by osiągnąć cel przed zamkniętym finałem. Obserwacja gracza ujawnia tylko kierunek kolejnego kroku śladu aktywnej misji. Wymagania finału można sprawdzić w modelu bez przyjmowania założenia, że gracz wygra każdą walkę w praktyce.

Generator osadza rozdziały na wybranych pozycjach wymaganej sekwencji komnat. Walidator sprawdza ich faktyczną kolejność na drodze do bossa. Postęp fabuły wynika z listy rozstrzygniętych komnat, a decyzje zapisują identyfikator wybranej opcji przy rozdziale. Silnik wylicza z nich parametry walki finałowej i epilog. Interfejs oznacza sąsiedni finał i prosi o decyzję przed wysłaniem zwykłej komendy wejścia do komnaty.


Symulator uruchamia te same komendy silnika w Node. Pętla symulacji ma dostęp do pełnej migawki na potrzeby pomiarów, a funkcja bota otrzymuje obserwację i publiczne definicje posiadanych kart. Seeder przydziela niezależny trzeci seed losowym decyzjom bota. Kalibracja tworzy konfiguracje pochodne bez zmian obiektu wejściowego. Wyniki na seedach weryfikacyjnych są używane do końcowej oceny wybranego wariantu.

## Zapis lokalny i przebiegi diagnostyczne

Bieżąca gra używa klucza `random-adventure-save-current`. Gdy go brakuje, integracja odczytuje poprzedni klucz `random-adventure-save`. Dawne dane pozostają pod nim w oryginalnej postaci. Zapis stacji pomp v1 można wznowić z regułami v2. Przy braku definicji zapisanej wyprawy gra pokazuje nowy start stacji pomp i informację o pozostawionych danych. [Integracja zapisu](../src/store.ts)

Odtwarzanie jest odrębne od automatycznego zapisu. Plik przechowuje konfigurację i start z seedów albo migawki. Każda komenda zaakceptowana przez `act` ma numer i sumę kontrolną pełnego stanu po wykonaniu, łącznie z kursorem RNG. Zwrócenie tej samej migawki oznacza odrzucenie komendy. Zmiany reguł, generatora lub RNG wpływające na zapisane rozstrzygnięcia wymagają świadomej decyzji o wersji reguł odtwarzania. [Moduł odtwarzania](../src/engine/replay.ts) · [Polecenia lokalne](BALANCE_RULES.md#odtwarzanie-komend)

## Prognoza tury bota

Planer odtwarza stan potrzebny do rozstrzygnięcia tury z `GameView`. Stan prognozy zawiera widoczną rękę oraz ogłoszone zamiary. Zmiany energii, kart, trafień, efektów i Skupienia rozstrzyga wspólny silnik. Ten sam resolver fazy wrogów służy grze i prognozie. W grze po nim następuje dobieranie kolejnej ręki. Planer zatrzymuje prognozę przed losowaniem, a przy karcie dobierania szacuje wartość ujawnienia informacji bez dostępu do stosu lub kursora RNG gry. [Reguły walki](../src/engine/combat.ts) · [Planer](../src/simulation/turn-planner.ts)
