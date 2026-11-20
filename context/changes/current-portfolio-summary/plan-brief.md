# S-02 — brief planu podsumowania portfela

> [Pełny plan](plan.md) · [Research](research.md)

## What & Why

Dodajemy podsumowanie nad prywatną listą zakupów. Użytkownik zobaczy datę stanu, sumę kapitału nominalnego i odsetki brutto zgodnie z FR-007. Sekcja pokaże także, kiedy część odsetek jest niedostępna lub widok czeka na odświeżenie.

## Starting Point

S-01 udostępnia pełną prywatną listę zakupów w renderze dashboardu i w odczycie po zapisie. Każdy odczyt zawiera kwoty i datę wyceny w Warszawie, a niedostępne odsetki mają wartość `null`. [Research](research.md#detailed-findings)

## Desired End State

Kwoty są widoczne razem z datą nad listą i aktualizują się z nią po świeżym odczycie. Przykładowo przy kapitale 600,00 PLN, znanych odsetkach 0,00 PLN i 12,34 PLN oraz jednym brakującym wyniku użytkownik widzi 600,00 PLN kapitału i 12,34 PLN odsetek z oznaczeniem niepełnego wyniku i jednego braku. Podczas odświeżania ostatnie kwoty zachowują datę i komunikat o stanie odczytu.

## Key Decisions Made

| Decyzja                 | Wybór                                                                                                                          | Powód                                                                  | Źródło                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------- |
| Podstawa sum            | Cały zaakceptowany odczyt właściciela, przed przyszłym filtrem S-04                                                            | Lista i podsumowanie mają wspólną datę i zestaw zakupów                | Research, PRD             |
| Dokładność              | Suma zwróconych kwot w całkowitych groszach                                                                                    | Zachowuje wynik wcześniejszego zaokrąglenia na sztukę                  | Research                  |
| Odsetki niepełne        | Znana suma i liczba braków. Przy niepustym portfelu bez żadnej dostępnej kwoty komunikat „Odsetki niedostępne” i liczba braków | Dostępna część jest widoczna, a brak odróżnia się od zera              | Plan, decyzja użytkownika |
| Kwoty podczas odczytu   | Ostatnie kwoty z ich datą. Pokazujemy trwający odczyt lub błąd, a po wykryciu zmiany dnia również nieaktualność wyceny         | Użytkownik widzi ostatnią wartość i może ustalić, czy uwzględnia zapis | Plan, decyzja użytkownika |
| Aktualizacja po zapisie | Odczyt rusza od razu i wymienia listę z podsumowaniem. Utrata sesji ukrywa obie sekcje                                         | Ponowienie zapisu daje jeden zakup                                     | Research, plan            |

## Scope

- W zakresie są agregacja, sekcja nad listą, stan kompletności, odświeżenie po zapisie i odbiór lokalny.
- Edycja, filtrowanie, cykliczne przeliczanie, zmiany API lub bazy oraz wydania pozostają poza zakresem S-02.

## Architecture / Approach

SSR i GET przekazują dotychczasowy `PurchaseList`. `Portfolio` wyprowadza z niego sumy i przekazuje je do sekcji podsumowania. Mechanizmy odczytu i sesji decydują, kiedy obie sekcje pokazują bieżący wynik, ostatnią wycenę z komunikatem lub możliwość ponownego logowania.

## Phases at a Glance

| Faza                         | Rezultat                                                        | Ryzyko                                                        |
| ---------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| 1. Sumy i kompletność wyceny | Dokładne sumy i testy przypadków dostępności                    | Utrata groszy przez `Number` lub potraktowanie braku jak zera |
| 2. Widok i odświeżanie       | Podsumowanie na dashboardzie z odbiorem zapisu i stanów odczytu | Stare kwoty mogą mieć dzisiejszą datę i nadal pomijać zapis   |

**Warunki wejścia** Odebrane S-01, działające testy Node i lokalny dashboard z izolowanymi danymi do odbioru.

**Szacunek** Jedna sesja implementacji i osobny przebieg odbioru w przeglądarce. Przygotowanie lokalnego środowiska może wydłużyć odbiór.

## Open Risks & Assumptions

- Odczyt o tej samej dacie może pomijać właśnie zapisany zakup. Komunikat po zapisie musi pozostać do odpowiedzi na odczyt rozpoczęty po tym zapisie.
- Kompletność wyceny i aktualność odczytu mogą wymagać oznaczeń jednocześnie. Brak wcześniejszego odczytu nie daje kwot do zachowania.

## Success Criteria (Summary)

- Kapitał obejmuje wszystkie zakupy, także zakończone. Dostępne odsetki są sumowane dokładnie, a niepełny wynik ma liczbę braków.
- Zapis i ponowienie odświeżają listę i podsumowanie razem, bez duplikatu. Przy błędzie pozostają ostatnie kwoty z rzeczywistą datą i oznaczeniem.
- Po zmianie dnia poprzednia data jest jawnie nieaktualna. Gdy sesja wygaśnie, prywatne wartości znikają.

## References

[Research](research.md) · [Pełny plan i kryteria odbioru](plan.md#progress) · [Roadmapa](../../foundation/roadmap.md#s-02-podsumowanie-stanu-portfela-na-dziś) · [GitHub #3](https://github.com/wstejka/asset-ledger/issues/3)
