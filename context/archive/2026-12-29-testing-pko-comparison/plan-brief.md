# Zgodność z PKO — skrót planu

[Pełny plan z tabelą kwot](plan.md)

## What & Why

Zmiana roku odsetkowego może przesunąć naliczanie o dzień lub pominąć kapitalizację. Sprawdzimy kapitał i odsetki brutto osobno.

## Starting Point

Przechodzi 57 testów. Trzy przypadki F-01 obejmują pierwszą rocznicę. Dwie historyczne obserwacje PKO dotyczą innych dni.

## Desired End State

Jedna komenda sprawdzi trzy emisje w trzy kolejne dni. Raport pokaże, które wyniki mają niezależne potwierdzenie banku.

## Key Decisions Made

| Decyzja | Wybór | Uzasadnienie |
| --- | --- | --- |
| Zakres | EDO0234, ROS0230 i ROD0236 od 31.01 do 02.02.2025 | Pierwszy okres ma 366 dni, kolejny 365. |
| Oczekiwania | Stałe kwoty według F-01 | Silnik nie ocenia własnych wyników. |
| Kapitalizacja | Syntetyczny CPI 104,0 dla EDO | Pominięcie kapitalizacji zmienia wynik o grosz. |
| Odbiór PKO | Osobno kapitał i odsetki, ≤0,1%, zero dokładne | Zgodna suma może maskować błąd. |

## Scope

Sześć nowych punktów obok trzech istniejących oraz jedna próba syntetyczna. Bez zmian silnika, importera, usług zewnętrznych i obowiązku logowania.

## Architecture / Approach

Rozszerzymy istniejący plik Vitest. Testy sprawdzą też wybór grudniowego CPI 104,7 opublikowanego w styczniu dla okresu od lutego.

## Phases at a Glance

| Faza | Rezultat | Ryzyko |
| --- | --- | --- |
| 1. Rocznica i porównanie z PKO | Testy i krótki zapis w §6.3 planu testów | Brak odczytów bankowych z właściwych dni |

Wymagane są Node.js i zależności projektu. Szacunek to jedna krótka sesja implementacji. Cel dla testów po instalacji wynosi poniżej 5 s.

## Open Risks & Assumptions

Obecnie bank potwierdza 0/9 badanych punktów rocznicowych. Odbiór pozostaje otwarty bez oczekiwania na nowe dane. Do repozytorium i logów nie trafiają prywatne dane.

## Success Criteria (Summary)

- `npm run test:bonds` zachowuje 57 wcześniejszych testów i sprawdza wszystkie nowe przypadki.
- §6.3 podaje polecenie, wynik, czas i osobny stan odbioru PKO.

## References

[Plan testów](../../foundation/test-plan.md) · [Przypadki F-01](../../../docs/reference/bond-calculation-cases.json)
