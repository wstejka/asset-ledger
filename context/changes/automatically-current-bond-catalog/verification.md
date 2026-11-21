# Weryfikacja S-07

## Dowody lokalne z 21 listopada 2026

- `npm run test:catalog:data` potwierdził 389 pozycji seedu, ponowienie bez zmiany danych, wyjątki historyczne oraz zakres uprawnień w tymczasowej bazie. `npm run test:reference-data` i `npm run test:catalog:letters` przeszły dla EDO, ROS i ROD. Test wykrył celowe osłabienie weryfikacji wzorów.

- Na osobnym snapshocie fazy 1 przeszły testy katalogu, danych referencyjnych, parsera listów i pełna kontrola Cloudflare. Właściciel potwierdził punkt 1.3.

## Faza 2

- `npm run test:catalog:import` wykonał import w rzeczywistym workerd z izolowanym PostgreSQL i PostgREST. Przeszły przypadki zapowiedzi, oczekiwania na publikację, zachowania zapisanej emisji przy konflikcie i odzyskania wskazanego miesiąca. Próba zmiany klasyfikacji konfliktu na brak zmian zakończyła test błędem.
- Lokalny odczyt dwóch oficjalnych ścieżek źródłowych wykazał tę samą listopadową ofertę EDO1136, ROS1132 i ROD1138. Każda para pobranych PDF była identyczna bajtowo i przeszła weryfikację. Te trzy kody są już w seedzie. [Źródła plików referencyjnych](../../../scripts/fixtures/bond-catalog-letters/README.md)

## Faza 3

- `npm run test:catalog:integration` sprawdził formularz przez kontrakt zakupu, rzeczywiste trasy Astro, SSR, PostgREST i Worker S-05 dla syntetycznych kodów spoza seedu. Zakup utworzony w trakcie odczytu stron wszedł do właściwej wyceny. Zakup dodany po paginacji wymusił ponowienie. Awaria katalogu zachowała wcześniejszy snapshot. Próba odczytu katalogu przed paginacją zakończyła test błędem.
- `npm run test:bonds`, `npm run test:bonds:workerd`, `npm run test:purchases:unit`, `npm run test:portfolio-ui`, `npm run test:portfolio-jobs:unit` i `npm run verify:cloudflare` przeszły po integracji. Odbiór ręczny pozostaje na koniec.
