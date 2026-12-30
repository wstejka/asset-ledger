---
project: AssetLedger
version: 1
status: draft
created: 2026-11-15
context_type: greenfield
product_type: web-app
target_scale:
  users: small
timeline_budget:
  mvp_weeks: 5
  hard_deadline: 2026-12-20
  after_hours_only: false
---

## Vision & Problem Statement

Właściciel portfela polskich obligacji skarbowych rejestruje zakupy w dedykowanym arkuszu Excel. Apps Script uruchamiany na początku każdego miesiąca oblicza odsetki i zapisuje snapshot wartości portfela. Przy sprawdzaniu wartości i odsetek na wybrany dzień oraz porównywaniu zmian w czasie brakuje mu informacji poza miesięcznymi snapshotami.

Docelowa wizja obejmuje sprawdzanie wartości i odsetek na dowolny dzień oraz wykres zmian. Uzgodnione MVP ogranicza się do stanu na dziś: listy zakupów, ich odsetek i podsumowania portfela. Historia wycen, wykres i prognozy są poza pierwszą wersją.

## User & Persona

Pierwszym odbiorcą jest sam pomysłodawca, właściciel portfela polskich obligacji skarbowych. Sięga po aplikację, aby sprawdzić wartość portfela i odsetki na wybrany dzień lub porównać wartości w czasie. Obecnie korzysta z arkusza i comiesięcznych automatycznych snapshotów.

## Success Criteria

### Primary

- Po zalogowaniu przez Google użytkownik od razu widzi pełną listę swoich zarejestrowanych zakupów. Może filtrować ją według daty zakupu, użyć przycisku "Dodaj nowe", wejść w konkretny zakup i zmodyfikować jego dane.
- Użytkownik ręcznie podaje emisję, liczbę obligacji, oprocentowanie pierwszego roku i marżę dodawaną do inflacji w kolejnych latach. Wartość jednej obligacji wynosi według ustalenia użytkownika 100 PLN. Data zakupu pozostaje obowiązkowa. Pierwsza wersja obsługuje wskazane obligacje indeksowane inflacją o okresach 6, 10 i 12 lat. Lista pokazuje numer emisji, datę zakupu, kwotę zakupu i odsetki na dany dzień. Nad listą znajduje się podsumowanie stanu portfela na dzień, z sumą wszystkich aktywów i sumą wszystkich zgromadzonych odsetek. FR-006 dotyczące wyboru dnia zostało usunięte z MVP. Podsumowanie i odsetki na liście są w MVP zawsze liczone na dziś.

### Secondary

- Nie ustalono dodatkowego efektu. Użytkownik potwierdził skupienie MVP na podstawowym przebiegu, dokładności i bezpieczeństwie.

### Guardrails

- Rozstrzygającym odniesieniem odbioru są wartości z PKO. Błąd wynosi najwyżej 0,1%, osobno dla kwoty odsetek i kapitału tych samych zakupów na ten sam dzień. Obecny arkusz może służyć pomocniczo. Dla niezerowej wartości odniesienia błąd względny to różnica bezwzględna podzielona przez kwotę PKO, pomnożona przez 100%. Gdy PKO pokazuje 0,00 zł, aplikacja musi również pokazać dokładnie 0,00 zł.
- Inny użytkownik i osoba niezalogowana nie mogą odczytać ani zmienić danych portfela właściciela.

## User Stories

### US-01: Lista wcześniej zarejestrowanych zakupów

- **Given** użytkownik ma wcześniej wprowadzony zakup obligacji
- **When** użytkownik loguje się do aplikacji
- **Then** widzi zakup na liście z numerem emisji, datą zakupu, kwotą zakupu i odsetkami policzonymi na dziś

## Functional Requirements

Runda kontrargumentów zakończona dla sześciu pierwotnych wymagań. FR-006 usunięte z MVP na polecenie użytkownika, pozostałe identyfikatory zachowane. FR-007 rozszerzone o podsumowanie nad listą. Użytkownik potwierdził, że podsumowanie i odsetki na liście są zawsze liczone na dziś.

- FR-001: Użytkownik może zalogować się przez Google i korzystać wyłącznie z własnego portfela na różnych urządzeniach. Priority: must-have
  > Socrates: Rozważono koszt logowania i dostępu z różnych urządzeń. Logowanie obowiązkowe; aplikacja przeglądarkowa dostępna publicznie, z prywatnymi danymi po zalogowaniu. Użytkownik zapytał o zasadność kontrargumentu i warunkowo dopuścił limit jednej aktywnej sesji, jeśli upraszczałby wymagania. Limit nie jest zatwierdzonym wymaganiem.
- FR-002: Użytkownik może ręcznie dodać zakup obligacji indeksowanych inflacją o okresie 6, 10 lub 12 lat, podając datę zakupu, emisję, liczbę obligacji, oprocentowanie pierwszego roku i marżę dodawaną do inflacji w kolejnych latach. Priority: must-have
  > Socrates: Rozważono ograniczenie liczby rodzajów obligacji ze względu na koszt obliczeń i weryfikacji. Użytkownik pozostawił wymaganie bez zmian.
- FR-003: Użytkownik może od razu po zalogowaniu zobaczyć pełną listę zakupów z numerem emisji, datą zakupu, kwotą zakupu i odsetkami na dziś oraz przycisk "Dodaj nowe". Priority: must-have
  > Socrates: Rozważono czytelność pełnej listy. Użytkownik dopuścił zbiorcze przeliczanie odsetek raz dziennie dla wszystkich emisji i wyświetlanie zapisanych wyników na dziś. Przy dodaniu i zapisaniu nowej emisji odsetki mają być obliczone od razu i zapisane. Lista pozostaje. Użytkownik następnie potwierdził natychmiastowe przeliczenie odsetek i podsumowania także po edycji.
- FR-004: Użytkownik może filtrować listę według daty zakupu obligacji. Priority: must-have
  > Socrates: Rozważono małą korzyść filtra przy niewielkiej liczbie zakupów. Użytkownik pozostawił wymaganie bez zmian.
- FR-005: Użytkownik może wejść w szczegóły konkretnego zakupu i zmodyfikować jego dane, a po zapisie zobaczyć aktualne odsetki i podsumowanie. Priority: must-have
  > Socrates: Rozważono utrudnione wyjaśnianie zmian wyliczeń po edycji danych. Edycja musi być zawsze możliwa, ponieważ użytkownik może popełnić błąd. Historia zmian nie jest potrzebna.
- FR-007: Użytkownik może zobaczyć nad listą zakupów sekcję podsumowania stanu portfela na dziś, zawierającą datę tego stanu, sumę wszystkich aktywów oraz sumę wszystkich odsetek zgromadzonych na dziś. Priority: must-have
  > Socrates: Rozważono niejasne znaczenie aktywów i odsetek. Podsumowanie pozostaje; użytkownik potwierdził doprecyzowanie definicji w fazie zasad obliczeń.
- FR-008: Aplikacja przechowuje katalog emisji ROS, EDO i ROD w bazie danych, która zastępuje plik JSON jako źródło katalogu. Aplikacja cyklicznie sprawdza, czy opublikowano emisje na nowy miesiąc. Dla każdej opublikowanej emisji, której brakuje w bazie, pobiera i zapisuje nazwę emisji, oprocentowanie pierwszego roku oraz zasady oprocentowania w kolejnych latach, w tym marżę dodawaną do inflacji. Priority: must-have

- FR-009: Właściciel może trwale usunąć jeden własny zakup po potwierdzeniu emisji, daty, liczby sztuk i kapitału. Zmiana danych w innej karcie wymaga ponownego wyboru i potwierdzenia. Po usunięciu filtr pozostaje aktywny, a sumy obejmują cały pozostały portfel. Priority: must-have

## Non-Functional Requirements

- Dopuszczalny błąd wynosi najwyżej 0,1% względem PKO, osobno dla odsetek i kapitału tych samych zakupów na ten sam dzień. PKO jest rozstrzygającym odniesieniem, arkusz może służyć pomocniczo. Dla niezerowej wartości odniesienia błąd względny to różnica bezwzględna podzielona przez kwotę PKO, pomnożona przez 100%. Gdy PKO pokazuje 0,00 zł, aplikacja musi również pokazać dokładnie 0,00 zł.
- Inny użytkownik ani osoba niezalogowana nie mogą odczytać ani zmienić danych portfela właściciela.
- Nowe opublikowane dane inflacji mają być uwzględniane z opóźnieniem nie większym niż 24 godziny. Użytkownik wybrał sprawdzanie źródła raz dziennie.

Użytkownik nie wskazał dodatkowych wymagań jakości na tym etapie.

## Business Logic

Na podstawie zarejestrowanych zakupów obligacji 6-, 10- i 12-letnich aplikacja pokazuje na dziś osobno wartość zakupionych obligacji bez odsetek oraz sumę wypracowanych odsetek brutto, zatrzymując ich naliczanie z końcem danej emisji.

Suma aktywów obejmuje wartość wszystkich zarejestrowanych zakupów bez odsetek, także zakończonych. Suma odsetek obejmuje wypracowane odsetki wszystkich zakupionych emisji. Wszystkie kwoty są brutto; po zakończeniu emisji jej odsetki pozostają w sumie w końcowej kwocie, bez dalszego wzrostu i bez pomniejszenia o podatek.

Użytkownik wpisuje datę zakupu, nazwę emisji, liczbę obligacji, oprocentowanie pierwszego roku i marżę dodawaną do inflacji w kolejnych latach. Jedna obligacja ma wartość 100 PLN zgodnie z ustaleniem użytkownika. Dane inflacji mają obejmować każdy miesiąc z kilkunastu ostatnich lat i być cyklicznie pobierane ze wskazanego przez użytkownika linku. Źródłem wskazanym przez użytkownika jest tabela GUS "Miesięczne wskaźniki cen towarów i usług konsumpcyjnych od 1982 roku", sekcja "Analogiczny miesiąc poprzedniego roku = 100". Obsługiwane zakupy zaczynają się 2014-11-15; zakres rośnie z czasem. Algorytm ma odwzorowywać zasady właściwych listów emisyjnych ROS, EDO i ROD, w tym wybór miesiąca inflacji, kapitalizację, deflację, liczenie dni i zaokrąglenia. Zatwierdzone szczegóły i wyniki weryfikacji F-01 są zapisane poniżej; implementacja silnika i jej testy należą do S-01. MVP zakłada utrzymanie obligacji do planowanego wykupu. Gdy brakuje danych do wyliczenia, zakup można zapisać, jego odsetki są niedostępne, a suma odsetek jest oznaczona jako niepełna.

Podsumowanie i odsetki na liście są zawsze na początek dzisiejszego dnia w strefie Europe/Warsaw. Zakup z dzisiaj ma zero odsetek. Zatwierdzone reguły szczegółowe są zapisane w sekcji Calculation rules. Użytkownik dopuszcza aktualizację raz dziennie. Dodanie lub zapis edycji zakupu musi od razu dawać aktualne odsetki i podsumowanie.

### Calculation rules, confirmed 2026-11-15, verified 2026-11-19

F-01 dostarcza [rejestr zasad i źródeł](../../docs/reference/bond-calculation-rules.md), [JSON v1 przypadków odniesienia](../../docs/reference/bond-calculation-cases.json) oraz [raport weryfikacji](../archive/2026-11-19-verified-bond-calculation-rules/verification.md). Inwentaryzacja na 2026-11-19 obejmuje 389 emisji w trzech grupach: EDO 10-letnie od listopada 2014 oraz ROS 6-letnie i ROD 12-letnie od października 2016. Każda emisja ma przypisane okno sprzedaży, źródło i grupę. EDO1125 ma jawne ograniczenie odtwarzalności do odczytanego cache oficjalnego listu, opisane w D3 rejestru. Nowe emisje wymagają sprawdzenia warunków przed przypisaniem do grupy.

1. Pierwszy rok: oprocentowanie wpisane przez użytkownika. Następne lata: marża wpisana przez użytkownika plus `max(indeks GUS - 100, 0)` punktów procentowych. Stawka obowiązuje cały roczny okres. Stopy wejściowe są w punktach procentowych; do mnożenia należy przeliczyć je na ułamek, np. 3% na `0.03`.
2. Inflacja: wskaźnik roczny GUS z sekcji "Analogiczny miesiąc poprzedniego roku = 100", ogłoszony w miesiącu poprzedzającym początek okresu. Miesiąc publikacji różni się od miesiąca danych, zwykle o jeden miesiąc, więc dane dotyczą zwykle dwóch miesięcy przed początkiem okresu. Zachować odczyt właściwy dla ustalenia stopy i jego źródło. Późniejsza rewizja tego samego miesiąca w bieżącym CSV nie zmienia już ustalonej stopy. D8 rejestru potwierdza to na pierwotnych publikacjach styczniowych i oficjalnej tabeli oprocentowania. Historyczne zasilenie wymaga także datowanych publikacji GUS lub potwierdzenia ogłoszonych stóp w oficjalnych tabelach; sam aktualny CSV nie wystarcza do odtworzenia wszystkich okresów.
3. Kapitalizacja roczna. Pełne okresy mnożą podstawę przez kolejne czynniki `1 + stopa`, z pełną precyzją pośrednią, bez zaokrąglania podstawy po każdym roku. Oficjalna tabela EDO1124 rozróżnia tę regułę od przedwczesnego zaokrąglenia. Nie przyjmujemy codziennej kapitalizacji.
4. Wycena brutto w trakcie okresu: nominał jednej obligacji razy iloczyn czynników pełnych lat razy `(1 + stopa bieżącego okresu × liczba upłyniętych dni / faktyczna liczba dni okresu)`. To zatwierdzona adaptacja części odsetkowej wzoru z załącznika o wcześniejszym wykupie, bez potrącenia opłaty. Oficjalne tabele wszystkich trzech grup i dwie prywatne kontrole PKO potwierdzają opisane przykłady. Nie jest to odbiór przyszłego silnika.
5. Dni: rzeczywiste dni kalendarzowe z włączeniem początku okresu i wyłączeniem daty wyceny. Mianownik to faktyczna długość danego rocznego okresu, 365 lub 366 dni. "Na dziś" oznacza początek dzisiejszego dnia w Europe/Warsaw; zakup z dzisiaj ma zero odsetek. Rocznica zamyka poprzedni okres i rozpoczyna kolejny z zerem upłyniętych dni. Potwierdzono 29 lutego jako datę wyceny. Lutowe emisje z lat przestępnych w zbadanym zakresie kończą sprzedaż 28 lutego, więc zestaw nie dopuszcza fikcyjnego zakupu 29 lutego. Warunki przyszłej emisji wymagają osobnego sprawdzenia.
6. Zaokrąglenia: zachować precyzję pośrednią, zaokrąglić końcową wartość jednej obligacji do groszy metodą dziesiętną HALF_UP dla nieujemnych kwot i dopiero pomnożyć przez liczbę sztuk. Dokładną połowę grosza w górę potwierdzają oficjalne tabele EDO, ROS i ROD; przykłady EDO0333 i ROD0236 wykluczają half-even. Kapitał to `100 PLN × liczba sztuk`, a odsetki to zaokrąglona wartość jednej obligacji pomniejszona o 100 PLN, następnie pomnożona przez liczbę sztuk.

Po planowanym końcu naliczanie zatrzymuje się na wartości końcowej brutto, także po przesunięciu wypłaty na dzień roboczy. Odsetki pozostają w sumie bez dalszego wzrostu. Wcześniejszy wykup i podatek nie wchodzą do MVP. Brak potrzebnego CPI pozostawia znany kapitał, a odsetki są niedostępne; nie wolno zastępować ich zerem.

Właściciel 2026-11-19 zaakceptował w fazie 1 interpretację D6: znak dodawania w jednym wzorze ROS1022 traktujemy jako literówkę i zachowujemy mnożenie zgodne z opisem kapitalizacji, załącznikiem 2 i zatwierdzoną zasadą PRD. Jest to udokumentowana interpretacja, bez oficjalnej erraty. W fazie 2 właściciel odebrał porównanie PKO i wymaganie zachowania właściwej wersji publikacji CPI z D8. Nie zmieniono zatwierdzonego wzoru. Każda przyszła sprzeczność wymagająca korekty PRD wymaga decyzji właściciela zapisanej z dowodem, wpływem liczbowym i uzasadnieniem.

S-01 ma użyć 36 przypadków wyceny przeciw rzeczywistemu silnikowi oraz 12 `dateSelectionCases` przeciw konwersji UTC na datę Europe/Warsaw, również w workerd. `npm run validate:bond-references` potwierdza kontrakt i pokrycie danych; nie sprawdza obliczeń produkcyjnych. Końcowy odbiór F-01 pozostaje ręcznym kryterium fazy 3 w `## Progress` planu.

## Access Control

Logowanie przez konto Google. Jeden rodzaj użytkownika. Każdy użytkownik widzi i obsługuje wyłącznie własny portfel, dostępny na różnych urządzeniach. Brak współdzielenia portfela w pierwszej wersji. Aplikacja jest dostępna publicznie w przeglądarce; logowanie jest obowiązkowe przed dostępem do danych portfela.

## Non-Goals

- Wybór historycznej daty wyceny i wykres zmian. MVP pokazuje stan na dziś.
- Import zakupów z arkusza. W MVP wystarcza ręczne dodawanie.
- Prognozy przyszłych wartości. MVP nie przyjmuje założeń przyszłej inflacji.
- Widok aktualnej oferty dla użytkownika i rekomendacje zamian. To docelowe rozszerzenia poza pierwszą wersją.
- Obligacje 4-letnie. Użytkownik wyłączył je ze względu na potrzebę uwzględniania corocznych wypłat.
- Wcześniejszy wykup. MVP zakłada utrzymanie obligacji do planowanego terminu.
- Historia zmian danych zakupu. Wystarcza edycja umożliwiająca poprawienie błędów.
- Współdzielenie portfeli i dodatkowe role. Użytkownik obsługuje wyłącznie własny portfel.

## Open Questions

1. Rozstrzygnięte w F-01: najwcześniejszy wymagany miesiąc danych inflacji to **2015-09**. Zakup EDO1124 z dolnej granicy 2014-11-15 ma pierwszy indeksowany okres od 2015-11-15, wymagający publikacji z października 2015. GUS opublikował 2015-10-15 indeks za wrzesień 2015 równy 99,2. Późniejszy start ROS/ROD nie przesuwa granicy wstecz. Źródła i wyprowadzenie: [Inflation coverage](../../docs/reference/bond-calculation-rules.md#inflation-coverage). Historia musi zachować wersje publikacji właściwe przy ustalaniu stóp zgodnie z D8; zakres rośnie, bez usuwania dawnych odczytów. Wymaganie aktualności do 24 godzin i codzienne sprawdzanie pozostają bez zmian; ich pogodzenie, także przy awarii, jest nadal otwartym pytaniem 3 roadmapy.
2. Rozstrzygnięte w F-01 w zakresie reguł i danych odniesienia: trzy grupy obejmują 389 emisji na 2026-11-19, a granice dat, kapitalizacja, deflacja i dokładnie pół grosza mają dowody w [rejestrze zasad](../../docs/reference/bond-calculation-rules.md#calculation-rules), [zestawie JSON v1](../../docs/reference/bond-calculation-cases.json) i [raporcie](../archive/2026-11-19-verified-bond-calculation-rules/verification.md). Oficjalne tabele pokrywają EDO, ROS i ROD; dwie prywatne kontrole PKO mają dokładną zgodność do grosza osobno dla kapitału i odsetek. Zachowano tolerancję 0,1% i dokładne zero przy zerowym odniesieniu. Ograniczenie cache EDO1125 i decyzja D6 pozostają jawne. Potwierdzenie reguł nie zastępuje testów implementacji S-01 ani końcowego odbioru F-01 przez właściciela.
3. Z którego źródła i jak często pobierać informacje o nowych emisjach? Do ustalenia podczas planowania FR-008.
