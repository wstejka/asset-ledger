# Weryfikacja S-07

## Dowody lokalne z 21 listopada 2026

- `npm run test:catalog:data` potwierdził 389 pozycji seedu, ponowienie bez zmiany danych, wyjątki historyczne oraz zakres uprawnień w tymczasowej bazie. `npm run test:reference-data` i `npm run test:catalog:letters` przeszły dla EDO, ROS i ROD. Test wykrył celowe osłabienie weryfikacji wzorów.

- Na osobnym snapshocie fazy 1 przeszły testy katalogu, danych referencyjnych, parsera listów i pełna kontrola Cloudflare. Właściciel potwierdził punkt 1.3.
