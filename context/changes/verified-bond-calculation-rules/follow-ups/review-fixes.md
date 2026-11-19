# Poprawki po przeglądzie implementacji

Źródło: [impl-review.md](../reviews/impl-review.md).

## F1: Skuteczny przypadek końca emisji

Status: FIXED, 2026-11-19. Właściciel zatwierdził dokładną zmianę przed edycją.

W `docs/reference/bond-calculation-cases.json` oba przypadki końca emisji mają marżę 2,00% i oczekiwane odsetki 23,09 PLN. Zmieniono wyprowadzenia oraz opis w `verification.md`. Kontrola na dokładnych ułamkach potwierdza, że błędne naliczanie przez dodatkowy dzień daje 23,10 PLN i różni się od oczekiwania. Walidator zestawu przeszedł dla 36 wycen i 12 dat. Zmiana dotyczy danych odniesienia, bez implementacji silnika produkcyjnego.
