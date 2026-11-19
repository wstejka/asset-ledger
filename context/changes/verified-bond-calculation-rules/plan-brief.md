# F-01: Potwierdzone reguły wyceny i przypadki odniesienia. Plan Brief

> Full plan: [plan.md](plan.md)

## What & Why

Potwierdzamy zasady obliczeń ROS, EDO i ROD oraz przygotowujemy przypadki odniesienia przed budową silnika w S-01. Potrzebujemy dowodów dla obsługiwanego zakresu zakupów od 2014-11-15, dat granicznych, zaokrągleń i zgodności z PKO.

## Starting Point

PRD zawiera sześć zaakceptowanych zasad, ale wcześniejsze badanie obejmuje tylko trzy przykładowe emisje. Istnieje tabela zakupów; nie ma silnika wyceny ani zestawu wartości odniesienia. Stan rozpoznano na commicie `942d3bf`.

## Desired End State

S-01 ma dokument reguł z dowodami, przypisanie emisji do zweryfikowanych grup oraz gotowe wejścia i oczekiwane wyniki do przyszłych testów. Znamy konkretny początek potrzebnej historii CPI, a pytania 1–2 PRD i roadmapy są rozstrzygnięte. Porównanie PKO jest zakończone i potwierdzone przez właściciela.

## Key Decisions Made

| Decision                 | Choice                                                                               | Why                                                         | Source                    |
| ------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------- |
| Pokrycie emisji          | Grupy o udokumentowanych wspólnych zasadach, z pełnym przypisaniem emisji w zakresie | Ogranicza powtarzalne obliczenia bez zawężania obsługi      | Plan, decyzja użytkownika |
| Dane PKO                 | Użytkownik dostarczy przykład podczas realizacji; szczegóły pozostają poza repo      | Umożliwia bezpośrednie porównanie z zachowaniem prywatności | Plan, decyzja użytkownika |
| Sprzeczność źródła z PRD | Właściciel rozstrzyga korektę po przedstawieniu dowodów i wpływu                     | Chroni zatwierdzone zasady przed cichą zmianą               | Plan, decyzja użytkownika |
| Dokładność               | Najwyżej 0,1% osobno dla kapitału i odsetek; dokładne zero przy zerze PKO            | Zachowuje uzgodnione kryterium odbioru                      | PRD                       |
| Wynik techniczny         | Dokument reguł, JSON v1 i mały walidator bez silnika                                 | Daje S-01 trwały kontrakt do testów                         | Plan, zatwierdzone fazy   |

## Scope

**In scope:**

- Inwentaryzacja emisji do daty badania, źródła i dowody równoważności grup.
- Inflacja, kapitalizacja, deflacja, dni, rocznice, 29 lutego, pół grosza, mnożenie sztuk i koniec emisji.
- Najwcześniejszy miesiąc danych GUS z wyprowadzeniem oraz brakujące dane odróżnione od zera.
- Przypadki odniesienia, lokalna kontrola PKO, aktualizacja odpowiedzi w dokumentacji i przekazanie do S-01.

**Out of scope:**

- Silnik produkcyjny, importer GUS, baza wycen, API, UI, cron i wdrożenia.
- Podatek, wcześniejszy wykup, obligacje czteroletnie i nowe funkcje produktu.
- Prywatne dane zakupów właściciela w repozytorium; automatyczne zamknięcie issue po zapisaniu dokumentów.

## Architecture / Approach

`docs/reference/bond-calculation-rules.md` przechowuje grupy, reguły i źródła; trzy tabele rejestru mają stałe nazwy kolumn odczytywane przez walidator niezależnie od kolejności i wyrównania. `docs/reference/bond-calculation-cases.json` zawiera publiczne i syntetyczne przykłady ze źródłami, datami, stopami w punktach procentowych oraz osobno kapitałem i odsetkami brutto. Osobna tablica `dateSelectionCases` podaje `instantUtc`, stałą strefę `Europe/Warsaw` i `expectedValuationDate` dla granic północy zimą i latem, obu zmian czasu oraz przejścia roku. F-01 przygotuje i zweryfikuje dane odniesienia; S-01 użyje ich do sprawdzenia rzeczywistej konwersji, również w workerd. `npm run validate:bond-references` sprawdza strukturę, powiązania i pokrycie, bez wyliczania odsetek. `expected.status` rozróżnia wynik `available` z kwotą odsetek od `unavailable` z `null`; kapitał jest dostępny w obu wariantach. Raport zmiany zapisuje wynik lokalnej kontroli PKO bez danych zakupów i kwot.

## Phases at a Glance

| Phase                                       | What it delivers                                                       | Key risk                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1. Potwierdzenie zasad i zakresu danych     | Dokument dowodów, grupy emisji i wyprowadzony początek CPI             | Brak archiwalnych źródeł lub sprzeczność z PRD                      |
| 2. Przypadki odniesienia i porównanie z PKO | JSON, walidator i potwierdzenie lokalnego porównania                   | Przykład PKO może wymagać uzupełnienia dla wystarczającego pokrycia |
| 3. Odbiór i przekazanie do S-01             | Rozwiązane pytania 1–2 oraz mapowanie pięciu kryteriów issue na dowody | Poprawny format danych nie dowodzi poprawności reguł                |

**Prerequisites:** Dostęp do oficjalnych dokumentów i historii GUS; udział właściciela przy porównaniu PKO i odbiorze faz. Brak silnika nie blokuje rozpoczęcia.

**Estimated effort:** Około 3–5 sesji roboczych plus czas oczekiwania na materiały i decyzje; zależy od liczby zmian zasad i dostępności źródeł.

## Open Risks & Assumptions

- To plan badania. Dokładne grupy reguł, zachowanie nierozstrzygniętych granic i początek CPI są wynikami realizacji, nie założonymi faktami.
- Jeden przykład PKO jest początkiem weryfikacji. Brak wystarczających dowodów zatrzymuje odbiór, bez cichego zawężania zakresu i bez zastępowania PKO własnym silnikiem.
- Kwoty PKO muszą dotyczyć tego samego dnia i znaczenia brutto. Materiały prywatne pozostają w miejscu poza repozytorium uzgodnionym z właścicielem.

## Success Criteria (Summary)

- Wszystkie obsługiwane emisje mają uzasadnione przypisanie do grupy, a reguły i wymagane granice mają dowody.
- Zestaw przechodzi walidację; właściciel potwierdza porównanie PKO i brak danych prywatnych w repozytorium.
- Pięć kryteriów issue #1 oraz pytania 1–2 mają pokrycie. Zakończenie F-01 i odblokowanie zależnych zadań następuje dopiero po odbiorze i właściwym kroku zamknięcia.

## References

- [Issue #1](https://github.com/wstejka/asset-ledger/issues/1).
- [Roadmapa](../../foundation/roadmap.md), [PRD](../../foundation/prd.md), [zasady GitHub](../../../docs/github-workflow.md).
