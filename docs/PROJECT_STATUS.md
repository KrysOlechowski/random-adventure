# Status projektu

## „Dzwony Czarnego Boru” v1

Druga aktywna wyprawa jest dostępna w menu obok „Gdy stanęły pompy”, które pozostaje domyślną przygodą. Cztery rozdziały prowadzą od pierwszego zawołanego imienia do dzwonnicy. Gracz wybiera krótszy trakt ze sprzętem albo leśne obejście z większą liczbą interakcji. Mapa ma 23 miejsca, a najkrótsza trasa do finału obejmuje 14. Obie drogi mają po cztery zwykłe walki przed finałem. Dwie misje poboczne liczą ruchy i zmieniają warunki finału po wykonaniu.

Trzy talie startowe wykorzystują odpowiednio serie ciosów i Podatność, Truciznę z Oczyszczeniem oraz kontry i przekierowanie. Bazowa energia rośnie z 2 do 4, a koszt i korzyści wyboru widać przed jego zatwierdzeniem. Klątwa dzwonów wzmacnia zwykłych przeciwników i ogranicza odpoczynek. Można ją przytłumić po drodze. Opat Bez Ust zaczyna walkę z Kantorem, a po zmianie fazy przyzywa kolejny głos. Wynik walki i wcześniejsze decyzje składają się na epilog. [Konfiguracja](../adventures/black-pine-bells.json) · [Grafiki](../public/assets/black-pine-bells)

**Balans.** `adventure:prepare` zwrócił **PASS** po 700 próbach. W holdoucie sześć profili świadomych zasad wygrało 128/240, średnią 3,80 zakupów liczono po dotarciu do handlu, a różnica między stałymi taliami 3–7 wyniosła 23,81 p.p. Obowiązywały progi skryptu. Użyto 210 prób treningowych od seedu `856000`, 280 prób holdout od `857000`, po 42 próby na każdy rozmiar talii, jednej iteracji i 256 seedów walidacyjnych na profil. W niezależnej serii od `855000` profil `balanced` z planerem wygrał 30/30, `offense` 0/30, a `rush` 3/30. Wyniki opisują zachowanie botów. Aktywny czas i odczucia graczy pozostają do pomiaru. [Raport](../reports/black-pine-bells/balance-report.json)

**Trasy i finał.** W próbie z ustaloną talią i jedną dostępną drogą sprawdzono 32 te same trójki seedów od `853000` dla każdej kombinacji. Łowczyni wygrała 32/32 na obu drogach, a Zielarz i Strażniczka po 32/32 na trakcie i 31/32 w lesie. Przejście w Chromium na seedach mapy, walki i bota `854002/2377847715/1875623279` objęło wybór świata z menu, znaczniki misji, wzrost energii z 2 do 4, wznowienie, handel, dwa zlecenia czasowe, epilog i przywołanie pomocnika. CLI wykonało i odtworzyło 133 komendy tego przebiegu do zwycięstwa z 40 PŻ. Walidator sprawdził 10 000 seedów mapy.

**Regresje.** Build produkcyjny i 136 testów Vitest zakończyły się powodzeniem. W przebiegach Chromium przeszło 27 przypadków Playwright. Dwa opcjonalne przypadki wymagające lokalnych raportów 3C pozostały pominięte.

<details>
<summary>Polecenia użyte we wbudowanym ImageGen</summary>

**Portrety**

> Stylized concept game asset. A perfectly regular 4 columns by 3 rows sprite atlas, exactly twelve separate painted gothic dark fantasy VIGNETTE PORTRAITS, each isolated in the center of its own equal cell on genuine transparent alpha, abundant 12% empty padding all around every cell, no frames and no text. Center each figure precisely within its own quadrant of the grid, no overlap. Landscape 4:3 canvas. All are roughly square close-up head and shoulders with readable silhouettes, textured 1990s dark fantasy box-art illustration, naturalistic oil paint, haunted Polish pine forest, amber bronze with hints of blue-grey. Order row 1 left to right: weary female human wanderer in dark wool and a leather cape, skeletal bronze-masked abbot with a tall broken mitre and antlers, black wolf with yellow eyes, small pale wolf snarling. Row 2: thorn-and-branch humanoid revenant, heavy helmeted rusted knight, ragged hooded village wraith, hunched witch with yew twig staff. Row 3: black grave moth with broad wings, bronze-faced choir spectre holding a handbell, animated tangled bone-and-root golem, haunted cloaked torchbearer with tiny warm flame. Only these twelve characters in this exact order. Transparent between and behind figures. No UI, labels, gridlines, typography, logos or decorative borders.

**Tło mapy**

> Stylized concept game asset. Wide aerial overhead forest floor texture for a gothic dark fantasy tactical map. An unbroken canopy of very dark charcoal-green ancient black pines, thin silver mist, hints of cold moss-covered rocks and scattered roots, dense soft edge shadows, subdued deep olive, charcoal and muted sepia. Restrained fine brush texture, dark medieval oil landscape painting, even visual weight, minimal contrast, a dim unobtrusive backdrop behind a bright overlay of tiles. No central object or trail, no borders, no interface, no lettering. Aspect 3:2 landscape.

</details>

## Poprawki po playteście · „Gdy stanęły pompy” v8

- Mapa pokazuje misję główną złotym rombem z flagą, a poboczną błękitnym kołem ze zwojem. Przy misjach czasowych widać zegar. Legenda objaśnia symbole, a podpowiedź na znaczniku pokazuje nazwę, rodzaj i stan misji.
- Bazowa energia rośnie z 2 do maksymalnie 3 za pomocą istniejącego limitu `rules.maxEnergy`. Płatne wybory w rozdzielni leczą odpowiednio do 12 i 8 PŻ oraz zapewniają przewagę na początku finału. Nadal mogą zwiększyć energię gracza, który wcześniej pominął kondensator.
- Potwierdzenie poświęcenia wymienia skutki i informuje, że zastępują zwykłe działanie karty. Zwykłe zagranie „Rozładuj akumulator” daje +1 energii w bieżącej turze.
- Pokonanie Regulatora od razu otwiera epilog i podsumowanie, bez nagrody. Nowe wyprawy używają v8, a zapisane wyprawy v7 wczytują zarchiwizowaną konfigurację. [Konfiguracja v8](../adventures/sluice-below.json) · [Archiwum v7](../adventures/legacy/sluice-below-v7.json)

**Weryfikacja.** Przeszło 30 powiązanych testów Vitest, trzy testy Playwright w Chromium i build produkcyjny. Na seedach mapy i walki `45/17` sprawdzono znaczniki i kartę. Pełne przejście w przeglądarce użyło seedów mapy, walki i decyzji `845000/2377838745/2685914231`. Zwycięstwo otworzyło epilog z kwotą złota sprzed rozstrzygnięcia walki. Wpływ limitu energii na odczucie siły postaci pozostaje do sprawdzenia w następnym playteście.

## Etap 5E zakończony · wyprawa gotowa do playtestu

„Gdy stanęły pompy” v7 ma sześć rozdziałów w pięciu fazach. Trasa ma dwa przelotowe obejścia, drabinę skracającą drogę, ryzykowne odnogi oraz trzy misje liczące ruchy, w tym powroty. Zalanie rośnie przy odkrywaniu podziemi i po niektórych porażkach celów walki. Otwieranie odpływów i wykonane zlecenia obniżają poziom. Progi ograniczają odpoczynek lub dostęp do skrytek. Wydarzenia pokazują koszt, znane szanse i wynik. Można wykorzystać efekty posiadanych kart kosztem wyłączenia wybranej kopii z następnej walki. Kolejni handlarze pamiętają stan wizyt i preferują towary rzadziej pokazywane. W oknie handlu da się porównać wyposażenie, odczytać właściwości kart i przejrzeć własną talię. Finał zachowuje przywołania, a decyzje i cele poboczne wpływają na otwarcie walki oraz losy postaci w epilogu. [Konfiguracja v7](../adventures/legacy/sluice-below-v7.json) · [Archiwum v6](../adventures/legacy/sluice-below-v6.json)

### Porównanie 5D i 5E

Próba sparowana na mapach `835000–835031`, strategia `balanced`, poza walką polityka `competent`. Średnie eksploracji, walk, tur i zasobów dotyczą zwycięskich wypraw planera.

| Miara | 5D | 5E |
| --- | ---: | ---: |
| Komnaty na mapie | 20–22 | 47 |
| Najkrótsza trasa do finału | 12–14 | 27 |
| Odwiedzone komnaty | 13,23 | 33,53 |
| Walki | 5,00 | 12,25 |
| Tury walk, łącznie | 19,13 | 42,84 |
| Karty w talii na końcu | 10,84 | 11,22 |
| Zakupy | 1,81 | 5,19 |
| Odzyskane PŻ | 17,32 | 55,72 |
| Zwycięstwa planera | 31/32 | 32/32 |
| Zwycięstwa zachłannego | 29/32 | 30/32 |

W 5E planer ukończył wszystkie trzy zlecenia w każdej z 32 wypraw. Na mapach `845000–845015` profile `cautious` i `explore` wygrały po 16/16, a `rush` 5/16. W tych profilach zwycięstwa obejmowały 27–36 odkrytych komnat. Profil eksplorujący użył poświęcenia 59 razy. Na mapach `846000–846015` przy wymuszonych taliach Mechanik, Goniec i Grodziowy wygrali odpowiednio 16/16, 15/16 i 16/16. Seria 160 wypraw 5E miała 17 obserwowanych zestawów przeciwników w głównym porównaniu i zero anomalii technicznych. Końcowe zalanie wyniosło od 2 do 21 w badanych profilach, zależnie od odwiedzin, wykonanych zleceń i otwierania odpływów.

**Różnica botów w 5D.** Zachłanny bot tracił średnio 8,84 PŻ na walkę wobec 13,00 w 5C. Każda porażka obu botów w 5C i 5D nastąpiła w finale, przy identycznej definicji bossa. Na wspólnych seedach zamiana samych talii startowych zwiększyła wynik zachłannego w 5C z 12 do 18 zwycięstw i obniżyła go w 5D z 29 do 22. Startowa karta ogłuszenia i zmieniony przebieg przed finałem oba przyczyniły się do zmniejszenia różnicy.

**Weryfikacja.** Przeszło 133 testów Vitest, 24 testy Playwright w Chromium, oba buildy, kontrolny scenariusz bota i 10 000 seedów walidacji mapy. Dwa testy historycznych raportów 3C pozostały pominięte. Przebieg 244 komend odtworzył się do zwycięstwa. Pełne przejście Playwright na seedach `845000/2377838745/2685914231` obejmowało ruch po mapie, zlecenia, karty eksploracyjne, handel, cele walki, wznowienie zapisu oraz epilog. Osobny test sprawdził podgląd talii i położenie okna sklepu względem wyposażenia.

**Otwarte kwestie playtestu.** `prepare` na próbie 120 symulacji (35 treningowych, 35 holdout, 10 na rozmiar talii, jedna iteracja i 64 seedy walidacyjne) dał **FAIL** przy 73,33% wygranych kompetentnych strategii, liczbie zakupów powyżej przedziału 1–3,8 i rozpiętości 50 p.p. na stałych taliach 3–7 przy progu 25 p.p. Polityka `balanced` kończyła zwycięstwa z około 135 złota w zapasie i pomijała poświęcenie w głównej serii. Porównanie mierzy przebieg rozgrywki. Aktywny czas człowieka i odczuwalne tempo pozostają do pomiaru w przedziale docelowym 30–60 minut. [Arkusz playtestu](PLAYTEST.md)

## Etap 5D zakończony · taktyka i cele poboczne

„Gdy stanęły pompy” v6 zachowuje talie po 10 kart i ekonomię 5C. Każda talia otrzymała kartę z ogłuszeniem, bo w pierwszej próbie bot ani razu nie zagrał jej z puli nagród. Brama nocnej zmiany wymaga osłony Igi, Hala przekaźnika daje nagrodę za szybkie pokonanie operatora, a Winda konserwacyjna pozwala przerwać uderzenie tłoka. W Korytarzu zaworów nadzorca osłania, wzmacnia i leczy załogę. Liczba użyć leczenia, regeneracji i przywołań jest ograniczona konfiguracją. [Zasady walki](GAME_RULES.md#współpraca-i-zakłócanie)

### Próba kontrolna

32 sparowane wyprawy na seedach mapy `835000–835031` ze strategią `balanced` i polityką `competent` poza walką.

| Miara | 5C | 5D |
| --- | ---: | ---: |
| Zwycięstwa planera | 30/32 | 31/32 |
| Zwycięstwa polityki zachłannej | 12/32 | 29/32 |
| Tury na walkę planera | 3,62 | 3,83 |
| Utrata PŻ na walkę planera | 9,51 | 7,34 |
| Średnie końcowe PŻ planera | 18,66 | 23,09 |
| Różne zagrane karty na wyprawę | 11,38 | 11,09 |
| Udział trzech najczęściej granych kart | 43,5% | 45,3% |
| Mediana czasu 32 wypraw, 6 rozgrzanych prób | 352 ms | 608 ms |

Planer osiągnął 25/32 ochron Igi, 21/32 przerwanych alarmów i 17/32 zatrzymanych uderzeń tłoka. Ogłuszenie powiodło się w 39/62 prób, przekierowanie w 29/47, a przerwanie w 10/13. Łącznie wykonano 122 próby na 1549 zagrań. Planer rozpatrywał średnio 21,17 stanów na decyzję wobec 17,62 w 5C, bez dojścia do limitu i bez anomalii. Rozlicza obie gałęzie jednej niepewnej akcji w sekwencji i po komendzie planuje ponownie z rzeczywistej obserwacji.

Na `832000–832023` wybrano bazowe szanse 100% dla przerwania, 85% dla ogłuszenia i 80% dla przekierowania, przed korektą poziomu. Warianty ze zmianą o −15 lub +15 p.p. dały odpowiednio 20/24 i 24/24 zwycięstw wobec 22/24 w wybranym. Po wyłączeniu zakłóceń przy tych samych spotkaniach zwycięstwa wyniosły 23/24, ochrona Igi spadła z 19 do 13 sukcesów, a zatrzymanie tłoka z 14 do 8. Zakłócenia pomagają w celach i ograniczają obrażenia.

### Weryfikacja

Sparowany benchmark `837000–837023` pokazał, że stałe talie 3–7 kart służą jako próba skrajna. Wymuszają stały rozmiar, przez co pomijają dopływ nowych kart. Ochrona Igi udała się w 0–11/24 prób zależnie od stałego rozmiaru i w 17/24 przy startowej dziesiątce z rozwojem talii. Ograniczony `prepare` dał **FAIL** przy 34,55% zwycięstw w holdoucie dostrajanej konfiguracji i różnicy 37,5 p.p. między rozmiarami. Obowiązywały progi 40–60% i 25 p.p.

Sprawdzono 128 testów Vitest, 23 Playwright w Chrome, oba buildy, 256 seedów mapy, kontrolny scenariusz bota i replaye 5C oraz 5D. Pełna rozgrywka przeglądarkowa na seedzie `835002` obejmowała wszystkie typy dodatkowych celów, odczyt szans, udane i nieudane zakłócenie, wynik celu, zapis oraz finał. Dwa opcjonalne przypadki historycznych raportów 3C pozostają poza standardową próbą.

## Etap 5C zakończony · energia, nagrody i poświęcenie

„Gdy stanęły pompy” v5 ma trzy talie po 10 kart i dobór 5 kart. Wydarzenia w Dyżurce i Rozdzielni oferują bazową energię 2 → 3 → 4 za 5 i 8 złota. Pierwsze gwarantuje kartę akumulatora. Deszcz ługu trafia do puli nagród za walki. Oznaczoną kopię z ręki można poświęcić raz na walkę po potwierdzeniu. Efekt kosztuje 0 energii, a kopia znika z talii wraz z ulepszeniami. Ulepszenie kosztuje 5 złota co drugie zwykłe zwycięstwo, z limitem dwóch na kopię. Regulator Nurtu ma 98 bazowych PŻ i silniejsze ataki. [Zasady gry](GAME_RULES.md#walka-i-talia)

Próby Balance Lab i runnera na wspólnych seedach mapy `830500–830515` używały profilu `balanced/planner/competent`. Na wyjściowych statystykach wrogów warianty 8, 10 i 12 kart z progresją energii dały odpowiednio 9,44, 11,25 i 11,69 różnych zagranych kart na wyprawę oraz 21, 29 i 26 przyjętych nagród z 64. Dla 10 kart stałe 2 i 3 energii dały 4,80 i 3,09 tury na walkę. Progresja dawała 3,15 tury i 36,69 końcowych PŻ, więc podniesiono trudność finału. Mocniejszy testowany finał dał 19/32 zwycięstw i 6,41 końcowych PŻ na `831000–831031`.

Cena 2 złota po każdej walce dała 64/64 zakupów w teście ośmiu kart, a 12 złota co drugą 0/32. Dla dziesięciu kart cena 6 złota po każdej walce dała 30/64 zakupów przy obu limitach, 2 i 3. Wybrane 5 złota co drugą walkę dało 29/32 zakupów na wspólnych seedach, pozostawiając mniej przerw na ulepszenia.

| Miara | 5B, 16 wspólnych seedów | 5C, te same seedy | 5C, 32 nowe seedy |
| --- | ---: | ---: | ---: |
| Zwycięstwa | 16/16 | 16/16 | 30/32 |
| Przyjęte darmowe karty | 0/64 | 26/64 | 51/128 |
| Różne zagrane karty na wyprawę | 4,56 | 11,56 | 11,34 |
| Średnie tury na walkę | 4,15 | 3,74 | 3,69 |
| Średnie końcowe PŻ | 14,69 | 20,44 | 17,31 |
| Średnia wielkość końcowej talii | 5 | 11,63 | 11,75 |
| Poświęcenia | 0 | 16 | 27 |

Na nowych seedach `832000–832031` bot kupił 55/64 ulepszeń, we wszystkich próbach osiągnął 4 energii i nie wystąpiły anomalie symulacji. `prepare` na osobnej ograniczonej próbie dał **FAIL** przez różnicę 37,5 p.p. między rozmiarami talii w benchmarku 3–7, przy progu 25 p.p. Wygrywalność holdoutu wyniosła 58,2%.

Weryfikacja obejmuje 122 testy Vitest, 22 Playwright w Chrome, build gry i Balance Lab oraz walidację 256 seedów mapy. Standardowy przebieg Playwright pomija dwa opcjonalne testy historycznych raportów 3C. Pełna wyprawa na seedzie `832003` sprawdziła oba wydarzenia energetyczne, przyjęcie i pominięcie nagrody, ulepszenie, anulowanie i zatwierdzenie poświęcenia oraz wznowienie zapisu. CLI odtworzył wszystkie 95 komend replayu v4.

## Etap 5B zakończony · wielokrotne ulepszanie kart

„Gdy stanęły pompy” v4 oferuje ulepszenie po każdym zwykłym zwycięstwie i rozstrzygnięciu dotychczasowej nagrody karcianej. Wybiera się kopię z talii, porównuje aktualną kartę z wynikiem i zatwierdza jedną z maksymalnie trzech zgodnych opcji za 2 złota. Oferta pozostaje stała po powrocie do wyboru i po wznowieniu gry. Limit domyślny wynosi trzy ulepszenia na kopię. Mechanika używa efektów 5A, a ulepszenia i tożsamość kopii pozostają w zapisie, podczas walk i w replayu. Sprężyna powrotna +3 łączy Oczyszczenie, 8 obrony i 3 kontry przed uwzględnieniem wyposażenia. [Zasady ulepszania](GAME_RULES.md#ulepszanie-kart)

Kompetentny bot porównuje skutki dla aktualnej talii, energii i wyposażenia z wydatkiem oraz widocznymi okazjami u handlarza. Planer rozróżnia kopie tej samej definicji. Balance Lab ma przełącznik ulepszeń, parametry limitu, częstotliwości i ceny oraz metryki okazji, zakupów, rozkładu, koncentracji, zagrań i kompozycji ulepszeń. Nowe replaye mają reguły v3. Pełne replaye 5A z regułami v2 pozostają weryfikowalne. [Metryki i zgodność](BALANCE_LAB.md#analiza-ulepszeń)

### Próba kontrolna

32 sparowane wyprawy `balanced/planner/competent` na limit, seedy mapy `830500–830531`. Każdy wariant rozegrał 160 walk i miał 128 zwykłych okazji według harmonogramu oraz 128 nagród karcianych. Limit 0 nie wyświetla ofert ulepszeń. Pozostałe limity wyświetliły po 128 ofert w budżecie. Wynik limitu 0 odtworzył wygrywalność i użycie kart z porównania 5A.

| Miara | Limit 0 | Limit 1 | Limit 2 | Limit 3 |
| --- | ---: | ---: | ---: | ---: |
| Zwycięstwa | 32/32 | 32/32 | 32/32 | 32/32 |
| Średnie tury na walkę | 4,80 | 4,09 | 4,07 | 4,07 |
| Średnia utrata PŻ na walkę | 11,26 | 8,61 | 8,69 | 8,69 |
| Średnie PŻ przed bossem | 42,41 | 42,38 | 42,25 | 42,25 |
| Średnie PŻ po walce | 29,32 | 32,17 | 32,01 | 32,01 |
| Średnie końcowe PŻ | 9,34 | 16,06 | 14,91 | 14,91 |
| Średni rozmiar końcowej talii | 5 | 5 | 5 | 5 |
| Różne zagrane karty na wyprawę | 4,41 | 4,06 | 4,50 | 4,50 |
| Pominięte darmowe karty | 119/128 | 123/128 | 124/128 | 124/128 |
| Udział trzech najczęściej granych kart | 84,66% | 87,66% | 85,48% | 85,48% |
| Kupione ulepszenia | 0 | 103 | 128 | 128 |
| Łączne złoto wydane na ulepszenia | 0 | 206 | 256 | 256 |
| Mediana czasu 32 symulacji | 95,2 ms | 100,9 ms | 105,5 ms | 103,1 ms |

Mediany po rozgrzewce obejmują po sześć pomiarów runnera z przeplatanymi limitami, bez zapisu replay i audytu. Limit 3 dodał ok. 8,3% kosztu względem 0. Przy domyślnych politykach profil defensywny wygrał odpowiednio 25/26/27/27 wypraw, ostrożny 22/26/28/28, eksploracyjny 18/29/26/25, ofensywny 2/7/6/6, szybki 2/8/8/8, a losowy 0/0/0/0. Różnice opisują te próby i konfiguracje polityk.

Długa dźwignia z Powłoką z ługu i przebiciem pozostała w 30 taliach w głównych próbach limitów 2 i 3. Zagrano ją 229 z 320 razy, gdy była w ręce. Jej definicja odpowiadała za 57,12% zagrań przy limicie 3. Ulepszenia poprawiły wynik walk, a bot częściej rezygnował z nowych kart. Podwyższenie limitu z 2 do 3 nie zmieniło decyzji głównego profilu. Przy limicie 3 polityki koncentracji i rozkładania wykonały po 128 ulepszeń. Udział najczęściej ulepszanej kopii wyniósł odpowiednio 50,00% i 44,53%, przy 15,09 i 15,84 końcowych PŻ. W kolejnych próbach warto porównać mniej atrakcyjne dla małych talii warianty cen i użyteczność nagród dla talii startowych o różnej sile.

### Weryfikacja

120 testów Vitest, 23 Playwright, build gry i Balance Lab oraz walidacja 256 seedów mapy. W Chrome zatwierdzono trzy ulepszenia jednej Sprężyny powrotnej, odświeżono zapis i zagrano ulepszoną kopię przed zwycięstwem. CLI zweryfikował replay v4 z 78 komendami oraz replay 5A z 80 komendami. W 344 próbach jakościowych nie było anomalii. Audyt potwierdził 162 z 178 okien walki dla głównego profilu i nie wykazał jednoznacznego błędu. Ograniczony `prepare` dał **FAIL** przy 61,9% zwycięstw holdoutu wobec progu 60%. W 128 symulacjach przygotowawczych nie wystąpiły cykle. Progi i parametry balansu poza mechaniką ulepszeń pozostały na poziomie z 5A.

## Etap 5A zakończony · efekty bojowe i poziomy przeciwników

„Gdy stanęły pompy” v3 używa wspólnego resolvera kart i zamiarów. Obok istniejących obrażeń, przebicia, obszaru, Trucizny, Osłabienia, Podatności, Siły, obrony, kontry, leczenia, energii i dobierania działają osobne trafienia, niszczenie obrony, Regeneracja oraz Oczyszczenie. Cios w przegub usuwa do 4 obrony i przebija. Uderzenie przekładni trafia dwukrotnie. Opatrunek z torby łączy natychmiastowe leczenie z Regeneracją. Płukanie awaryjne oczyszcza i daje obronę. Wrogowie mają poziomy 1–5. Chwytak uderza seriami, Mierniczy zatruwa, Automat się regeneruje, Zamykacz buduje 12 obrony i osłabia bohatera, a Regulator zachowuje drugą fazę z posiłkami. [Zasady walki](GAME_RULES.md#walka-i-talia)

Balance Lab pokazuje zastosowanie i faktyczne skutki efektów, wyniki walk według poziomu początkowej grupy oraz odsetki zagrań względem pojawień karty w ręce i względem grywalnych pojawień. Silnik zapisuje replay z regułami v2. Odtwarzanie wcześniejszych zapisów komend z regułami v1 zgłasza niezgodną wersję. Wznowienie zwykłej gry wczytuje zarchiwizowaną konfigurację wyprawy v2, a starszy zapis wyprawy v1 korzysta z istniejącej migracji do v2. [Metryki i zgodność](BALANCE_LAB.md#efekty-i-dostępność-kart)

### Porównanie na wspólnych seedach

Strategia `balanced`, walka `planner`, eksploracja `competent`, 32 trójki seedów z mapami `830500–830531`. Oba warianty rozegrały po 160 walk. Kolumna v2 pochodzi z kodu sprzed 5A.

| Miara | Przed · v2 | Po · v3 |
| --- | ---: | ---: |
| Zwycięstwa | 32/32 | 32/32 |
| Średnie tury na walkę | 4,84 | 4,80 |
| Średnia utrata PŻ na walkę | 9,74 | 11,26 |
| Średnie końcowe PŻ | 10,53 | 9,34 |
| Różne zagrane karty w serii / średnio na wyprawę | 7 / 4,66 | 6 / 4,41 |
| Udział trzech najczęściej granych kart | 83,50% | 84,66% |
| Pominięte darmowe nagrody karciane | 115/128 · 89,84% | 119/128 · 92,97% |
| Czas runnera na 32 wyprawy | 95,7 ms | 106,1 ms |

Czas runnera wzrósł o 10,8%. Wynik to środek dwóch median dla każdego wariantu. Kolejność uruchomień Node 22.22.3 była v2, v3, v3, v2. Każdy proces miał rozgrzewkę i sześć mierzonych przebiegów, bez audytu i zapisywania replayów.

We wszystkich 32 automatycznych próbach bot wybrał Grodziowego. Długa dźwignia dawała 44,18% zagrań i była użyta przy 391/774 pojawień w ręce przed zmianą. Po zmianie wartości to 48,67% i 422/768. Dodatkowe próby wymuszające starter, po 16 wspólnych seedów na talię, dały dla Mechanika 15 → 16 zwycięstw, Gońca 11 → 10, a Grodziowego 16 → 16. W próbie Mechanika Cios w przegub zdjął 147 obrony w 71 zagraniach, a Płukanie usunęło 49 statusów w 120 zagraniach. Regeneracja z Opatrunku zwróciła Gońcowi 263 PŻ. W serii głównej Trucizna wrogów odebrała 192 PŻ, a ich Regeneracja odzyskała 46 PŻ.

### Weryfikacja i gotowość

- 112 testów Vitest, 23 Playwright w Chrome, build gry i Balance Lab oraz walidacja 256 seedów mapy przeszły. Przeglądarka przeszła wyprawę od startu do finału z odświeżeniem podczas walki. W oddzielnej walce potwierdzono ekranowy podgląd przebicia i niszczenia obrony po wykonaniu komendy. Replay CLI i Lab odtworzył 80 komend scenariusza `1280785754/2784433632/17` i zwycięstwo z 5/46 PŻ.
- 344 uruchomienia jakościowe zakończyły się bez anomalii technicznych. W próbce 8 wypraw produkcyjnych `planner/competent` audyt sprawdził faktyczne decyzje w 192 z 208 okien i nie wykazał jednoznacznego błędu. Porównanie z eksploracją `legacy` dało planerowi 0 pominiętych zwycięstw i 0 możliwych do uniknięcia śmierci, przed zmianą w 792 turach i po zmianie w 795. Z tą samą eksploracją planer wygrał 32 → 26 wypraw, a bot zachłanny 24 → 14. Bot zachłanny pominął 3 → 6 zwycięstw i miał 3 → 6 możliwych do uniknięcia śmierci.
- Ograniczony `prepare` dał **FAIL** przy 61,9% zwycięstw holdoutu wobec progu 60%. Próba objęła 128 symulacji i zero cykli. Progi i aktywna konfiguracja pozostały zdefiniowane przez projekt. Dominację Długiej dźwigni i wyniki Gońca warto uwzględnić w dalszej ocenie balansu.
- Resolver i kontrakty danych są gotowe do 5B. Planer prognozuje bieżącą turę i wycenia pozostały czas efektów. Przyszłe dobieranie oraz nieogłoszone zamiary pozostają zakryte. Skutki okresowe są rozliczane w raportach per efekt, bez przypisywania kolejnych taktów do pojedynczej karty.

## Etap 4D zakończony · odtwarzanie i diagnostyka

Zakładka **Rozgrywki** odczytuje wyniki jednostkowe eksperymentów i zapisane przykłady 3C. Pełny JSON z gry lub CLI można odtworzyć z weryfikacją stanu po każdej komendzie. Panel pokazuje mapę, walkę, oś zdarzeń i klikalny wykres PŻ. Rekonstrukcja pojedynczej wyprawy korzysta z jej konfiguracji i seedów oraz porównuje dostępne metryki z raportem. Przewijanie korzysta z obserwacji zapisanych po jednorazowej weryfikacji. Analiza uruchamiana osobno korzysta z planera, oceny decyzji poza walką i niezależnego audytu. [Instrukcja, formaty i ograniczenia](BALANCE_LAB.md)

**Weryfikacja.** Przeszły buildy gry i panelu, 98 testów Vitest i 22 Playwright. Sprawdzono rzeczywisty eksport gracza, złą wersję i rozbieżność stanu, kontrprzykład 3C oraz rekonstrukcję z raportu eksperymentu. Kontrolny replay stacji pomp v2 na seedach mapy, walki i bota `1280785754/2784433632/17` z `greedy/legacy` zakończył się po 87 komendach zwycięstwem z 7/49 PŻ i 27 złota. Stan panelu odpowiadał odczytowi CLI. Zrzuty przy 1440 px zapisano lokalnie w `test-results/balance-lab-4d-screenshots/`.

**Gotowość.** Infrastruktura umożliwia kontrolowanie nowych efektów przez testy silnika, próby na wspólnych seedach i analizę odtworzonych decyzji. Zmiany rozstrzygania komend, generatora lub RNG wymagają kontroli kompatybilności zapisów i świadomej decyzji o wersji reguł. Audyt nadal może kończyć się na granicach widocznej informacji.

## Etap 4C zakończony · historia i porównania

Zakładka **Historia** udostępnia wyszukiwanie, filtry, sortowanie, edycję nazwy i notatki oraz otwieranie zapisanych wyników. Konfigurację można wczytać do formularza lub ponowić zadanie na zapisanych seedach pod nowym identyfikatorem. Porównanie obejmuje od dwóch do pięciu serii eksperymentalnych, z wyborem punktu odniesienia, tabelą różnic, zgodnością konfiguracji i histogramami o wspólnych przedziałach. Eksport obejmuje pełny JSON, CSV i zwięzły Markdown do pobrania lub skopiowania. [Instrukcja i zasady porównywania](BALANCE_LAB.md)

**Weryfikacja.** Przeszły buildy gry i panelu, 96 testów Vitest oraz 19 Playwright. Próby stacji pomp v2 po cztery wyprawy sprawdziły cztery zgodne trójki seedów od `830600` oraz zero wspólnych z zakresem od `830620`. Powtórzenie wariantu ×1,5 złota zachowało seedy i wyniki jednostkowe pod nowym identyfikatorem. Sprawdzono filtrowanie, zgodność wartości z raportem, eksport, schowek i odczyt wcześniejszych raportów. Zrzuty przy 1440 px zapisano lokalnie w `test-results/balance-lab-4c-screenshots/`.

**Zakres danych.** Raporty 4B bez pomiarów jednostkowych wspierają porównania zbiorcze. Pary i wspólne histogramy wykorzystują kompaktowe wyniki zapisane przez 4C. Wersja reguł pozostaje nieznana dla raportów, które jej nie zapisały.

## Etap 4B zakończony · lokalne eksperymenty

Zakładka **Eksperymenty** uruchamia istniejący runner w wątku Node. Można dobrać strategię, polityki, seedy i zmienić parametry ekonomii, bohatera, zwykłych wrogów i bossa. Panel pokazuje wykonane wyprawy, czas i status, pozwala anulować zadanie oraz otworzyć zapisany raport w zakładkach analitycznych. Konfiguracje prób są izolowane w pamięci. Raporty zapisują efektywną konfigurację i seedy bez pełnego dziennika komend. [Instrukcja i format raportów](BALANCE_LAB.md)

**Próba kontrolna.** Stacja pomp v2, 32 pary od seedu mapy `830500`, strategia `balanced`, walka `planner`, eksploracja `competent`. Mnożnik złota z nagród ×1,5 dał średnio 102,69 wobec 66,72 zdobytego złota, 41,09 wobec 24,00 wydanego i 18,50 wobec 10,53 końcowych PŻ. Oba warianty wygrały 32/32 wypraw, bez anomalii. Worker przeliczył 64 wyprawy i przygotował agregaty w 0,63 s. Pełne agregaty bazowe były zgodne z CLI. Próba anulowania zapisała 5 z 1024 uruchomień ze statusem „Anulowany”.

**Weryfikacja.** Przeszły buildy gry i panelu, 94 testy Vitest i 18 Playwright. Sprawdzono rzeczywisty eksperyment, odczyt raportów 3C i prepare oraz regresję gry. Zrzuty formularza i wyniku znajdują się w `test-results/balance-lab-4b-screenshots/`.

**Etap 4C.** Rozbudowa porównań historycznych, z widoczną zgodnością konfiguracji, seedów, polityk i mianowników prób.

## Etap 4A zakończony · Balance Lab

`npm run balance-lab` otwiera lokalny panel pod adresem `http://127.0.0.1:4174`. Panel odczytuje raporty jakości 3C i `prepare`. Pokazuje przegląd z histogramami i kwartylami, walkę, karty i talie, ekonomię, eksplorację oraz jakość botów. Wybór serii rozdziela rzeczywiste wyprawy od diagnostyki syntetycznej. Werdykt kryteriów balansu ma osobny status od anomalii technicznych. [Uruchamianie, źródła i brakujące miary](BALANCE_LAB.md)

**Weryfikacja.** Przeszły build gry i osobnego frontendu Balance Lab, 88 testów Vitest oraz 15 testów Playwright (12 gry i 3 panelu) w lokalnym Chromium. Seria `competent` w raporcie głównym 3C miała 192 ukończone wyprawy od seedu mapy `830500`. Histogram zdrowia końcowego obejmował wszystkie 192 wyniki. Sprawdzono zmianę raportu, wybór scenariusza syntetycznego, odświeżanie i stany błędów. Obejrzano zrzuty 1280, 1440 i 1920 px, zapisane lokalnie w `test-results/balance-lab-screenshots/`. Produkcyjny build gry korzysta z osobnego punktu wejścia.

**Kontynuacja.** Odczyt raportów stał się podstawą uruchamiania i przeglądania eksperymentów w etapie 4B.

## Etap 3C zakończony · wiarygodność symulacji

Po poprawkach `planner/competent` wygrał 192/192 i 96/96 wypraw stacji pomp v2 na niezależnych zakresach od `830500` i `860500`. Przed finałem miał średnio 99,37% i 99,44% maksymalnych PŻ. W obu seriach diagnostyka sprawdziła 927 z 1007 fragmentów walki na 40 wyprawach i wykryła 0 jednoznacznych błędów. Planer osiągnął limit w 0/13 635 decyzji. Dwie poprawki planera dotyczą PŻ przy pewnych zwycięstwach i rozliczenia trucizny przed zamiarami wroga. Poprawiono też wycenę zestawu zakupów, gdy zmienia się kolejność ofert. Regresje sprawdzono na pierwotnych odtworzeniach i nowych seedach. [Metoda, wyniki i przykłady](SIMULATION_QUALITY.md)

Małe talie szybciej odnawiają dostęp do tych samych kart. Kontrolowana rodzina z trzema kartami wygrała 53/72 wypraw, rdzeń pięciu 70/72, a dwie talie siedmiokartowe 70/72 i 71/72. W produkcji częstsze przyjmowanie nagród skracało walki, a rezygnacja ze wszystkich darmowych kart zachowała komplet zwycięstw w obu próbach. Wyższe wydatki poprawiły średnie zdrowie końcowe o ponad 8 PŻ w obu próbach, a oszczędzanie na usługach handlarza zwiększyło liczbę porażek. Eksploracja odnóg na stacji pomp podniosła końcowe PŻ kosztem dodatkowych tur. Na syntetycznej, rozgałęzionej mapie pogorszyła wygrywalność z 59/72 do 29/72 i z 33/72 do 5/72 przy starcie z małą liczbą PŻ i bez złota.

`prepare` dał `FAIL` w po 2352 próbach na profil na neutralnej konfiguracji. Rozpiętość wyników między rozmiarami wyniosła 5,06 pkt proc. z aktualnymi politykami `planner/competent` i 6,55 pkt proc. z domyślną rotacją przy kryterium maksymalnie 25 pkt proc. Powodem obu wyników FAIL była wygrywalność powyżej docelowych 60%, odpowiednio 288/288 i 175/288. Wybór polityki i składu talii wpływa na odczyt. [Raport prepare](SIMULATION_QUALITY.md#ponowny-wynik-prepare)

**Weryfikacja.** Przeszły build, 85 testów Vitest i 12 Playwright z lokalnym Chromium. Próby główna i potwierdzająca objęły 4552 uruchomienia bez anomalii technicznych, z osobnymi grupami dla rzeczywistej wyprawy i konfiguracji diagnostycznych. Te raporty stanowią źródło rozkładów i mianowników pokrycia dla etapu 4A. Analiza trudności dla ludzi nadal wymaga prób z graczami. [Raport maszynowy](../reports/quality-3c/main/quality.json) · [Plan etapów](../ROADMAP.md#fundamenty-boty-i-diagnostyka)

## Etap 3B zakończony · decyzje poza walką

`balanced` korzysta z polityki `competent` poza walką i planera z etapu 3A w walce. `--expedition-policy legacy` przywraca wcześniejsze priorytety. Wcześniejszy bot oceniał karty głównie według wartości bazowej, otwierał kolejne oferty według typu i nie porównywał kosztu z przewidywaną korzyścią przed otwarciem okna kupna. Nowa polityka ocenia wkład karty w bieżącą talię, porównuje dostępne zakupy oraz wycenia ryzyko wydarzenia i dalszej trasy. Obserwacja daje kierunek śladu i ukrywa identyfikator nieodkrytego celu rozdziału, oznaczenie miejsca misji i przyszły epilog wydarzenia. [Polecenia i metodologia](BALANCE_RULES.md#polityka-poza-walką)

**Pełne wyprawy.** Stacja pomp v2, 64 pary z seedami mapy `200000–200063`, obie polityki z `planner`, Node 22.22.3. W obu seriach 64/64 wypraw dotarło do finału. Każda statystyka na wyprawę obejmuje wszystkie 64 wyniki danej polityki. Nawiasy podają minimum i maksimum na wyprawę, a dla czasu minimum i maksimum w sześciu mierzonych seriach po 64 wyprawy.

| Miara | `legacy` | `competent` |
| --- | ---: | ---: |
| Wygrane | 61/64 | 64/64 |
| Średnie PŻ przed bossem | 43,47 (34–49) | 42,58 (39–46) |
| Średni odsetek maks. PŻ przed bossem | 97,56% (79,07–100%) | 99,23% (95,35–100%) |
| Końcowa talia na wyprawę | 7,47 (5–9) | 5,00 (5–5) |
| Odkryte komnaty na wyprawę | 13,02 (12–14) | 13,02 (12–14) |
| Złoto wydane na wyprawę | 33,56 (15–49) | 22,33 (9–37) |
| Złoto pozostające na wyprawę | 41,75 (3–65) | 55,08 (41–66) |
| Zakupy łącznie, zakres na wyprawę | 136 (1–3) | 123 (1–3) |
| Pominięte nagrody łącznie, zakres na wyprawę | 98 (0–4) | 240 (3–4) |
| Anulowane oferty łącznie, zakres na wyprawę | 203 (0–10) | 0 (0–0) |
| Zdominowane decyzje poza walką | 100/2216 | 0/1617 |
| Wyprawy z powtórzeniem przejścia bez postępu lub cyklem | 0/64 | 0/64 |
| Mediana czasu serii 64 wypraw | 156,92 ms (149,71–175,68) | 166,05 ms (151,98–193,58) |

Na 61 seedach wygrały oba boty, na trzech tylko `competent`. Oba odkryły ten sam zbiór komnat na 64/64 seedach. Na serię przypadają 833 odkryte komnaty z wejściami i finałami, w tym 256 zwykłych walk, 192 wydarzenia, 128 miejsc odpoczynku i 64 skrzynie. Wszystkie 100 wykrytych decyzji zdominowanych dotyczyło otwierania płatnej oferty sprzętu bez poprawy statystyk. Obie serie zakończyły każdą wyprawę zwycięstwem lub porażką. Mediana przeplatanej serii wzrosła o 5,8%. Wstępny pomiar sprzed implementacji dał 61/64 zwycięstw i medianę 163,73 ms w sześciu seriach (148,49–195,30 ms).

**Te same migawki.** Z ośmiu zweryfikowanych odtworzeń seedów `200000–200003` porównano 243 kroki poza walką, z możliwymi powtórzeniami prefiksów. W 72 rozbieżnościach stwierdzono 10 decyzji zdominowanych po stronie `legacy`, 39 wyborów zależnych od strategii, 23 przypadki nierozstrzygnięte i zero błędów jednoznacznych. Na przykład na seedzie `200000` w kroku 50 `legacy` otwiera ofertę posiadanej tarczy, a `competent` idzie za śladem rozdziału. Cztery pary kontynuacji z identycznej migawki wygrały po obu decyzjach otwierających. Wariant zaczęty od decyzji `competent` zakończył się z wyższym PŻ w 2/4 par, niższym w 1/4 i takim samym w 1/4. [Skrypt porównawczy](../scripts/compare-expedition.mjs)

**Weryfikacja.** Przeszły build, 75 testów Vitest i 12 Playwright z lokalnym Chromium. Testy celowane obejmują kontrastowe stany zdrowia i składu talii, koszty zakupów, ślad misji, powrót po leczenie, blokadę powtarzanych ruchów i równość decyzji przy zmianie danych ukrytych. Seria kontrolna 210 wypraw obejmująca siedem strategii zakończyła się 104 zwycięstwami i 106 porażkami bez anomalii. Test regresji 3A z polityką `legacy` poza walką odtworzył 49/64 wygranych dla `greedy` i 61/64 dla `planner`.

**Ograniczenia i rekomendacje do 3C.** Próba pełnych wypraw sprawdza głównie drogę rozdziałów. Rozgałęzienia, terminy i pułapki mają pokrycie w scenariuszach celowanych. Wszystkie talie `competent` w tej próbie zakończyły z pięcioma kartami, a niemal pełne zdrowie przed bossem ogranicza porównanie odporności na niedobór leczenia. Model ryzyka nieujawnionej walki pozostaje heurystyczny. Dwie próby rozbrojenia pułapki z opisową wskazówką mają tę samą prognozę przed rozstrzygnięciem. W 3C warto porównać obie polityki na niezależnych seedach i większej liczbie migawek z otwartymi odnogami, słabszą talią i odległym leczeniem. Dla spornej nagrody lub trasy warto próbować kilku dopuszczalnych dalszych realizacji RNG z tej samej informacji publicznej, uwzględniając osobno tury z dobieraniem i zmianą fazy bossa.

## Etap 3A zakończony · planowanie walki

`balanced` sprawdza sekwencje całej tury w publicznym stanie walki, ze wspólnym resolverem kart i fazy wrogów. Wykonuje pierwszą komendę i planuje ponownie z nowej obserwacji. Poprzednia polityka jest dostępna jako `--combat-policy greedy`. Przypadek z audytu kończył się śmiercią po Ściance grodzi. Planer zagrywa dwa ataki i kończy walkę przy 3 PŻ. CLI potrafi objaśnić decyzję na konkretnej migawce z pliku odtworzenia. [Polecenia i metodologia](BALANCE_RULES.md#scenariusz-i-diagnoza-z-odtworzenia)

Porównanie na 64 wspólnych scenariuszach stacji pomp v2 od seedu `200000` w Node 22.22.3. Obie polityki grały jako `balanced`. W obu seriach rozpoczęło się po 320 walk. Pomiar straty PŻ i długości obejmuje wszystkie te walki, także zakończone porażką. Czasy to mediany sześciu przeplatanych serii po rozgrzewce, bez diagnostycznego przeszukiwania odniesienia.

| Miara | `greedy` | `planner` |
| --- | ---: | ---: |
| Wygrane wyprawy | 49/64 | 61/64 |
| Pominięte zwycięstwa w turach z wykrytą możliwością | 16/321 | 0/317 |
| Możliwe do uniknięcia śmierci w turach z wykrytym przeżyciem | 7/1551 | 0/1528 |
| Średnia utrata PŻ na walkę | 9,16 | 7,60 |
| Średnia liczba tur na walkę | 4,87 | 4,78 |
| Czas serii 64 wypraw | 80,70 ms | 151,87 ms |
| Osiągnięcie limitu 384 stanów na decyzję | — | 0/3181 |

Niezależna diagnostyka rozstrzygnęła wszystkie 1559 tur `greedy` i 1531 tur `planner` w wariantach bez dobierania. Planer sprawdził średnio 5,73 stanu na decyzję. Na 49 seedach wygrały oba boty, na 12 tylko planer, a na 3 żadna polityka. Wcześniejszy pomiar bazowy przed zmianami dał 49/64 i medianę 99,95 ms w pięciu seriach. Różnice decyzji zmieniają późniejsze stany, więc wspólne seedy same nie przypisują każdego dodatkowego zwycięstwa konkretnej decyzji. Diagnostyka tur potwierdza poprawę w badanym zakresie. Pierwsze przykłady błędów starej polityki pochodzą z map `200004` i `200015`. [Skrypt porównawczy](../scripts/compare-bots.mjs)

**Weryfikacja.** Przeszły build, 61 testów Vitest i 12 Playwright z lokalnym Chromium. Testy obejmują m.in. zabicie kilkoma kartami, kolejność, cel, konieczną obronę, leczenie, kontrę, zasoby, ukrytą kolejność talii i limit. Odtworzenie zapisu sporządzonego przez silnik etapu 2 potwierdziło wszystkie sumy po 87 komendach. Kontrolna seria 210 wypraw obejmująca siedem strategii zakończyła się 103 zwycięstwami i 107 porażkami bez anomalii. Skrypt `prepare` i jego progi nie były przedmiotem strojenia.

**Wnioski przekazane do 3B.** Rozdzielić kompetencję od strategii poza walką, przygotować przypadki oceny decyzji o nagrodach i trasach oraz porównać je na tych samych seedach i gotowych stanach. Przy dalszych testach raportować osobno tury z dobieraniem i zmianą faz bossa. Prognoza obecnego planera przyjmuje ogłoszony zamiar, szacuje wartość dobierania i obejmuje bieżącą turę. [Plan etapów](../ROADMAP.md#fundamenty-boty-i-diagnostyka)

## Etap 2 zakończony · odtwarzanie i wycofanie wypraw

Jedyną wyprawą w menu i domyślną konfiguracją CLI jest **Gdy stanęły pompy v2**. Wersja v1 służy do odczytu wcześniejszych zapisów i historycznych przebiegów. Konfiguracje, grafiki i śledzone raporty Twierdzy i Grzybni usunięto z projektu. Testy wspólnych mechanik korzystają z danych syntetycznych lub stacji pomp. Dotychczasowe lokalne zapisy pozostały pod kluczem `random-adventure-save`. Gra zapisuje bieżącą wyprawę pod `random-adventure-save-current` i informuje o zachowaniu starszych danych, gdy brakuje konfiguracji. Lokalne artefakty ignorowane przez Git pozostały w katalogu raportów.

`adventure:simulate --record` zapisuje pojedynczy przebieg. `adventure:replay` wykonuje komendy, może zatrzymać się przez `--step` i podaje pierwszy krok rozbieżności. Plik obejmuje zamrożoną konfigurację, start z seedów albo migawki oraz sumy SHA-256. Menu gry pozwala zacząć rejestrację bieżącej sesji i pobrać przebieg. [Instrukcje i scenariusz bota](BALANCE_RULES.md) · [Architektura zapisu](ARCHITECTURE.md#zapis-lokalny-i-przebiegi-diagnostyczne)

**Weryfikacja.** Build, 47 testów Vitest i 12 Playwright przeszły. Playwright użył tymczasowej konfiguracji z lokalnym Chromium Headless Shell 156.0.8078.4. Walidacja mapy stacji pomp v2 przeszła na 10 000 seedów. Ograniczona seria 210 wypraw od seedu `200000` dała 95 zwycięstw i 115 porażek bez anomalii. Scenariusz `1280785754/2784433632/17` dał ten sam stan po 87 komendach. Odtworzenie zatrzymało się na kroku 10 i, po uszkodzeniu sumy, zgłosiło pierwszą rozbieżność na tym kroku. Ograniczone `prepare` (70 treningowych, 70 holdout, po 14 na rozmiar, 1 iteracja i po 32 seedy walidacyjne) ponownie zwróciło FAIL dla rozpiętości 35,71 pkt proc. przy progu 25. Parametry i progi są takie jak w audycie.

**Wydajność bez diagnostyki.** Porównanie runnera z `72ca7b5` i aktualnej wersji na Node 22.22.3. Każda seria obejmowała 700 tych samych scenariuszy od `200000`, domyślne siedem strategii i tę samą konfigurację v2. Układ uruchomień był bazowy, bieżący, bieżący, bazowy. Każdy proces miał jedną serię rozgrzewkową i siedem mierzonych. Mediany wyniosły 762,77 ms i 772,85 ms (+1,32%), przy nakładających się zakresach 726,60–804,07 ms i 735,56–924,40 ms. Każda seria dała 314 zwycięstw, 52 825 komend i zero anomalii. Pomiar nie obejmował uruchomienia Node ani zapisu diagnostyki.

## Etap 1 zakończony · audyt z 18 grudnia 2026 r.

Punktem odniesienia jest `72ca7b5`. Aktywne są Twierdza v8, Grzybnia v5 i stacja pomp v2. „Gdy stanęły pompy” jest wyprawą testową dla dalszego rozwoju. Pierwszy etap dostarczył dokumentację, bez zmian kodu gry, konfiguracji i raportów w repozytorium. [Wymagania](REQUIREMENTS.md) · [Audyt](AUDIT.md) · [Plan etapów](../ROADMAP.md)

**Weryfikacja.** Build, 41 testów Vitest i 15 Playwright przeszły. Playwright korzystał z dostępnego lokalnego Chromium wskazanego w konfiguracji tymczasowej. Walidacja przeszła na 10 000 seedów na świat. W 630 krótkich symulacjach wszystkie wyprawy zakończyły się zwycięstwem lub porażką. Próba `prepare` dla stacji pomp v2 wykonała 210 symulacji i zgłosiła zbyt dużą rozpiętość wyników między rozmiarami talii w małej próbie. Wciąż brakuje pomiarów aktywnego czasu graczy dla v2.

## Historia przed audytem

Poniższe wpisy zachowują ówczesne wersje, zakresy i wyniki. Aktualne wymagania czasu i plan prób znajdują się w [wymaganiach](REQUIREMENTS.md) i [arkuszu prób](PLAYTEST.md).

## Wprowadzenie i opcje nagrody za walkę

Przed wyborem talii widać krótkie wprowadzenie do wyprawy. Etykieta **Zagrożenie** pokazuje bieżącą premię w podpowiedzi. Wybory wydarzeń oraz aktywne modyfikatory podają czas działania w nowych komnatach. Licznik zmienia się przy pierwszym wejściu do komnaty.

Twierdza v8, Grzybnia v5 i stacja pomp v2 pozwalają po zwykłej walce dodać jedną kartę, osobno usunąć jedną za złoto albo przejść dalej. Opłata wynosi 9 złota w Twierdzy i stacji pomp oraz 8 w Grzybni. Aktualne wyprawy nie mają górnego limitu talii. Ekran nagrody i podgląd talii pokazują jej rozmiar i obowiązujący limit. Bezpośrednio poprzednie wersje zapisów przechodzą na nowe zasady, w tym zapis pozostawiony na ekranie nagrody.

Build, 41 testów Vitest i 15 testów Playwright przeszły. Na seedach mapy `906341308` i walki `1879268575` test Chromium wznowił nagrodę w stacji pomp, dodał Pęknięty manometr jako siódmą kartę i po odświeżeniu potwierdził możliwość przejścia dalej. Walidator sprawdził po 10 000 seedów mapy na świat. W 1000 partii na świat silnik doprowadził każdą symulację do zwycięstwa albo porażki bez błędnych komend i cykli. Raporty balansu poniżej opisują starsze konfiguracje.

## Generator rozdziałów i wyprawa Gdy stanęły pompy

Generator losuje główny korytarz i odnogi, a rozdziały osadza na określonych pozycjach wymaganej sekwencji komnat. Walidator sprawdza ich kolejność, budżety i wykonalność obowiązkowych decyzji. Rozstrzygnięte komnaty wyznaczają postęp rozdziałów. Wybory są zapisane w stanie i mogą zmienić walkę finałową oraz epilog. We wszystkich światach mapa oznacza sąsiedni finał, a potwierdzenie wejścia podaje nazwę bossa.

Nowa wyprawa ma drogę główną długości 12–14 komnat i cztery rozdziały. Na seedzie mapy `1280785754` droga ma 14 komnat, a na tym samym seedzie w Grzybni miała 7. Na podanych seedach mapy i walki bot `balanced` z seedem 17 wygrał nową wyprawę po 14 odkryciach i pięciu starciach. [Zapis przebiegu](../reports/sluice-below/example-win.jsonl)

Program zweryfikował 10 000 seedów mapy. Raport PASS obejmuje 2720 symulacji. Kompetentne strategie wygrały 59,3% partii na zbiorze weryfikacyjnym. Build, 40 testów Vitest i 14 testów Playwright przeszły. Próby z graczami pozostają potrzebne do pomiaru czasu wyprawy. [Raport balansu](../reports/sluice-below/balance-report.json)

## Przebudowa walk, zadań i nagród

Bieżące wyprawy używają `iron-keep` v7 i `mycelial-hollow` v4. Zapisy z v6 Twierdzy i v3 Grzybni przechodzą na nowe zasady przy wczytaniu. Aktualizacja zachowuje stan walki, talię, topologię mapy, ekwipunek, PŻ i złoto. Ukończona Przepustka do twierdzy zachowuje historyczną nagrodę i dostęp do finału.

- Nowe talie startowe mają sześć kart i limit siedmiu. Pierwsza ręka ma do pięciu kart, dalsze do czterech. Dodano po cztery karty na świat, w tym ataki z osłoną i przebicie bloku. Bastion daje 11 obrony i 4 kontry przed premią wyposażenia.
- **Klucz z odpływu** prowadzi po śladzie do ukrytej skrytki. Pieczęć popiołu nadal daje opcjonalną przewagę w finale. Pułapki mają wskazówkę i próbę rozbrojenia dostępną bez wyposażenia.
- Złoto z walki jest przyznawane od razu. Ekran nagrody pokazuje wypłatę i pozwala przejść dalej bez karty. Usunięcie jednej karty na wizytę kosztuje 9 złota w Twierdzy i 8 w Grzybni, czyli w przybliżeniu wypłatę za pojedynczego zwykłego przeciwnika na głównej trasie. Gracz wybiera kartę z podglądu talii i potwierdza cenę.

Oba raporty mają status PASS. Weryfikacja obejmuje po 2900 symulacji na konfigurację oraz po 10 000 seedów mapy. Kompetentne strategie wygrały 59,4% prób w Twierdzy i 53,6% w Grzybni. Na tych samych seedach udział zwykłych walk przy zagrożeniu co najmniej 10, które trwały siedem tur lub dłużej, spadł w Twierdzy z 11,9% do 3,1%. W Grzybni wzrósł z 7,5% do 8,7%. Zmienione strategie bota uruchomiono również na poprzednich konfiguracjach. Raporty są dostępne w historii Git przed etapem 2.

Build, 38 testów Vitest i 13 testów Playwright przeszły. Test Chromium potwierdził wznowienie zapisu Twierdzy v6, podgląd kart i pobranie ceny za jedno usunięcie. Ocena urozmaicenia rozgrywki wymaga prób z graczami.

## Opisy w interfejsie

Podpowiedzi przy założonym wyposażeniu pokazują premie przedmiotów. Test przeglądarkowy potwierdza wyświetlenie premii tarczy po najechaniu na jej nazwę.

Okno **Misje** ma sekcję **Przyjęte misje** z opisem celu, nazwanym licznikiem postępu, statusem i nagrodą. Test przeglądarkowy sprawdza widok przed przyjęciem misji, w trakcie i po ukończeniu oraz deadline i ślad misji poszukiwawczej. Build, 37 testów Vitest i 12 testów Playwright przeszły.

Klawisz `M` oraz przycisk **Ściągawka** w menu otwierają legendę walki. Na karcie ataku podgląd „Teraz: −6 PŻ” pokazuje przewidywaną utratę PŻ wybranego wroga. Wybranego wroga wskazuje ikona celownika z opisem po najechaniu.

Panel komnaty wyjaśnia, że zagrożenie rośnie przy pierwszym wejściu. Etykieta pokazuje progi właściwe dla świata. Zamiary wrogów, efekty, Skupienie i zasoby walki mają podpowiedzi po najechaniu, zaznaczeniu klawiaturą albo dotknięciu. Build, 37 testów Vitest i 12 testów Playwright przeszły. Testy przeglądarkowe sprawdzają podpowiedzi, ich zamykanie i położenie przy szerokości 390 px.

## Czytelność walk i talie startowe

Wersje `iron-keep` v6 i `mycelial-hollow` v3 wprowadziły pięć kart startowych i dobieranie do czterech przy dwóch energiach na turę. Talie oparto na atakach obszarowych, truciznie z leczeniem albo obronie z kontratakiem. Pierwszą wersję obronnej Kory skorygowano, zastępując dodatkową osłonę mocnym atakiem.

Zagrożenie jest opisane jako premia dla zwykłych wrogów przy wejściu. Karty pokazują utratę PŻ po obronie i efektach. Skupienie za 1 energię usuwa aktywne Osłabienie i powstrzymuje pierwsze zapowiedziane Osłabienie w tej turze. Działa raz na walkę, również po wznowieniu starego zapisu. Wcześniejsze wersje zachowują zapisane talie i zasady dobierania.

Obie konfiguracje przeszły walidację po 10 000 seedów mapy. Raporty PASS obejmowały po 2540 symulacji, w tym 858 partii kompetentnych strategii na niezależnym zbiorze dla każdego świata. Te strategie wygrały 55,6% wypraw w Twierdzy i 47,8% w Grzybni. W porównaniu talii 3–5 kart różnica między skrajnymi wynikami wyniosła 14,5 i 18,3 pkt proc. Nie wykryto cykli zasobów.

Build, 37 testów Vitest i 11 testów Playwright przeszły. Test Chromium wznowił Szkółkę strzępek z wersji 2 przy szerokości 390 px i potwierdził, że przygotowane Skupienie zachowuje się po odświeżeniu. Wyniki grywalności i czasu wypraw nadal wymagają prób z graczami.

## Etap 6 wdrożony i sprawdzony automatycznie

Gra oferuje dwie przygody wybierane przez **Menu → Nowa wyprawa**. Obie korzystają z tego samego silnika, generatora i interfejsu. Serce Grzybni dodano przez konfigurację JSON oraz sześć modułowych grafik SVG. W symulatorze dostosowano strategię szybkiego finału do obowiązkowego celu polegającego na odkryciu komnaty.

| Przygoda | Plan główny | Warunek finału | Wyróżnik walk |
| --- | --- | --- | --- |
| Pod żelazną twierdzą | 9–10 komnat, trzy zwykłe walki na głównej trasie | Przyjęcie przepustki i dwa zwycięstwa | Bezpośrednie ataki, pancerz i przywołanie wsparcia przez bossa |
| Serce Grzybni | 6–7 komnat, dwie zwykłe walki na głównej trasie i poszukiwanie węzła | Przyjęcie misji i odkrycie Węzła przewodniego | Trucizna, leczenie sojuszników i Matka Strzępek zmieniająca leczenie na silniejszy atak |

## Wyniki etapu 6 przed zmianą talii

- Oba raporty mają status PASS. Każde przygotowanie obejmuje 7540 partii. Na niezależnym zbiorze kompetentne boty wygrały 43,2% wypraw w twierdzy oraz 57,5% w grzybni. Strategia defensywna wygrała odpowiednio 74,8% i 54,5%, a strategia eksploracji 23,1% i 72,0%. Wyniki opisują testowane boty.
- W etapie 6 zweryfikowano `iron-keep` v5 oraz `mycelial-hollow` v2. Ponowne przygotowanie twierdzy odtworzyło tę samą konfigurację i raport.
- Build, 36 testów Vitest i 10 testów Playwright przeszły. Testy Chromium przełączają świat, wznawiają walkę po odświeżeniu i odtwarzają zwycięskie przebiegi obu przygód. Porównano motywy w Chromium przy 1366 × 850. Walidator sprawdził 10 000 seedów aktywnej grzybni.

## Próby z ludźmi

Czas 25–40 minut, grywalność obu światów i wygoda na fizycznym touchpadzie wymagają sesji z graczami. Przygotowano [arkusz prób](PLAYTEST.md) do rejestrowania seedów, czasu, wyniku i uwag.
