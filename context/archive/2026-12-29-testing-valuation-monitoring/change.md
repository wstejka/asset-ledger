---
change_id: testing-valuation-monitoring
title: Monitoring wycen (S-08) — testy integracyjne i odbiór alertu
status: archived
created: 2026-12-29
updated: 2026-12-29
archived_at: 2026-12-29T10:23:14Z
---

## Notes

Otwórz zmianę dla fazy 2 „Monitoring wycen” (S-08) z context/foundation/test-plan.md. Zaplanuj testy integracyjne i odbiór alertu. Ryzyko #2 — po wdrożeniu przeliczenia ustają bez powiadomienia. Sprawdź, czy niezależny monitor wykrywa brak zapisu w uzgodnionym oknie, właściciel otrzymuje alert bez logowania, a powrót do działania jest potwierdzany dopiero po udanym zapisie. Ryzyko #1 — zmiana nazwy CSV opóźnia CPI o ponad 24 h. Uwzględnij zgodność miesiąca i indeksu dla zwykłej nazwy i sufiksu \_2.csv. Po utworzeniu katalogu wskaż kolejne polecenie /10x-research.
