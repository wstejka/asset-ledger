# Poprawki po przeglądzie

## F1 — rozszerzanie historii CPI

- Status: FIXED, 2026-11-20.
- Autoryzacja: użytkownik polecił poprawić F1 i ponownie uruchomić kontrole fazy 1.
- Plik: `scripts/reference-data.test.mjs`.
- Zmiana: data regresji pochodzi z `preparedForDate`; oczekiwana liczność wynika z ciągłego zakresu od września 2015, a test brakującej publikacji sprawdza pierwszy okres poza pokryciem. Historyczne wartości styczniowe pozostają stałymi oczekiwaniami.
- Regresja: te same asercje sprawdzają bieżący manifest i hipotetyczne rozszerzenie o kolejny miesiąc w pamięci. Test zachowuje odrzucanie przyszłej daty przygotowania.
- Weryfikacja: wszystkie trzy kontrole fazy 1 PASS, 16 testów danych referencyjnych PASS, ESLint zmienionego pliku PASS.
- Dane produkcyjne i walidator bez zmian.
