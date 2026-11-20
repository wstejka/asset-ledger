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

## Testuj brak danych przez pełną ścieżkę zapisu

- **Context**: Testy integracyjne krytycznych stanów niedostępności danych, obejmujące handlery API, obliczenia i bazę w docelowym runtime.
- **Problem**: Test handlera z atrapą bazy i osobny test RPC z gotowym wynikiem nie sprawdzają połączenia tych warstw. W fazie 3 S-01 snapshot missing_cpi trafiał do RPC bez obliczenia przez API w workerd.
- **Rule**: Jeżeli plan wymaga integracyjnego odbioru braku danych, uruchom rzeczywiste handlery i zapis w docelowym runtime z kontrolowanym providerem testowym. Sprawdź odpowiedź HTTP, znany kapitał, null wyniku i powód niedostępności w bazie oraz ponowienie. Wstrzykuj provider w module testowym, bez parametrów produkcyjnego endpointu wybierających fikcyjne dane.
- **Applies to**: plan, implement, impl-review

## Sprawdzaj idempotencję przy zmianie wyniku wyceny

- **Context**: Ponowienia zapisu z kluczem idempotencji i utrwalonym pierwszym snapshotem wyniku.
- **Problem**: Ponowienie przy identycznej wycenie nie wykryje nadpisania snapshotu taką samą wartością. Atrapa RPC zwracająca stary snapshot nie chroni zachowania funkcji SQL.
- **Rule**: W teście rzeczywistego RPC ponów ten sam klucz i parametry zakupu z inną poprawną datą wyceny, kwotą i wersją wyniku. Sprawdź ten sam ID, brak nowego zapisu oraz niezmieniony pierwszy snapshot w odpowiedzi i bazie. Użyj kontrolowanych danych zamiast czekania na rzeczywistą północ.
- **Applies to**: plan, implement, impl-review

## Zgłaszaj konkretną potrzebę dodatkowych narzędzi researchu

- **Context**: Research zewnętrzny dla AssetLedger, w tym dokumentacja bibliotek, integracje i porównania rozwiązań.
- **Problem**: Dodatkowe integracje mogą powielać możliwości wbudowanego wyszukiwania, ale brak odpowiednich źródeł może też pozostawić istotne luki w ustaleniach.
- **Rule**: Domyślnie korzystaj z wbudowanego wyszukiwania i oficjalnych źródeł. Właściciel na razie nie podłącza Exa ani Context7. Gdy uznasz, że któreś z tych narzędzi jest potrzebne do uzyskania lepszego researchu, poinformuj właściciela, wskaż konkretną lukę i wyjaśnij oczekiwaną korzyść; nie podłączaj narzędzia automatycznie ani nie przedstawiaj niezweryfikowanych ustaleń jako pewnych.
- **Applies to**: research, plan, implement, impl-review
