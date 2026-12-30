# Logowanie Google na produkcji — Plan Brief

> [Pełny plan](plan.md) · [Badanie](research.md)

## What & Why

Użytkownik ma wejść do AssetLedger przez Google bez wcześniejszego logowania do Cloudflare.
Każdy posiadacz konta Google może rozpocząć korzystanie z własnego portfela.

## Starting Point

Produkcja zwracała 404 przy wyłączonym adresie Workera.
Aplikacja ma już ekran Google, a Supabase dopuszcza rejestrację.
Zweryfikowano początek przekierowania, pełny przebieg wymaga odbioru.

## Desired End State

Na produkcji strona startowa oferuje Sign In.
Pod /auth/signin użytkownik wybiera Continue with Google i po powrocie trafia do własnego portfela.
Na preview nadal musi przejść przez Cloudflare Access.

## Key Decisions Made

| Decyzja | Wybór | Uzasadnienie | Źródło |
| --- | --- | --- | --- |
| Produkcja | Publiczna strona logowania bez Access | Użytkownik loguje się tylko w aplikacji przez Google. | Plan |
| Rejestracja | Każde konto Google | Nowy użytkownik nie potrzebuje zaproszenia. | Plan |
| Preview | Zachować Access | Środowisko testowe pozostaje prywatne. | Plan |
| Supabase | Zachować obecne metody Auth | Istniejący ekran produkcyjny oferuje Google. | Badanie i plan |
| Wydanie | To samo SHA po odbiorze preview | Istniejący proces sprawdza obie wersje Workerów. | Badanie i plan |

## Scope

**W zakresie**

- Adres produkcyjny aplikacji, kontrole wdrożenia i testy regresji.
- Pierwsze i ponowne logowanie, izolacja portfeli i wylogowanie.

**Poza zakresem**

- Listy testerów, modyfikacja metod Supabase Auth i aktualizacje pakietów.
- Monitoring, uruchomienie zadań, aktualizacja danych i pełny odbiór S-06.

## Architecture / Approach

Włączamy workers.dev dla aplikacji produkcyjnej.
Kontrola wydania obsłuży zarówno pierwsze otwarcie, jak i kolejne aktualizacje.
Worker zadań pozostaje niedostępny z internetu.
Aplikacja korzysta z istniejącego powrotu przez Supabase i /auth/callback.

## Phases at a Glance

| Faza | Wynik | Główne ryzyko |
| --- | --- | --- |
| 1. Dostęp do aplikacji | PR z konfiguracją, testami i instrukcją | Obecne kontrole odrzucają działający adres. |
| 2. Sprawdzenie logowania | Odbiór po scaleniu i zgodzie na publikację | Google może ograniczać dostęp do testerów. |

**Warunki** obejmują dostęp do usług, odbiór preview, potwierdzenie wersji oraz dwa konta do próby izolacji.

**Szacunek** to 30–60 minut na kod i testy oraz 15–30 minut na wydanie i odbiór przy gotowych dostępach, bez oczekiwania na CI, akceptację i ewentualne zmiany u dostawcy.

## Open Risks & Assumptions

- Użytkownicy mogą zobaczyć nieaktualne dane portfela.
- Brak poprawnego powrotu z Google lub izolacji danych wymaga zamknięcia adresu produkcyjnego.

## Success Criteria (Summary)

- Każde konto Google może wejść do własnego portfela bez Cloudflare Access.
- Po wylogowaniu dane są chronione, a inne konto nie widzi cudzego portfela.
- Preview nadal kieruje do Access, zadania pozostają wyłączone.
