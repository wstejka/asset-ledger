# Lessons

Recurring rules and pitfalls.

## Nie dodawaj lodash bez jawnego powodu

- **Context**: Implementacja funkcji w aplikacji TypeScript po stronie frontendu i backendu.
- **Problem**: Agent użył `_.filter()`, mimo że lodash nie jest częścią projektu. To dodałoby niepotrzebną zależność i rozjechało lokalną konwencję pracy z natywnymi API.
- **Rule**: Nie dodawaj lodash bez jasnego wskazania. Projekt preferuje natywne funkcje JS/TS w standardzie 2026+.
- **Applies to**: plan, implement, impl-review

## Aktualizuj opisy przekazania po odbiorze

- **Context**: Dokumentacja przekazania między fazami i zadaniami, w szczególności roadmapa oraz dokumenty zasad i wyników weryfikacji.
- **Problem**: Po odbiorze fazy 3 F-01 roadmapa nadal oczekiwała jej odbioru, a dokument zasad zapowiadał dowody dostarczone w fazie 2. Czytelnik otrzymywał nieaktualną informację mimo poprawnego zapisu w Progress.
- **Rule**: Po potwierdzeniu odbioru sprawdź powiązane opisy przekazania i uaktualnij zapowiedzi wykonanych już prac. Zachowaj historyczne decyzje i wyraźnie odróżniaj odbiór od formalnego zamknięcia oraz archiwizacji.
- **Applies to**: implement, impl-review

## Ograniczaj czas całego przebiegu lokalnego runtime

- **Context**: Runnery testowe uruchamiające lokalny runtime lub serwer w procesach potomnych, w tym Wrangler/workerd.
- **Problem**: Timeout żądania nie obejmuje startu runtime. Gdy uruchomienie nie zwróci uchwytu, bramka może zawisnąć, a sprzątanie oparte na tym uchwycie nie zatrzyma procesów. W fazie 2 S-01 nieobsługiwana data zgodności workerd wymagała ręcznego Ctrl-C.
- **Rule**: Ograniczaj czas całego przebiegu testowego, od uruchomienia runtime do jego zamknięcia. Nadzór musi zwrócić czytelny niezerowy status i posprzątać procesy także po nieudanym starcie, zanim powstanie uchwyt runtime; sam timeout fetch lub Promise.race nie zapewnia sprzątania. Sprawdzaj tę ścieżkę kontrolowanym błędem startu.
- **Applies to**: plan, implement, impl-review
