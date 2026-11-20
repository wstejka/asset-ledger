# S-04. Filtrowanie zakupów według daty

> [Pełny plan](plan.md)

## What & Why

Użytkownik może zawęzić listę zakupów do wybranego przedziału dat i jednym kliknięciem wrócić do pełnej listy. Zakres dotyczy dat zakupu obligacji.

## Starting Point

Dashboard pobiera pełną listę właściciela. Ten sam odczyt zasila wiersze, podsumowanie portfela na dziś i sprawdzanie wyniku edycji.

## Desired End State

Przy liście są dwa opcjonalne pola „Od” i „Do”. Lista reaguje od razu. Obie granice wchodzą do zakresu, więc 15–15 czerwca pokazuje wszystkie zakupy z 15 czerwca. Podsumowanie obejmuje cały portfel na dziś.

## Key Decisions Made

| Decyzja             | Wybór                                                        | Uzasadnienie                                                             |
| ------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Wybór daty          | Zakres „Od” i „Do”, obie granice opcjonalne i włączne        | Ten sam mechanizm obsługuje przedział, jedną granicę i pojedynczy dzień. |
| Zastosowanie        | Od razu po zmianie pola                                      | Dane są już w widoku.                                                    |
| Odwrócona kolejność | Komunikat i wstrzymanie wyników do korekty lub wyczyszczenia | Użytkownik widzi przyczynę wprost.                                       |
| Stan przy wejściu   | Puste pola i pełna lista                                     | Dashboard realizuje FR-003 po zalogowaniu i przeładowaniu.               |
| Zakres danych       | Filtr działa na wierszach dashboardu                         | Podsumowanie i sprawdzanie zapisu korzystają z pełnego odczytu.          |

## Scope

Zmiana obejmuje kontrolki przy liście, natychmiastową selekcję, czyszczenie, walidację i komunikaty dla pustego wyniku. Wybór daty wyceny, inne kryteria filtrowania, utrwalanie zakresu i zmiany po stronie serwera są poza zakresem S-04.

## Architecture / Approach

Lista używa dwóch natywnych pól daty i porównuje dni w formacie `YYYY-MM-DD` z datami zakupów w aktualnym odczycie. Wynik zachowuje kolejność wierszy. Każdy zaakceptowany odczyt po dodaniu, edycji lub odświeżeniu podlega aktywnemu zakresowi. Podsumowanie nadal agreguje pełny odczyt.

## Phases at a Glance

| Faza                                | Co dostarcza                                    | Co sprawdzamy przy odbiorze                                                                                                      |
| ----------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1. Filtr dat zakupu na dashboardzie | Pola od–do, reguły zakresu, czyszczenie i testy | Po edycji daty pozycja może wypaść z widoku. Fokus wraca wtedy do nagłówka, jeśli użytkownik nadal był przy usuniętym przycisku. |

**Warunki** Ukończone S-01 oraz lokalny dashboard i syntetyczne konto do odbioru. Bieżący kod zawiera również podsumowanie S-02 i edycję S-03.

**Szacunek** Jedna sesja implementacji i lokalnego odbioru.

## Open Risks & Assumptions

- Podczas weryfikacji niepewnego zapisu użytkownik może potrzebować pełnej listy. Czyszczenie filtra działa również przy otwartym formularzu.
- Etykieta „Data zakupu” jest przy polach w sekcji listy. Podsumowanie nadal pokazuje własną datę wyceny i kwoty dla całego portfela.

## Success Criteria (Summary)

- Użytkownik od razu widzi wynik dla prawidłowego zakresu, może go wyczyścić i odróżnia błąd zakresu, brak dopasowań i pusty portfel.
- Po dodaniu lub edycji lista stosuje bieżący zakres do odświeżonych danych. Sama zmiana zakresu nie wysyła żądania.
- Filtr zachowuje datę i kwoty podsumowania całego portfela, także gdy ukrywa zakup bez wyceny odsetek.

## References

- [S-04 #5](https://github.com/wstejka/asset-ledger/issues/5), [roadmapa](../../foundation/roadmap.md#s-04-filtrowanie-listy-według-daty-zakupu) i [PRD](../../foundation/prd.md#functional-requirements).
- [Dashboard portfela](../../../src/components/portfolio/Portfolio.tsx#L118-L129) i [testy portfela](../../../scripts/portfolio-ui.test.mjs).
