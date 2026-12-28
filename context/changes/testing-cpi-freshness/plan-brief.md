# Aktualność CPI — Plan Brief

> [Pełny plan](plan.md) · [Research](research.md)

## What & Why

Zmiana obejmuje fazę 1 strategii testowej AssetLedger.
Sprawdzimy, czy zmiana nazwy pliku GUS opóźnia aktualizację (#1)
oraz czy błędne dane mogą wyprzeć poprawną wycenę lub ukryć brak odsetek (#4).

## Starting Point

Worker obsługuje już sufiks `_2`. Obecna integracja sprawdza widok po odzyskaniu działania.
Standardowa baza zawiera już CPI za październik 2026 używany w przykładzie.

## Desired End State

Przy błędzie publikacji użytkownik widzi ostrzeżenie i wycenę opartą na ostatnim zatwierdzonym CPI.
Gdy brakuje indeksu potrzebnego do obliczeń, nadal widzi kapitał i informację o niedostępnych odsetkach.
Testy wychwytują utratę tych informacji przed ponowieniem i po nim.

## Key Decisions Made

| Decyzja                                   | Wybór                                                     | Uzasadnienie                                | Źródło           |
| ----------------------------------------- | --------------------------------------------------------- | ------------------------------------------- | ---------------- |
| Nowy miesiąc, komunikat 103,5 i CSV 103,6 | Użyć 103,5, zalogować różnicę bez ostrzeżenia w aplikacji | Rewizja tabeli nie blokuje importu          | Właściciel, plan |
| Konflikt z zapisaną publikacją            | Odrzucić, zachować dane i ostrzec                         | Chronimy ustaloną stopę                     | D8, research     |
| Ponad 24 h po pominięciu przebiegu        | Odebrać poprawne wykrycie, utrzymać blokadę S-06          | Symulacja ujawnia lukę                      | Właściciel, plan |
| Aktywacja CPI                             | Historia do września oraz osobno do października 2026     | Odróżniamy nową wersję od ponownego odczytu | Research, plan   |

## Scope

**W zakresie**

- Zwykła nazwa i `_2.csv`, niewłaściwa seria, brak wartości, duplikaty i konflikty.
- Czas od publikacji do potwierdzonego odczytu wersji i wycen.
- Baza, GET i HTML dashboardu w czasie awarii i po odzyskaniu działania.
- Wzorzec dodawania testów w §6.1.

**Poza zakresem**

- Zmiany produkcyjne, harmonogram, monitoring S-08, CI, zdalne środowiska i porównania z PKO.

## Architecture / Approach

Kontrakty Node.js korzystają z zapisanych odpowiedzi GUS.
Workerd i lokalny Supabase sprawdzają rzeczywisty zapis.
GET przelicza dane, więc wynik aplikacji i stan bazy wymagają oddzielnych kontroli.

## Phases at a Glance

| Etap                   | Wynik                                                     | Główne ryzyko                              |
| ---------------------- | --------------------------------------------------------- | ------------------------------------------ |
| 1. Kontrakt GUS i czas | Porównanie nazw, walidacja i symulacja 24 h               | Przedwczesne uznanie sprawdzenia za sukces |
| 2. Lokalna integracja  | Odczyt przed ponowieniem i po nim, kwoty oraz ostrzeżenia | Pominięcie błędu lub aktywacji             |
| 3. Odbiór i §6.1       | Powtarzalne polecenia i przykłady                         | Zależność od starego stanu bazy            |

**Warunki** Node.js zgodny z repozytorium, Docker, lokalny Supabase na 127.0.0.1:55421, testowe poświadczenia i JWT zadania.

**Szacunek** Około trzech sesji z osobnym odbiorem każdego etapu. Najwięcej pracy wymaga integracja.

## Open Risks & Assumptions

- Przy pominięciu dnia do kolejnego startu może upłynąć 47 h 59 min 59 s. Dokładna godzina publikacji w produkcji pozostaje poza dowodem lokalnym.
- Zegar SQL działa niezależnie od kontrolowanego czasu aplikacji.

## Success Criteria (Summary)

- Obie nazwy prowadzą do tego samego indeksu i okresu. Przekroczenie 24 h jest wykrywane.
- Konflikt zachowuje dane, a po poprawnym ponowieniu test potwierdza aktywację nowej wersji.
- Pełny kapitał, częściowa suma z licznikiem braków, niedostępne odsetki i prawdziwe zero są rozróżnialne.

## References

[Strategia testów](../../foundation/test-plan.md) · [PRD](../../foundation/prd.md) · [Roadmapa, pytanie 3](../../foundation/roadmap.md)
