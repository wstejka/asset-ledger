<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: S-03. Edycja zakupu i odświeżenie portfela

- **Plan**: [plan.md](../plan.md)
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-11-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings resolved, 0 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Zgodność z planem

Przegląd objął zakres od rodzica `bed6084` do `40d55c3`. Sekcja Progress ma 12 z 12 odhaczonych pozycji.

- **Faza 1. Zapis i ochrona danych** (`bed6084`). Migracja nadaje wersje istniejącym zakupom i utrwala wynik przypisany do klucza POST. RPC sprawdza właściciela i wersję pod blokadą wiersza. Parametry i snapshot zapisuje w jednej transakcji. Przebiegi lokalne potwierdziły rollback, zachowanie starych danych, RLS oraz odpowiedzi 200 i 409 przy ponowieniu POST po edycji. [Migracja](../../../../supabase/migrations/20261120190000_edit_purchase_with_valuation.sql)
- **Faza 2. API i wycena** (`8dcfc1f`). PATCH współdzieli granicę sesji, Origin i walidację z POST. Używa daty warszawskiej z kontekstu serwera. GET wymaga wersji wiersza, a POST zachowuje dotychczasowy format odpowiedzi. Test workerd potwierdził zmianę kapitału portfela z 300,00 na 400,00 PLN i odsetek z 4,00 na 5,00 PLN. Po korekcie wymagającej brakującego CPI portfel zachował 300,00 PLN kapitału i pokazał częściowe 7,28 PLN. [API](../../../../src/lib/purchase-api.ts#L109) · [Test HTTP](../../../../scripts/purchase-edit-http.mjs#L42)
- **Faza 3. Edycja na dashboardzie** (`e44dcaa`). Wspólny formularz zachowuje szkic i jego wersję podstawy. Po zapisie GET odświeża listę i podsumowanie z jednej odpowiedzi. Testy sprawdzają kolejność odczytów, zmianę dnia, 401 oraz porównanie szkicu po konflikcie lub utracie odpowiedzi. Weryfikacja ujawniła lukę w walidacji odczytu i brak zapisu odbioru w przeglądarce. [Formularz](../../../../src/components/portfolio/PurchaseForm.tsx#L135) · [Testy](../../../../scripts/portfolio-ui.test.mjs#L315)

Dodatkowe moduły testowe obsługują zaplanowane scenariusze migracji, RPC i workerd. Zmiana mieści się w zakresie S-03.

## Weryfikacja

- `npm run test:purchases:local -- --migration` — PASS. Trzy wiersze zachowały pola, identyfikatory i snapshoty. Test sprawdził ponowienia dla migrowanych kluczy i usunął izolowaną bazę.
- `npm run test:rls:local` — PASS. Dwukierunkowa izolacja właścicieli, odmowa dla anonima i zmiana wersji po bezpośredniej edycji.
- `npm run test:purchases:local` — PASS. Wszystkie trzy scenariusze workerd przeszły. Runner potwierdził zatrzymanie runtime i usunięcie syntetycznych kont.
- `npm run test:purchases:unit` — PASS, 19 testów.
- `npm run test:bonds` — PASS, 57 testów.
- `npm run test:portfolio-ui` — PASS, 24 testy funkcji klienckich po poprawce F1.
- `ASTRO_TELEMETRY_DISABLED=1 npm run verify:cloudflare` — PASS. ESLint, Astro check bez błędów, ostrzeżeń i wskazówek, 8 testów konfiguracji i 4 testy uwierzytelniania.
- `git diff bed6084^..40d55c3 --check` — PASS.

## Ponowny odbiór po przeglądzie

Pierwszy przegląd zakończył się werdyktem NEEDS ATTENTION. Po poprawce F1 ponownie przeszły testy portfela, testy jednostkowe zakupów i `verify:cloudflare`. Nowy test regresji przed poprawką nie przeszedł na odpowiedzi HTTP 200 z samą wersją wiersza. Po poprawce sprawdza odrzucenie tej odpowiedzi i wyceny bez `interestPln`, utrzymanie poprzedniej listy oraz pomyślne ponowienie odczytu z historycznym zakupem oznaczonym `invalid_purchase_data`. [Test regresji](../../../../scripts/portfolio-ui.test.mjs#L310)

Wszystkie cztery punkty odbioru przeszły 2026-11-20 w lokalnym Chrome 157.0.8103.79 sterowanym przez DevTools Protocol. Dashboard, API i zapisy działały na lokalnym workerd i Supabase. Właściciel zalogował się dwa razy. Sesje dostały różne ciasteczka i działały w osobnych kontekstach Chrome. Trzeci kontekst używał osobnego konta. Konta i dane były syntetyczne i zostały usunięte po teście. [Kryteria](../plan.md#L208)

- **3.3 · PASS.** Korekta z 2 na 3 sztuki zmieniła kapitał zakupu z 200,00 na 300,00 PLN, a odsetki z 2,00 na 3,00 PLN. Podsumowanie zmieniło się z 300,00 na 400,00 PLN i z 4,00 na 5,00 PLN. Przeładowanie zachowało poprawiony wynik. Zegar workerd ustawiono na warszawski dzień 2022-09-23.
- **3.4 · PASS.** Przy szerokości 390 px formularz mieścił się w widoku. Klawisz Tab przeniósł fokus z emisji na datę. Nieprawidłowa liczba sztuk pozostała w formularzu, a anulowanie przywróciło fokus do przycisku edycji. Można było otworzyć zakup zakończony oraz starszy zakup z datą spoza okna sprzedaży. Dla kontrolowanego dnia 2023-06-14 i resolvera CPI zwracającego brak danych korekta daty zachowała 300,00 PLN kapitału portfela, a podsumowanie pokazało częściowe 7,28 PLN. GET potwierdził `missing_cpi` i odsetki `null`.
- **3.5 · PASS.** Obie sesje otworzyły zakup z 3 sztukami. Pierwsza zapisała 4. Druga wysłała szkic z 5, dostała HTTP 409 i zachowała szkic. GET nadal zwracał 4. W osobnej próbie pierwsza sesja zapisała 3, po czym test wstrzymał rzeczywistą odpowiedź PATCH 200. Druga sesja odczytała zakup i zapisała z formularza 4. Po zasymulowanej utracie odpowiedzi pierwsza sesja pokazała aktualne 4 i zachowała szkic z 3. Przyjęcie aktualnej wersji nie wysłało kolejnego zapisu. Gdy drugiej edycji nie było, odczyt potwierdził zgodność ze szkicem i formularz się zamknął. PATCH z obcego konta zwrócił 404.
- **3.6 · PASS.** Po rzeczywistym zapisie test podstawił HTTP 500 dla następnego GET. Dashboard zachował ostatnie kwoty i ostrzegł, że widok czeka na odświeżenie. Ręczne ponowienie zaktualizowało wiersz i podsumowanie. Przesunięcie zegara przeglądarki przy zablokowanym odczycie pokazało oznaczenie nieaktualnej wyceny. Po usunięciu ciasteczka testowej sesji rzeczywisty GET zwrócił 401, a dashboard ukrył dane i pokazał link do logowania.

## Findings

### F1 — Niekompletny GET może przerwać odświeżanie portfela

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM. Trzeba zweryfikować cały kształt odczytu i zachować obsługę starszych zakupów.
- **Dimension**: Safety & Quality
- **Location**: [portfolio-client.ts:59](../../../../src/lib/portfolio-client.ts#L59), [portfolio-summary.ts:15](../../../../src/lib/portfolio-summary.ts#L15)
- **Detail**: Czytnik uznaje wiersz z poprawnym UUID `revision` za zakup, nawet gdy brakuje `id` i `valuation`. W kontrolowanej próbie Node taki HTTP 200 został zaakceptowany. Rozstrzygnięcie niepewnego zapisu zwróciło `missing`, a podsumowanie zgłosiło `TypeError` przy odczycie `capitalPln`. Przegląd S-02 odnotował już zbyt płytką walidację. W S-03 dodatkowym skutkiem jest możliwość błędnego uznania edytowanego zakupu za niedostępny i zablokowania ponownego zapisu. Rzeczywisty handler w lokalnych testach zwracał pełne wiersze. [Przegląd S-02](../../../archive/2026-11-20-current-portfolio-summary/reviews/impl-review.md#findings)
- **Fix**: Walidować pełną odpowiedź GET po stronie klienta i kierować wadliwe odpowiedzi na istniejącą ścieżkę błędu odczytu. Dodać test niekompletnego wiersza z poprawną wersją.
  - Strength: Zachowuje poprzedni portfel i pozwala ponowić odczyt bez wyciągania wniosków z wadliwych danych.
  - Tradeoff: Schemat odczytu musi przepuszczać historyczne wartości wejściowe i wycenę `invalid_purchase_data`.
  - Confidence: HIGH. Próba potwierdziła akceptację, fałszywe `missing` i błąd agregacji.
  - Blind spot: Nie ustalono źródła takiego payloadu w normalnym przebiegu serwera.
- **Decision**: FIXED. Czytnik sprawdza listę i wycenę każdego zakupu przed zaakceptowaniem odpowiedzi. Wadliwy odczyt zachowuje poprzednie dane i pozwala ponowić próbę.

### F2 — Brakuje dowodu odbioru przeglądarki i dwóch sesji właściciela

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM. Odbiór wymaga uruchomienia kilku stanów interfejsu i dwóch niezależnych sesji.
- **Dimension**: Success Criteria
- **Location**: [plan.md:210](../plan.md#L210), [purchase-integration-worker.mjs:158](../../../../scripts/purchase-integration-worker.mjs#L158), [purchase-edit-rpcs.mjs:64](../../../../scripts/purchase-edit-rpcs.mjs#L64)
- **Detail**: Progress oznacza odbiór 3.3–3.6 jako wykonany, ale w zmianie brakuje wymaganego zapisu przebiegu, w tym warunków symulacji. Testy Node nie renderują dashboardu. Workerd potwierdza kwoty, izolację i odrzucenie starej wersji, lecz loguje właściciela raz. Dwie równoległe próby RPC używają tej samej sesji i tej samej ilości. Pozostaje do potwierdzenia między innymi odświeżenie po przeładowaniu, fokus, wąski ekran oraz zachowanie szkicu po późniejszej zmianie w drugiej sesji.
- **Fix**: Użyć dwóch niezależnych sesji właściciela i różnych ilości w teście workerd oraz w odbiorze przeglądarkowym. Zapisać wynik kroków 3.3–3.6 i wskazać, kiedy symulowano sieć, datę i odpowiedź resolvera CPI.
  - Strength: Dostarcza dowodu zachowania formularza i potwierdza warunki, których brakuje w teście HTTP.
  - Tradeoff: Wymaga przygotowania syntetycznych danych i kontrolowanego przebiegu.
  - Confidence: HIGH. Testy i commity dokumentują wyniki na poziomie RPC, HTTP i funkcji klienckich.
  - Blind spot: Odbiór mógł odbyć się poza repozytorium.
- **Decision**: FIXED. Dowód odbioru 3.3–3.6 zapisano powyżej. Przebieg przeglądarkowy objął workerd i Supabase z dwiema niezależnymi sesjami właściciela. Osobny runner `test:purchases:local` nadal używa jednej sesji właściciela.
