# Dodanie zakupu z odsetkami na dziś, plan brief

> Full plan: [plan.md](plan.md)
> Research: [research.md](research.md)

## What & Why

S-01 łączy ręczne dodanie zakupu z pierwszym użytecznym widokiem prywatnego portfela. Użytkownik widzi kapitał nominalny i odsetki brutto na początek dzisiejszego dnia Europe/Warsaw, zgodnie z przyjętymi zasadami F-01.

## Starting Point

Istnieją logowanie Google, request-scoped klient Supabase, tabela zakupów i RLS właściciela. Dashboard nie obsługuje jeszcze zakupów; brakuje silnika, danych CPI runtime i zapisanych wyników. F-01 dostarcza reguły, rejestr emisji i przypadki do testów, bez pełnego backfillu publikacji.

## Desired End State

Na dashboardzie użytkownik otwiera formularz przez "Dodaj nowe", zapisuje zakup i widzi go na własnej liście także po ponownym logowaniu. Brak potrzebnego CPI daje znany kapitał i jawnie niedostępne odsetki. Lista pokazuje datę wyceny i po zmianie dnia pobiera nowy wynik.

## Key Decisions Made

| Decision       | Choice                                                                  | Why                                                        | Source          |
| -------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- | --------------- |
| Obliczenia     | Dokładne ułamki BigInt, HALF_UP na sztukę                               | Zachowanie pełnej precyzji i reguł F-01                    | Research + Plan |
| Dane CPI       | Wersjonowany publiczny pakiet z pochodzeniem publikacji                 | Późniejsza rewizja CSV nie zmienia ustalonej stopy         | F-01 D8 + Plan  |
| Walidacja      | Emisja z katalogu, data w sprzedaży i nie w przyszłości                 | Obsługujemy rzeczywiste zakupy zweryfikowanych emisji      | Research + Plan |
| Stopy          | Ręczne, nieujemne, maks. sześć miejsc, przecinek lub kropka w UI        | Zachowujemy ręczne parametry i precyzję bazy               | PRD + Plan      |
| Zapis          | Zakup i pierwszy snapshot w jednym wierszu przez RPC                    | Transakcyjny zapis bez service-role w aplikacji            | Plan            |
| Ponowienia     | Idempotencja po submissionId; nowy klucz pozwala dodać identyczny zakup | Retry nie tworzy duplikatu, osobny zakup pozostaje możliwy | Plan            |
| Aktualność     | Każdy odczyt liczy wynik; GET nie zapisuje cache                        | Bieżąca lista działa przed wprowadzeniem S-05              | Roadmapa + Plan |
| Lista          | Jedna agregacja JSON własnych rekordów, bez LIMIT                       | Nie zależy od max_rows REST i nie gubi stron odczytu       | Plan            |
| Kolejność i UI | Data zakupu, utworzenia, id malejąco; polski formularz na dashboardzie  | Prosty przebieg i jednoznaczne remisy                      | Plan            |

## Scope

**In scope:**

- ROS, EDO i ROD, pierwsza historia CPI od 2015-09, zapis i pełna prywatna lista.
- Ochrona mutacji przez sesję/Origin, RLS, ponowienia i dokładne formatowanie.
- Kontrola dnia przy odczycie oraz w widocznej/wznowionej karcie; odbiór na preview.

**Out of scope:**

- Podsumowanie, edycja, filtr, historia wycen, podatek i wcześniejszy wykup.
- Cron i cykliczny import, publiczne otwarcie oraz migracja produkcji.

## Architecture / Approach

Publiczny katalog i pakiet CPI zasilają wspólny czysty silnik. Serwis Astro weryfikuje wejście i sesję, liczy wynik i atomowo zapisuje zakup z pierwszym snapshotem przez RPC pod RLS. SSR i GET korzystają z tego samego serwisu i przeliczają wynik na dzień odczytu. React obsługuje formularz i aktualność; kwoty dostaje jako dokładne stringi.

## Phases at a Glance

| Phase                | What it delivers                                 | Key risk                                             |
| -------------------- | ------------------------------------------------ | ---------------------------------------------------- |
| 1. Dane odniesienia  | Katalog i udokumentowana historia publikacji CPI | Brak źródła lub zła wersja publikacji blokuje odbiór |
| 2. Silnik wyceny     | Obliczenia i daty sprawdzone w Node oraz workerd | Zaokrąglenia, granice okresów i brak CPI             |
| 3. Baza i API        | Atomowy zapis, ponowienia i pełny odczyt         | Współbieżność, własność i limit REST                 |
| 4. Interfejs         | Polski formularz i lista z aktualną datą         | Utrata odpowiedzi, północ i uśpiona karta            |
| 5. Odbiór na preview | Dowody prywatności, trwałości i zgodności PKO    | Dostęp preview oraz prywatne odniesienie właściciela |

**Prerequisites:** F-01 jest odebrane. Do lokalnych testów potrzebne są Docker/Supabase; do odbioru preview istniejący dostęp i osobno sprawdzona migracja. Przygotowanie pełnej historii należy do fazy 1, nie jest uznane za wykonane.
**Estimated effort:** orientacyjnie 5–8 sesji roboczych; największa niepewność dotyczy pozyskania i sprawdzenia źródeł CPI, więc to nie zobowiązanie terminowe.

## Open Risks & Assumptions

- Kontrola punktowa źródeł nie dowodzi gotowego backfillu. Dla listopada 2026 minimalny zakres to 133 miesiące, 2015-09..2026-09; przy późniejszym odbiorze zakres rośnie. Luka zatrzymuje odbiór fazy danych.
- Lista jest pobierana i liczona w całości. Test ponad 1000 zakupów sprawdza praktyczny przebieg, bez deklaracji nieograniczonej skali.
- Nowe emisje wymagają sprawdzenia warunków i aktualizacji katalogu. Plan nie zakłada automatycznej obsługi symboli spoza zweryfikowanego rejestru.
- Produkcja i harmonogram pozostają poza S-01. Odbiór PKO wymaga prywatnych danych właściciela poza repozytorium.

## Success Criteria (Summary)

- Zakup jest widoczny na własnej liście po zapisie i ponownym logowaniu; inny użytkownik i anon nie uzyskują dostępu.
- Silnik przechodzi 36 wycen i 12 przypadków daty F-01 także w workerd, a odbiór PKO spełnia tolerancję 0,1% osobno dla kapitału i odsetek, z dokładnym zerem dla zerowego odniesienia.
- Brak CPI nie staje się zerem; ponowienie nie dodaje drugiego zakupu; stary wynik nie jest podpisany jako dzisiejszy.

## References

[Pełny plan](plan.md), [research](research.md), `context/foundation/roadmap.md:101`, `context/foundation/prd.md:56`, `docs/reference/contract-surfaces.md:55`, `docs/reference/bond-calculation-rules.md:931`.
