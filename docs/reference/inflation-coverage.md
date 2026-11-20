# Pokrycie publikacji CPI dla S-01

Stan przygotowania: 2026-11-20. Kontrole automatyczne fazy 1 zakończono pomyślnie. Użytkownik zaakceptował raport i ręczny odbiór fazy 1 dnia 2026-11-20.

## Zakres pakietu

Pakiet `src/data/inflation-publications.json` zawiera 134 rzeczywiste publikacje dla kolejnych miesięcy danych **2015-09..2026-10**. Zawiera 134 jawne przypisania do miesięcy rozpoczęcia okresów **2015-11..2026-12**. Dla wyceny w listopadzie 2026 wymagane minimum to 133 miesiące danych 2015-09..2026-09; dodatkowo pozyskano październik 2026, opublikowany 2026-11-13, dostępny w dniu przygotowania. Nie ma obserwacji syntetycznych ani wnioskowania indeksu z samej marży/oprocentowania tabeli obligacji.

Wersja danych: `inflation-sha256-1a274f760f032340c0d6d2a4a2e4e1968a109cff9b889f863d23b906df6677ab`. Każda obserwacja ma własne `dataMonth`, `publicationDate`, `index` jako string dziesiętny, `sourceId`, URL, lokalizator, rzeczywisty `retrievedAt` oraz SHA-256 pobranych bajtów. Rejestr źródeł znajduje się bezpośrednio w JSON, bez pomijania miesięcy. Manifest zawiera też dowód odkrycia źródeł oraz porównawczy CSV.

## Pozyskanie i wybór publikacji

Źródłem jest standardowy miesięczny komunikat informacyjny „Wskaźniki cen towarów i usług konsumpcyjnych” w portalu GUS, a nie szybki szacunek ani podobnie zatytułowany komunikat dotyczący zmiany miesiąc do miesiąca. Lista archiwalna najnowszej publikacji dostarczyła rzeczywistych linków do artykułów. Nie zgadywano identyfikatorów ani dat publikacji.

Odczytano 40 nagłówków i komórek tabel, wybierając wiersz OGÓŁEM i kolumnę tego samego miesiąca poprzedniego roku = 100. W pozostałych 94 artykułach wykorzystano jednoznaczną informację o zmianie cen konsumpcyjnych ogółem względem analogicznego miesiąca ubiegłego roku. Zmianę procentową przeliczono dokładnie na indeks o bazie 100. Osobna zmiana miesięczna i rozbicie towary/usługi nie są wejściem wyceny.

Parser ogranicza się do tytułu artykułu h2, jego daty i treści. W odczytanej starej wersji portalu globalny element title potrafi nazywać inną publikację, dlatego nie jest źródłem miesiąca danych. W tabelach rozwijane są rowspan/colspan; powtórzony znak równości w nagłówku i kropki przy OGÓŁEM są normalizacją zapisu. Kolumna jest wybierana przez konkretny nagłówek, nie pozycję liczbową.

Każda z 134 publikacji ma datę w następnym miesiącu kalendarzowym po miesiącu danych. Jawne mapowanie wskazuje okres zaczynający się w miesiącu następującym po miesiącu tej publikacji. To potwierdzone przypisania konkretnych źródeł; walidator odrzuci nietypową datę wymagającą osobnego rozstrzygnięcia, zamiast stosować tę zależność bez dowodu do nowego źródła.

## Kontrole rozstrzygające

| Dane    | Publikacja | Indeks | Dowód                                                                                                                                                                                  |
| ------- | ---------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2015-09 | 2015-10-15 | 99.2   | [gus-standard-cpi-2015-09](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-we-wrzesniu-2015-r-,2,46.html)                |
| 2016-01 | 2016-02-12 | 99.3   | [gus-standard-cpi-2016-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2016-roku,2,50.html)               |
| 2017-01 | 2017-02-13 | 101.8  | [gus-standard-cpi-2017-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2017-roku,2,63.html)               |
| 2018-01 | 2018-02-15 | 101.9  | [gus-standard-cpi-2018-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2018-roku,2,75.html)               |
| 2019-01 | 2019-02-15 | 100.9  | [gus-standard-cpi-2019-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2019-roku,2,87.html)               |
| 2020-01 | 2020-02-14 | 104.4  | [gus-standard-cpi-2020-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2020-roku-dane-wstepne,2,99.html)  |
| 2021-01 | 2021-02-15 | 102.7  | [gus-standard-cpi-2021-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2021-roku-dane-wstepne,2,111.html) |
| 2022-01 | 2022-02-15 | 109.2  | [gus-standard-cpi-2022-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2022-roku-dane-wstepne,2,123.html) |
| 2023-01 | 2023-02-15 | 117.2  | [gus-standard-cpi-2023-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2023-roku-dane-wstepne,2,135.html) |
| 2024-01 | 2024-02-15 | 103.9  | [gus-standard-cpi-2024-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2024-roku-dane-wstepne,2,147.html) |
| 2025-01 | 2025-02-14 | 105.3  | [gus-standard-cpi-2025-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2025-r-dane-wstepne,2,159.html)    |
| 2026-01 | 2026-02-13 | 102.2  | [gus-standard-cpi-2026-01](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2026-r-dane-wstepne,2,171.html)    |
| 2026-09 | 2026-10-14 | 104.1  | [gus-standard-cpi-2026-09](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-we-wrzesniu-2026-r-,2,179.html)               |
| 2026-10 | 2026-11-13 | 103.5  | [gus-standard-cpi-2026-10](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-pazdzierniku-2026-r-,2,180.html)            |

Dla września 2015 tabela ma trzy odrębne indeksy: względem grudnia 2014 jest 99,6, względem września 2014 jest **99,2**, a względem sierpnia 2015 jest 99,7. Pakiet zachowuje właściwy odczyt 99,2. Przypadek wykrywa pomylenie YoY z MoM.

Dla września 2026 źródło ogłasza wzrost rok do roku 4,1%, czyli indeks 104,1; wzrost miesięczny 0,7% jest oddzielną informacją. Dla października 2026 wzrost rok do roku 3,5% daje indeks 103,5, mimo miesięcznego spadku 0,4%.

## Rewizje i D8

Porównanie z bieżącym CSV o SHA-256 `ab5bc7d89d3cd53aa288a16d12da678368588a86d05d505de2449728a597dd04`, pobranym `2026-11-20T08:01:46.230Z`, wykazało 10 różnic w odczytanym wspólnym zakresie. Dotyczą poniższych styczni. Pakiet zachował publikację lutową właściwą dla marcowego okresu, zgodnie z D8. Różnice są zapisane osobno; nie zastosowano uniwersalnej korekty.

| Miesiąc | Pierwotna publikacja | Bieżący CSV |
| ------- | -------------------- | ----------- |
| 2016-01 | 99.3                 | 99.1        |
| 2017-01 | 101.8                | 101.7       |
| 2019-01 | 100.9                | 100.7       |
| 2020-01 | 104.4                | 104.3       |
| 2021-01 | 102.7                | 102.6       |
| 2022-01 | 109.2                | 109.4       |
| 2023-01 | 117.2                | 116.6       |
| 2024-01 | 103.9                | 103.7       |
| 2025-01 | 105.3                | 104.9       |
| 2026-01 | 102.2                | 102.1       |

W pierwotnej publikacji stycznia 2018 odczyt 101,9 zgadza się z aktualnym CSV. Dlatego nie oznaczono wszystkich styczni jako zmienionych. Przykłady D8 z lat 2022–2026 pozostają poprawne; kontrola całego zakresu dostarczyła dodatkowych różnic dla styczni 2016, 2017, 2019, 2020 i 2021. Nie zmienia to przyjętej reguły wyboru publikacji.

## Powtarzalność i niezmienność

- `node scripts/build-bond-issues.mjs` generuje katalog z nazwanych kolumn rejestru F-01. Wygenerowano 389 emisji, zachowując okna sprzedaży, grupy i ograniczenie EDO1125 do tekstu cache.
- `NODE_USE_SYSTEM_CA=1 node scripts/prepare-inflation-history.mjs` odświeża publiczny indeks i porównawczy CSV. Zaakceptowane publikacje pozostają cache-first; nowe linki są pobierane z GUS. Pakiet jest sprawdzany przed zastąpieniem pliku.
- `node scripts/prepare-inflation-history.mjs --offline` odtwarza wynik z lokalnego cache. Potrzebuje pobranych źródeł, nie generuje brakujących publikacji.
- `npm run validate:inflation-history` uruchamia regresje i kontroluje strukturę, ciągłość, pochodzenie oraz przypisania wymagane dla aktualnej warszawskiej daty. `node scripts/validate-inflation-history.mjs --as-of=2026-11-20 --with-cache` dodatkowo sprawdza bajty wszystkich źródeł i powtarza ekstrakcję.
- `.cache/inflation-history/` jest ignorowanym lokalnym katalogiem źródeł. JSON przechowuje publiczne URL i odciski. SHA identyfikuje pobrane bajty; nie dowodzi samodzielnie znaczenia tabeli lub zdania.
- Ponowne pobranie zmienionej otoczki HTML nie nadpisuje wcześniejszego dowodu. Inna wartość lub konkurencyjna publikacja tego samego miesiąca powoduje błąd i wymaga jawnego rozstrzygnięcia, bez zapisu nowego pakietu.

## Granice odbioru

Pozyskanie i ekstrakcja danych nie są testem przyszłego silnika ani odbiorem finansowym względem PKO. Kontrole automatyczne fazy wykonał główny agent, a użytkownik zaakceptował raport 2026-11-20. Krok 1.4 planu jest odebrany. Odbiór fazy danych nie zamyka całego S-01.

Pakiet obejmuje publikacje dostępne przy przygotowaniu. Gdy rozpocznie się kolejny wymagający nowych danych okres, domyślny walidator wymusi rozszerzenie historii. Faza 1 nie uruchamia automatycznej aktualizacji ani harmonogramu S-05.

## Wyniki kontroli automatycznych, 2026-11-20

- Generator w trybie `--check` potwierdził zgodność 389 emisji z rejestrem F-01.
- `npm run validate:inflation-history` przeszedł 15 testów regresji i walidację 134 publikacji oraz przypisań okresów.
- `npm run validate:bond-references` potwierdził kontrakt 36 wycen, 12 przypadków daty i 3 grup reguł F-01.
- Kontrola `--as-of=2026-11-20 --with-cache` ponownie odczytała wszystkie 134 źródła z cache i potwierdziła zgodność ekstrakcji z manifestem. Ponowne przygotowanie `--offline` zachowało identyczne bajty manifestu.
- Celowa zmiana selektora na niewłaściwy miesiąc kolumny YoY spowodowała oczekiwany błąd testu. Następnie przywrócono poprawny kod ze stagingu.
- `ASTRO_TELEMETRY_DISABLED=1 npm run verify:cloudflare` zakończyło się sukcesem: lint, diagnostyka Astro bez błędów i ostrzeżeń oraz 8 testów konfiguracji wdrożenia i 4 testy auth. Telemetrię wyłączono dla tego procesu po błędzie uprawnień przy próbie zapisu jej konfiguracji poza repozytorium; brakujący import URL w nowym teście poprawiono bez zmiany reguł linta.
