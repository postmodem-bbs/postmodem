# SPDX-License-Identifier: AGPL-3.0-or-later

skip-to-content = Przejdź do treści
nav-label = Nawigacja główna
nav-index = Strona główna forum
nav-search = Szukaj
nav-members = Użytkownicy

welcome-title = Witaj na forum { $board }
welcome-body = To forum jest zupełnie nowe. Działy, tematy i posty pojawią się w kolejnym etapie.

posts-count = { $count ->
    [one] { $count } post
    [few] { $count } posty
    [many] { $count } postów
   *[other] { $count } posta
}

footer-powered = Napędzane przez { $product } { $version }
footer-source = Kod źródłowy
footer-licence = Licencja GNU AGPL v3
release-notes-link = Informacje o wydaniach
release-notes-title = Informacje o wydaniach
release-notes-intro = Co zmieniło się w kolejnych wersjach Postmodemu, od najnowszej. To forum działa na wersji { $version }.
release-notes-unreleased = Jeszcze niewydane
release-notes-current = Wersja tego forum
release-notes-current-build = To forum działa na kompilacji z tymi zmianami
release-notes-empty = Ta kompilacja nie zawiera informacji o wydaniach.
release-notes-kind-added = Dodano
release-notes-kind-changed = Zmieniono
release-notes-kind-deprecated = Przestarzałe
release-notes-kind-removed = Usunięto
release-notes-kind-fixed = Poprawiono
release-notes-kind-security = Bezpieczeństwo
language-label = Język
theme-label = Motyw
theme-board-default = Domyślny motyw forum
colour-scheme-label = Schemat kolorów
setting-core-board-defaultTheme = Domyślny motyw
theme-light = Jasny
theme-dark = Ciemny
theme-system = Systemowy

bb-you-guest = gość
bb-hidden-content = Ta treść jest ukryta.

guest = Gość
by-author = przez { $name }
breadcrumb-label = Jesteś tutaj
board-empty = To forum nie ma jeszcze działów. Uruchom „postmodem seed-demo”, żeby wypełnić je przykładową treścią.

index-forum = Forum
index-topics = Tematy
index-posts = Posty
index-last-post = Ostatni post
index-no-posts = Brak postów
index-restricted = Ograniczony dostęp: nie możesz czytać tego forum
index-subforums = Podfora
index-locked = (zablokowane)

topics-count = { $count ->
    [one] { $count } temat
    [few] { $count } tematy
    [many] { $count } tematów
   *[other] { $count } tematu
}
users-count = { $count ->
    [one] { $count } zarejestrowanego użytkownika
   *[other] { $count } zarejestrowanych użytkowników
}
stats-heading = Statystyki
stats-totals = Nasi użytkownicy napisali { $posts } w { $topics }. Mamy { $users }.
stats-newest-label = Najnowszy użytkownik:
online-hidden = status ukryty
# Kto jest na forum (#142): na stronie głównej i na /viewonline.php.
online-title = Kto jest na forum
online-summary = Na forum w ciągu ostatnich { $minutes } minut: { $total } ({ $members }, { $hidden }, { $guests })
online-total = { $count ->
    [one] { $count } osoba
    [few] { $count } osoby
    [many] { $count } osób
   *[other] { $count } osoby
}
online-members = { $count ->
    [one] { $count } zarejestrowany
   *[other] { $count } zarejestrowanych
}
online-hidden-count = { $count ->
    [one] { $count } ukryty
   *[other] { $count } ukrytych
}
online-guests = { $count ->
    [one] { $count } gość
   *[other] { $count } gości
}
online-more = i jeszcze { $count }
online-record = Najwięcej osób naraz: { $count }
online-link = Zobacz, kto gdzie jest
online-caption = Użytkownicy na forum
online-last-activity = Ostatnia aktywność
online-location = Gdzie
online-nobody = Brak użytkowników do pokazania.
online-place-profile = Przegląda profil
online-place-online = Kto jest na forum
online-place-elsewhere = W innym miejscu forum

forum-topic = Temat
forum-author = Autor
forum-replies = Odpowiedzi
forum-views = Wyświetleń
forum-no-topics = W tym dziale nie ma jeszcze tematów.
forum-category-hint = Wybierz dział:

topic-announcement = Ogłoszenie
topic-sticky = Przyklejony
topic-locked = Zablokowany
topic-poll = Ankieta
topic-moved = Przeniesiony

pagination-label = Strony
pagination-status = Strona { $current } z { $total }
pagination-prev = Poprzednia
pagination-next = Następna
pagination-goto = Strona { $n }

post-permalink = Link do tego posta
post-author-posts = Posty: { $count }
post-author-joined = Dołączył(a)
post-guest = gość

## Error pages
error-404-title = Nie znaleziono strony
error-404-body = To forum, temat lub post nie istnieje albo nie masz uprawnień, by je zobaczyć.
error-403-title = Brak dostępu
error-403-body = To forum istnieje, ale nie masz uprawnień do czytania go. Zalogowanie się może pomóc.
error-other-title = Coś poszło nie tak
error-other-body = Nie udało się wyświetlić tej strony. Spróbuj ponownie za chwilę.
error-back = Wróć do strony głównej forum

## Accounts
signed-in-as = Zalogowano jako { $name }
login-link = Zaloguj się
register-link = Zarejestruj się
logout = Wyloguj się
logout-everywhere = Wyloguj na wszystkich urządzeniach
logout-everywhere-hint = { $count ->
    [0] Nie jesteś zalogowany(-a) nigdzie indziej.
    [one] Jesteś zalogowany(-a) również na jednym innym urządzeniu.
    [few] Jesteś zalogowany(-a) również na { $count } innych urządzeniach.
   *[many] Jesteś zalogowany(-a) również na { $count } innych urządzeniach.
}
login-title = Logowanie
login-signed-in-as = Jesteś zalogowany(-a) jako { $name }.
login-name = Nazwa użytkownika lub adres e-mail
login-password = Hasło
login-submit = Zaloguj się
login-no-account = Nie masz jeszcze konta?
login-error-invalid = Nieprawidłowa nazwa użytkownika lub hasło.
login-error-inactive = To konto nie może się teraz zalogować. Jeśli to pomyłka, skontaktuj się z administracją forum.
login-error-throttled = Zbyt wiele prób. Odczekaj { $seconds ->
    [one] sekundę
    [few] { $seconds } sekundy
   *[many] { $seconds } sekund
} i spróbuj ponownie.
register-title = Rejestracja
register-username = Nazwa użytkownika
register-username-hint = Od 2 do 25 liter lub cyfr; spacje, kropki, myślniki i podkreślenia mogą stać między nimi.
register-email = Adres e-mail
register-email-hint = Służy do logowania i resetu hasła. Nigdy nie jest pokazywany innym użytkownikom.
register-password = Hasło
register-password-hint = Co najmniej 10 znaków. Kilka niezwiązanych ze sobą słów to mocne hasło.
register-rules = Regulamin forum
register-accept-rules = Przeczytałem(-am) i akceptuję regulamin forum
register-minimum-age = Mam co najmniej { $age } lat
register-submit = Załóż konto
register-have-account = Masz już konto?
register-error-throttled = Zbyt wiele rejestracji z Twojej sieci. Spróbuj ponownie za { $minutes ->
    [one] minutę
    [few] { $minutes } minuty
   *[many] { $minutes } minut
}.
register-welcome = Witaj na pokładzie, { $name }! Jesteś zalogowany(-a).
form-has-errors = Popraw pola oznaczone poniżej.
username-error-too-short = Nazwa użytkownika jest za krótka.
username-error-too-long = Nazwa użytkownika jest za długa (najwyżej 25 znaków).
username-error-characters = Używaj tylko liter, cyfr, spacji, kropek, myślników i podkreśleń.
username-error-edges = Spacje, kropki, myślniki i podkreślenia mogą stać tylko pojedynczo, między literami lub cyframi.
username-error-mixed-scripts = Użyj jednego alfabetu: mieszanie np. liter łacińskich i cyrylicy jest niedozwolone.
username-error-disallowed = Ta nazwa użytkownika jest zarezerwowana.
username-error-taken = Ta nazwa użytkownika, albo bardzo do niej podobna, jest już zajęta.
email-error-invalid = To nie wygląda na adres e-mail.
email-error-taken = Konto z tym adresem e-mail już istnieje.
password-error-too-short = Hasło musi mieć co najmniej 10 znaków.
password-error-too-long = Hasło jest za długie.
password-error-same-as-name = Hasło nie może być Twoją nazwą użytkownika ani adresem e-mail.
rules-error-required = Aby się zarejestrować, musisz zaakceptować regulamin.
minimum-age-error-required = Aby się zarejestrować, potwierdź, że masz co najmniej { $age } lat.
minimum-age-error-changed = Minimalny wiek zmienił się, gdy formularz był otwarty. Potwierdź, że masz co najmniej { $age } lat.
rules-default =
    Bądź życzliwy(-a). Spieraj się z poglądami, nie z ludźmi.

    Bez spamu, reklam i treści niezgodnych z prawem. Posty łamiące regulamin mogą zostać poprawione lub usunięte przez moderatorów.

    Pisz tak, by inni mogli to przeczytać: opisowy tytuł tematu pomaga wszystkim.

## E-mail verification and password reset
mail-verify-subject = Potwierdź adres e-mail na forum { $board }
mail-verify-body =
    Cześć { $name },

    ktoś (miejmy nadzieję, że Ty) założył na forum { $board } konto „{ $name }” z tym adresem e-mail. Aby dokończyć, otwórz ten link:

    { $link }

    Link działa raz i przez 7 dni. Jeśli to nie Ty, zignoruj tę wiadomość, a konto nie zostanie aktywowane.
mail-reset-subject = Reset hasła na forum { $board }
mail-reset-body =
    Cześć { $name },

    ktoś (miejmy nadzieję, że Ty) poprosił o reset hasła do konta „{ $name }” na forum { $board }. Aby ustawić nowe hasło, otwórz ten link:

    { $link }

    Link działa raz i przez godzinę. Jeśli to nie Ty, zignoruj tę wiadomość: Twoje hasło się nie zmieni.
verify-title = Potwierdź adres e-mail
verify-sent = Prawie gotowe! Wysłaliśmy link na Twój adres e-mail. Otwórz go, aby aktywować konto. Wiadomość może dojść po chwili; zajrzyj też do spamu.
verify-confirm-text = Potwierdź adres e-mail konta „{ $name }” i zaloguj się.
verify-confirm-submit = Potwierdź i zaloguj
verify-invalid = Ten link wygasł albo został już użyty. Zaloguj się, aby dostać nowy.
verified-notice = Dziękujemy, { $name }! Adres e-mail jest potwierdzony, a Ty jesteś zalogowany(-a).
login-error-unverified = Twój adres e-mail nie jest jeszcze potwierdzony. Otwórz wysłany link albo poproś o nowy.
login-resend = Wyślij nowy link
login-resent = Jeśli to konto czeka na potwierdzenie, wysłaliśmy nowy link na jego adres e-mail.
login-forgot = Nie pamiętasz hasła?
login-demo-title = Forum demonstracyjne
login-demo-intro = To forum jest pokazem: zaloguj się na dowolne z tych kont. Wszystkie mają hasło { $password }.
login-demo-as = Zaloguj jako { $name }
login-demo-admin = Panel administracyjny: ustawienia, fora, grupy, użytkownicy, uprawnienia.
login-demo-moderator = Moderator: zgłoszenia, zamykanie, przenoszenie, dzielenie i łączenie tematów.
login-demo-member = Użytkownik: pisanie, prywatne wiadomości, obserwowanie, zgłoszenia i własny profil.
login-demo-showcase = Użytkowniczka z pełnym profilem: awatar, podpis, specjalna ranga, prywatne wiadomości.
reset-title = Reset hasła
reset-request-text = Podaj adres e-mail swojego konta, a wyślemy link do ustawienia nowego hasła.
reset-request-submit = Wyślij link
reset-requested = Jeśli jakieś konto używa tego adresu, wysłaliśmy na niego link. Działa przez godzinę.
reset-error-throttled = Zbyt wiele prób z Twojej sieci. Spróbuj ponownie później.
reset-new-text = Ustaw nowe hasło dla konta „{ $name }”. Zostaniesz wylogowany(-a) na pozostałych urządzeniach.
reset-new-password = Nowe hasło
reset-submit = Zapisz i zaloguj
reset-invalid = Ten link wygasł albo został już użyty. Poniżej możesz poprosić o nowy.
reset-done-notice = Hasło zostało zmienione, a Ty jesteś zalogowany(-a). Pozostałe urządzenia zostały wylogowane.

## Profiles
profile-title = Profil użytkownika { $name }
profile-last-seen = Ostatnia wizyta
profile-avatar = Awatar użytkownika { $name }
profile-contact = Kontakt z użytkownikiem { $name }
profile-send-message = Wyślij prywatną wiadomość
profile-send-email = Wyślij e-mail przez forum
profile-find-posts = Znajdź wszystkie posty użytkownika { $name }
profile-online = Teraz na forum
profile-online-hidden = Teraz na forum (status ukryty przed innymi)
profile-post-stats = { $share }% wszystkich postów, { $perDay } dziennie
member-mail-title = E-mail do użytkownika { $name }
member-mail-back = Wróć do profilu użytkownika { $name }
member-mail-intro = Forum wyśle Twoją wiadomość. { $name } nie zobaczy Twojego adresu e-mail, a Ty nie zobaczysz jego; odpowiedź może przyjść prywatną wiadomością.
member-mail-copy = Wyślij mi kopię
member-mail-send = Wyślij e-mail
member-mail-sent = Twoja wiadomość do użytkownika { $name } jest w drodze.
member-mail-error-disabled = E-maile między użytkownikami są na tym forum wyłączone.
member-mail-error-sign-in = Zaloguj się, aby wysłać e-mail.
member-mail-error-forbidden = Nie możesz wysyłać e-maili do użytkowników.
member-mail-error-recipient = Do tego użytkownika nie można napisać e-maila.
member-mail-error-self = Nie możesz wysłać e-maila do siebie.
member-mail-error-new-member = Nowi użytkownicy mogą wysyłać e-maile po pierwszych postach.
member-mail-error-subject-missing = Wpisz temat.
member-mail-error-subject-long = Temat jest za długi.
member-mail-error-body-missing = Wpisz wiadomość.
member-mail-error-body-long = Wiadomość jest za długa (najwyżej 5000 znaków).
member-mail-error-throttled = Wysłano kilka e-maili w krótkim czasie. Spróbuj później.
mail-member-subject = [{ $board }] { $subject }
mail-member-body =
    Witaj { $to },

    { $from } wysłał(a) Ci tę wiadomość przez forum { $board }. Twojego adresu e-mail nie widział(a).

    -----
    { $message }
    -----

    Aby odpowiedzieć, wyślij { $from } prywatną wiadomość: { $reply }
    Profil: { $profile }

    Dostajesz takie wiadomości, bo pozwalasz użytkownikom pisać do Ciebie e-maile. Możesz to wyłączyć na stronie konta: { $account }
mail-member-copy-subject = [{ $board }] Kopia: { $subject }
mail-member-copy-body =
    To kopia wiadomości, którą wysłałeś(-aś) do { $to } przez forum { $board }.

    -----
    { $message }
    -----
profile-recent-topics = Ostatnie tematy
profile-no-topics = Brak tematów do pokazania.

## Polls
poll-results = Wyniki ankiety
poll-percent = { $percent }%
poll-votes = { $count ->
    [one] { $count } głos
    [few] { $count } głosy
    [many] { $count } głosów
   *[other] { $count } głosu
}
poll-total = Wszystkich głosów: { $count }
poll-hidden = Wyniki będą widoczne po zakończeniu ankiety.
poll-ends = Koniec
poll-ended = Zakończona
poll-vote = Głosuj
poll-view-results = Pokaż wyniki
poll-you-voted = Twój głos w tej ankiecie został oddany.
poll-end-now = Zakończ ankietę teraz
poll-error-sign-in = Zaloguj się, aby zagłosować.
poll-error-not-found = Ta ankieta nie istnieje (już).
poll-error-forbidden = Nie możesz tego tutaj zrobić.
poll-error-locked = Ten temat jest zamknięty, więc ankieta nie przyjmuje głosów.
poll-error-ended = Ta ankieta się zakończyła.
poll-error-already-voted = Twój głos w tej ankiecie został już oddany.
poll-error-no-option = Wybierz jedną z odpowiedzi.

## Posting
posting-new-topic = Nowy temat
posting-reply = Odpowiedz
posting-edit = Edycja posta
posting-delete = Usuwanie posta
posting-in-topic = W temacie
posting-title = Tytuł tematu
posting-subject = Temat posta
posting-optional = opcjonalnie
posting-type = Rodzaj tematu
posting-type-normal = Zwykły
posting-type-sticky = Przyklejony
posting-type-announcement = Ogłoszenie
posting-body = Treść
posting-toolbar = Formatowanie
posting-tag-b = Pogrubienie
posting-tag-i = Kursywa
posting-tag-u = Podkreślenie
posting-tag-quote = Cytat
posting-tag-code = Kod
posting-tag-url = Link
posting-tag-img = Obrazek
posting-tag-list = Lista
posting-tag-list-numbered = Lista numerowana
posting-tag-color = Kolor
posting-tag-size = Rozmiar
posting-color-darkred = Ciemnoczerwony
posting-color-red = Czerwony
posting-color-orange = Pomarańczowy
posting-color-brown = Brązowy
posting-color-yellow = Żółty
posting-color-green = Zielony
posting-color-olive = Oliwkowy
posting-color-cyan = Błękitny
posting-color-blue = Niebieski
posting-color-darkblue = Ciemnoniebieski
posting-color-indigo = Indygo
posting-color-violet = Fioletowy
posting-color-white = Biały
posting-color-black = Czarny
posting-size-7 = Bardzo mały
posting-size-9 = Mały
posting-size-12 = Normalny
posting-size-18 = Duży
posting-size-24 = Bardzo duży
posting-bbcode-hint = Działa BBCode: [b]pogrubienie[/b], [quote]…[/quote], [url]https://…[/url]. Emotikony też.
posting-mention-hint = Aby wspomnieć o kimś, napisz @nazwa.
posting-mention-list = Osoby, o których można wspomnieć
posting-mention-count = { $count ->
    [one] Pasuje 1 osoba. Aby ją wybrać, naciśnij strzałkę w dół.
    [few] Pasują { $count } osoby. Aby wybrać, naciśnij strzałkę w dół.
   *[many] Pasuje { $count } osób. Aby wybrać, naciśnij strzałkę w dół.
}
posting-options = Opcje
posting-disable-bbcode = Wyłącz BBCode w tym poście
posting-disable-smilies = Wyłącz emotikony w tym poście
posting-attach-signature = Dołącz podpis autora
posting-review = Przegląd tematu
posting-submit = Wyślij
posting-save = Zapisz
posting-preview = Podgląd
posting-cancel = Anuluj
posting-delete-confirm = Usunąć ten post? Moderatorzy nadal będą go widzieć.
posting-delete-submit = Usuń
posting-quote = Cytuj
posting-edit-link = Edytuj
posting-delete-link = Usuń
posting-error-sign-in = Zaloguj się, żeby pisać.
posting-error-not-found = Ten temat lub forum nie istnieje (już).
posting-error-forbidden = Nie możesz tego zrobić w tym miejscu.
posting-error-locked = Ten temat jest zamknięty.
posting-error-flood = Piszesz za szybko. Spróbuj za { $seconds } s.
posting-error-title-missing = Nadaj tematowi tytuł.
posting-error-title-long = Tytuł jest za długi (najwyżej 100 znaków).
posting-error-body-missing = Napisz wiadomość.
posting-error-body-long = Wiadomość jest za długa.
posting-error-not-last-post = Swój post możesz usunąć tylko, dopóki nikt na niego nie odpowiedział.
posting-poll = Ankieta
posting-poll-start = Dodaj ankietę
posting-poll-intro = Opcjonalnie: zostaw pytanie puste, jeśli temat ma być bez ankiety.
posting-poll-question = Pytanie
posting-poll-option = Odpowiedź { $n }
posting-poll-options-hint = Najwyżej { $max } odpowiedzi. Wyczyść odpowiedź, aby ją usunąć.
posting-poll-add = Dodaj odpowiedź
posting-poll-days = Czas trwania w dniach
posting-poll-days-hint = 0: ankieta nigdy się nie kończy.
posting-poll-delete = Usuń ankietę
posting-poll-moderator-note = W tej ankiecie już głosowano. Twoje zmiany trafią do dziennika moderacji, a usunięcie odpowiedzi usuwa jej głosy.
posting-poll-locked-note = W tej ankiecie już głosowano, więc zmienić ją może tylko moderator.
posting-error-poll-question-missing = Wpisz pytanie ankiety.
posting-error-poll-question-long = Pytanie ankiety jest za długie (najwyżej 255 znaków).
posting-error-poll-options-few = Ankieta potrzebuje co najmniej dwóch odpowiedzi.
posting-error-poll-options-many = Ankieta ma za dużo odpowiedzi (najwyżej { $max }).
posting-error-poll-option-long = Odpowiedź jest za długa (najwyżej 255 znaków).
posting-error-poll-days = Podaj czas trwania jako liczbę całkowitą dni, od 0 do 3650.
posting-error-poll-locked = W tej ankiecie już głosowano, więc zmienić ją może tylko moderator.
post-edited = { $count ->
    [one] Edytowany raz, ostatnio
    [few] Edytowany { $count } razy, ostatnio
    [many] Edytowany { $count } razy, ostatnio
   *[other] Edytowany { $count } razy, ostatnio
}
topic-locked-hint = Ten temat jest zamknięty: nie można w nim odpowiadać.
topic-new-replies = { $count ->
    [one] 1 nowa odpowiedź od otwarcia strony: pokaż ją
    [few] { $count } nowe odpowiedzi od otwarcia strony: pokaż je
   *[many] { $count } nowych odpowiedzi od otwarcia strony: pokaż je
}

## Bans
banned-title = Masz zakaz korzystania z tego forum.
banned-reason = Powód:
email-error-banned = Tego adresu e-mail nie można tu użyć.

## Moderation
modcp-title = Moderuj temat
modcp-link = Moderuj
modcp-reason = Powód
modcp-lock = Zamknij temat
modcp-unlock = Otwórz temat
modcp-move = Przenieś temat
modcp-move-to = Przenieś do
modcp-move-shadow = Zostaw w starym forum odnośnik „przeniesiony”
modcp-merge = Połącz z innym tematem
modcp-merge-target = Temat docelowy (numer lub link)
modcp-merge-hint = Wszystkie posty tego tematu trafią tam; linki do tego tematu też będą tam prowadzić.
modcp-split = Podziel temat
modcp-split-posts = Posty do przeniesienia do nowego tematu
modcp-split-title = Tytuł nowego tematu
modcp-split-forum = Forum nowego tematu
modcp-delete = Usuń temat
modcp-delete-confirm = Tak, usuń ten temat ze wszystkimi postami
modcp-error-forbidden = Nie możesz tego zrobić w tym forum.
modcp-error-not-found = Taki temat lub forum nie istnieje.
modcp-error-same-forum = Temat już jest w tym forum.
modcp-error-title-missing = Nadaj nowemu tematowi tytuł.
modcp-error-title-long = Tytuł jest za długi (najwyżej 100 znaków).
modcp-error-nothing-selected = Wybierz część postów, ale nie wszystkie.
modcp-error-invalid = Nie udało się: sprawdź formularz.

## Package: quick-reply
quick-reply-heading = Szybka odpowiedź

## Package: reports
edit-policy-admin-post = Tylko administrator może zmienić post administratora.
edit-policy-window-closed = { $minutes ->
    [one] Post można zmienić przez minutę od napisania; poproś moderatora.
    [few] Post można zmienić przez { $minutes } minuty od napisania; poproś moderatora.
   *[many] Post można zmienić przez { $minutes } minut od napisania; poproś moderatora.
}
revisions-link = Historia
revisions-title = Historia postu
revisions-back = Wróć do postu
revisions-current = Obecna wersja
revisions-replaced = Zastąpiona { $when }
revisions-by = edytował(a) { $name }
core-package-error = Coś poszło nie tak przy sprawdzaniu. Spróbuj ponownie później.
reports-report = Zgłoś
reports-queue = Zgłoszenia
reports-title = Zgłoś post
reports-reason = Co jest nie tak z tym postem?
reports-submit = Wyślij do moderatorów
reports-sent = Dziękujemy: moderatorzy dostali zgłoszenie.
reports-already = Ten post już zgłosiłeś; moderatorzy się nim zajmą.
reports-error-reason = Napisz krótko, co jest nie tak (do 1000 znaków).
reports-queue-title = Otwarte zgłoszenia
reports-queue-empty = Brak otwartych zgłoszeń. Cisza i spokój.
reports-by = Zgłosił(a) { $name }
reports-outcome = Rozstrzygnięcie
reports-close = Zamknij zgłoszenie
reports-view-post = Zobacz post

## Package: unread-tracking
unread-new = nowe
unread-mark-forum = Oznacz forum jako przeczytane
unread-mark-all = Oznacz wszystkie fora jako przeczytane

## Notifications
mail-digest-subject = { $count ->
    [one] Nowe odpowiedzi w obserwowanym temacie na forum { $board }
    [few] Nowe odpowiedzi w { $count } obserwowanych tematach na forum { $board }
   *[other] Nowe odpowiedzi w { $count } obserwowanych tematach na forum { $board }
}
mail-digest-topic =
    „{ $topic }”: { $count ->
        [one] 1 nowa odpowiedź
        [few] { $count } nowe odpowiedzi
       *[other] { $count } nowych odpowiedzi
    }
    { $link }
mail-digest-body =
    Cześć { $name },

    Oto co się wydarzyło na forum { $board } w obserwowanych przez Ciebie tematach:

    { $topics }

    To podsumowanie dostajesz raz dziennie. Żeby dostawać e-maile od razu albo wcale,
    zmień „E-mail o odpowiedziach” w ustawieniach: { $settings }
mail-mention-subject = { $author } wspomina o Tobie w temacie „{ $topic }”
mail-mention-body =
    Cześć { $name },

    { $author } wspomina o Tobie w temacie „{ $topic }” na forum { $board }:

    { $excerpt }

    Przeczytaj: { $link }

    Te e-maile możesz wyłączyć w sekcji Powiadomienia na stronie konta: { $settings }
mail-reply-subject = Nowa odpowiedź w temacie „{ $topic }”
mail-reply-body =
    Cześć { $name },

    { $author } odpowiedział(a) w temacie „{ $topic }” na forum { $board }:

    { $excerpt }

    Przeczytaj: { $link }

    Obserwujesz ten temat. Kolejny e-mail o nim dostaniesz dopiero po ponownej wizycie.
    Żeby przestać obserwować, otwórz temat i wybierz „Przestań obserwować”: { $unwatch }
mail-pm-subject = Nowa prywatna wiadomość na forum { $board }
mail-pm-body =
    Cześć { $name },

    { $from } wysłał(a) Ci prywatną wiadomość na forum { $board }.

    Przeczytaj: { $link }

    Te e-maile możesz wyłączyć w ustawieniach konta.
watch-start = Obserwuj temat
watch-stop = Przestań obserwować

## Private messages
pm-title = Prywatne wiadomości
pm-folders = Foldery
pm-inbox = Odebrane
pm-sent = Wysłane
pm-new = Nowa wiadomość
pm-sent-notice = Wiadomość wysłana.
pm-empty = Nic tu nie ma.
pm-subject = Temat
pm-from = Od
pm-to = Do
pm-date = Data
pm-not-read = jeszcze nieprzeczytana
pm-reply = Odpowiedz
pm-delete = Usuń
pm-send = Wyślij
pm-header = Wiadomości
pm-error-sign-in = Zaloguj się, żeby wysyłać wiadomości.
pm-error-forbidden = Nie możesz wysyłać prywatnych wiadomości.
pm-error-recipient-unknown = Nie ma użytkownika o takiej nazwie.
pm-error-inbox-full = Skrzynka odbiorcy jest pełna. Spróbuj później.
pm-error-subject-missing = Nadaj wiadomości temat.
pm-error-subject-long = Temat jest za długi (najwyżej 100 znaków).
pm-error-body-missing = Napisz wiadomość.
pm-error-body-long = Wiadomość jest za długa.
pm-error-flood = Wysyłasz za szybko. Spróbuj za { $seconds } s.
reports-closed-subject = Twoje zgłoszenie zostało rozpatrzone
reports-closed-body = Moderatorzy zajęli się zgłoszonym przez Ciebie postem ({ $link }).{ $outcome }

## Account
account-title = Twoje konto
account-link = Konto
account-intro = Zalogowano jako { $name }
account-profile = Profil
account-saved = Zapisano.
account-signature = Podpis
account-signature-now = Twój obecny podpis:
account-avatar = Awatar
account-avatar-current = Twój awatar
account-avatar-none = Nie masz awatara.
account-avatar-remove = Usuń mój awatar
account-avatar-limits = PNG, GIF, JPEG lub WebP, najwyżej { $kb } KB i { $width } × { $height } pikseli. Większe obrazki są odrzucane, a nie zmniejszane.
account-avatar-file = Wyślij obrazek
account-avatar-link = Albo pobierz go z linku
account-avatar-link-hint = Forum pobiera obrazek raz i trzyma własną kopię.
account-avatar-use = Użyj tego awatara
account-avatar-gallery = Galeria
account-avatar-category = Kategoria
account-avatar-show = Pokaż
account-avatar-error-empty = Wybierz obrazek albo podaj link.
account-avatar-error-large = Obrazek jest większy niż { $kb } KB.
account-avatar-error-dimensions = Obrazek jest większy niż { $width } × { $height } pikseli.
account-avatar-error-type = To nie jest obrazek PNG, GIF, JPEG ani WebP, którego forum może użyć.
account-avatar-error-fetch = Nie udało się pobrać obrazka z tego linku.
account-avatar-error-address = Ten link prowadzi pod adres, z którego forum nie pobiera.
account-notifications = Powiadomienia
account-notify-pm = Wysyłaj mi e-mail, gdy dostanę prywatną wiadomość
account-auto-watch = Obserwuj tematy, które zakładam lub w których odpowiadam
account-allow-email = Pozwól użytkownikom pisać do mnie e-maile przez forum (nie zobaczą mojego adresu)
account-posting = Pisanie postów
account-attach-signature = Zawsze dołączaj mój podpis
account-allow-bbcode = Zawsze zezwalaj na BBCode w moich postach
account-allow-smilies = Zawsze zezwalaj na emotikony w moich postach
account-privacy = Prywatność
account-hide-online = Ukryj mój status (inni nie zobaczą, kiedy jestem na forum)
account-regional = Czas i język
account-language-auto = Język przeglądarki
account-language-hint = W tym języku wyświetla się forum i przychodzą e-maile z forum.
account-timezone = Strefa czasowa
account-timezone-board = Strefa czasowa forum ({ $zone })
account-timezone-hint = Według niej pokazywane są daty na forum i wysyłane dzienne podsumowanie.
account-date-format = Format daty
account-date-format-board = Format forum
pref-core-replyMail = E-mail o odpowiedziach w obserwowanych tematach
pref-core-replyMail-instant = Od razu (jeden e-mail na temat do mojej następnej wizyty)
pref-core-replyMail-daily = Raz dziennie, w jednym podsumowaniu
pref-core-replyMail-off = Nigdy
pref-core-mentionMail = E-mail, gdy ktoś o mnie wspomni (@nazwa)
account-password = Zmiana hasła
account-password-current = Obecne hasło
account-password-new = Nowe hasło
account-password-change = Zmień hasło
account-password-saved = Hasło zmienione. Inne urządzenia zostały wylogowane.
account-error-signature = Podpis jest za długi (najwyżej { $max } znaków).
account-error-current = To nie jest Twoje obecne hasło.

## Search
search-title = Szukaj
search-keywords = Szukane słowa
search-hint = Wystarczy początek słowa, polskie znaki nie mają znaczenia.
search-author = Autor
search-forum = W forum
search-all-forums = Wszystkie fora
search-submit = Szukaj
search-found = { $count ->
    [0] Nic nie znaleziono.
    [one] Znaleziono jeden post.
    [few] Znaleziono { $count } posty.
    [many] Znaleziono { $count } postów.
   *[other] Znaleziono { $count } posta.
}
search-found-more = Znaleziono ponad { $count } postów: to { $count } najnowszych. Dodaj słowa albo wybierz forum, żeby zawęzić wyniki.
search-error-terms = Wpisz słowo z co najmniej dwóch liter albo autora.
search-error-author = Nie ma użytkownika o takiej nazwie.
search-error-throttled = Za dużo wyszukiwań. Spróbuj za { $seconds } s.
search-shortcuts = Skróty wyszukiwania
search-newposts = Nowe posty od ostatniej wizyty
search-egosearch = Twoje posty
search-unanswered = Tematy bez odpowiedzi
search-by-words = Szukaj słów lub autora
search-new-since = Liczone od: { $date }.
search-options = Opcje
search-terms = Słowa
search-terms-all = Wszystkie słowa
search-terms-any = Dowolne słowo
search-time = Napisane
search-time-0 = Kiedykolwiek
search-time-1 = W ostatnim dniu
search-time-7 = W ostatnich 7 dniach
search-time-14 = W ostatnich 2 tygodniach
search-time-30 = W ostatnim miesiącu
search-time-90 = W ostatnich 3 miesiącach
search-time-180 = W ostatnich 6 miesiącach
search-time-364 = W ostatnim roku
search-show = Pokaż wyniki jako
search-show-posts = Posty
search-show-topics = Tematy
search-sort = Sortuj według
search-sort-0 = Czas
search-sort-1 = Temat posta
search-sort-2 = Tytuł tematu
search-sort-3 = Autor
search-sort-4 = Forum
search-order = Kolejność
search-order-desc = Malejąco
search-order-asc = Rosnąco
search-found-topics = { $count ->
    [0] Nic nie znaleziono.
    [one] Znaleziono jeden temat.
    [few] Znaleziono { $count } tematy.
    [many] Znaleziono { $count } tematów.
   *[other] Znaleziono { $count } tematu.
}
search-more-topics = Pasuje ponad { $count } postów: to tematy { $count } najnowszych z nich.
search-found-more-topics = Ponad { $count } tematów: to { $count } najnowszych.
search-error-expired = Te wyniki wyszukiwania wygasły. Wyszukaj ponownie poniżej.
members-title = Użytkownicy
members-name = Nazwa użytkownika
members-top = Najaktywniejsi
members-all = Wszyscy użytkownicy
members-top-caption = { $count ->
    [one] Użytkownik z największą liczbą postów
    [few] { $count } użytkowników z największą liczbą postów
    [many] { $count } użytkowników z największą liczbą postów
   *[other] { $count } użytkownika z największą liczbą postów
}
posting-error-new-member-links = Nowi użytkownicy nie mogą jeszcze wstawiać linków. Napisz najpierw kilka postów.
pm-error-new-member = Nowi użytkownicy nie mogą jeszcze wysyłać prywatnych wiadomości. Napisz najpierw kilka postów.
register-invite-only = Rejestracja jest teraz możliwa tylko z zaproszeniem. Poproś administratora o link z zaproszeniem.
register-captcha-checking = Sprawdzamy, że jesteś człowiekiem (sekunda lub dwie)…
register-error-captcha-missing = Formularz był niekompletny. Spróbuj ponownie.
register-error-captcha-invalid = Formularz był niekompletny. Spróbuj ponownie.
register-error-captcha-expired = Formularz był otwarty za długo. Wyślij go jeszcze raz.
register-error-captcha-too-fast = To było bardzo szybkie. Odczekaj kilka sekund i wyślij jeszcze raz.
register-error-captcha-reused = Ten formularz był już wysłany. Wyślij go jeszcze raz.

## Admin panel
admin-title = Panel administracyjny
admin-nav = Sekcje panelu
admin-link = Administracja
admin-overview = Przegląd
admin-settings = Ustawienia forum
admin-forums = Fora
admin-groups = Grupy
admin-ranks = Rangi
admin-fields = Pola profilu
admin-permissions = Uprawnienia
admin-users = Użytkownicy
admin-access = Bany i zaproszenia
admin-packages = Rozszerzenia
admin-audit = Dziennik zdarzeń
admin-stat-users = Użytkownicy
admin-stat-forums = Fora
admin-stat-topics = Tematy
admin-stat-posts = Posty
admin-stat-bans = Aktywne bany
admin-stat-packages = Włączone pakiety
admin-stat-version = Wersja
admin-mail-log = poczta trafia do logu
admin-mail-log-warning = E-maile nie są wysyłane: ustaw POSTMODEM_MAIL_URL na adres smtp://, żeby użytkownicy dostawali e-maile z potwierdzeniem i resetem hasła.
admin-recent = Ostatnie zmiany
admin-saved = { $count ->
    [0] Nic się nie zmieniło.
   *[other] Zapisano.
}
admin-invalid-value = Ta wartość jest niedozwolona.
admin-settings-board = Forum
admin-settings-avatars = Awatary
setting-core-avatars-upload = Użytkownicy mogą wysyłać awatary
setting-core-avatars-remote = Użytkownicy mogą podać awatar z linku (forum trzyma kopię)
setting-core-avatars-gallery = Użytkownicy mogą wybrać awatar z galerii
setting-core-avatars-maxBytes = Największy plik awatara, w bajtach (większe są odrzucane)
setting-core-avatars-maxWidth = Największa szerokość awatara, w pikselach
setting-core-avatars-maxHeight = Największa wysokość awatara, w pikselach
admin-settings-signatures = Sygnatury
setting-core-signatures-allow = Użytkownicy mogą mieć sygnaturę (wyłączenie ukrywa wszystkie, nie usuwa ich)
setting-core-signatures-maxLength = Najdłuższa sygnatura, w znakach (nie więcej niż najdłuższy post)
admin-avatars = Galeria awatarów
admin-avatars-intro = Użytkownicy wybierają je na stronie konta, według kategorii. Obrazki podlegają limitom awatarów forum.
admin-avatars-none = Galeria jest pusta.
admin-avatars-add = Dodaj obrazek
admin-avatars-category = Kategoria
admin-avatars-category-hint = Litery, cyfry, spacje, myślniki i podkreślenia. Nowa nazwa tworzy nową kategorię.
admin-avatars-image = Obrazek
admin-avatars-delete = Usuń { $name }
admin-avatars-in-use = { $count ->
    [one] używany przez { $count } użytkownika
   *[other] używany przez { $count } użytkowników
}
admin-avatars-error-category = Podaj nazwę kategorii, najwyżej 40 liter, cyfr, spacji, myślników lub podkreśleń.
admin-avatars-error-missing = Tego obrazka nie ma już w galerii.
admin-settings-registration = Rejestracja
admin-settings-posting = Pisanie i limity
setting-core-board-name = Nazwa forum
setting-core-board-description = Opis
setting-core-board-defaultLocale = Domyślny język
setting-core-urls-style = Styl linków (classic zachowuje linki phpBB2)
setting-core-registration-open = Rejestracja jest otwarta
setting-core-registration-inviteOnly = Tylko z linkiem z zaproszeniem
setting-core-registration-verifyEmail = Nowi użytkownicy potwierdzają adres e-mail
setting-core-registration-rules = Regulamin (pokazywany przy rejestracji)
setting-core-registration-rulesVersion = Wersja regulaminu (zwiększ przy zmianie)
setting-core-registration-minimumAge = Minimalny wiek, potwierdzany przy rejestracji
setting-core-registration-minimumAge-option = { $age ->
    [0] Wyłączony
   *[other] { $age } lat
}
setting-core-registration-minimumAge-help = Nowi użytkownicy zaznaczają „Mam co najmniej N lat”; nikt nie pyta o datę urodzenia. Późniejsze podniesienie wieku nie blokuje dotychczasowych użytkowników ani nie pyta ich ponownie.
setting-core-registration-disallowedUsernames = Zakazane nazwy użytkowników, po jednej w wierszu (* jako wieloznacznik)
setting-core-posting-floodSeconds = Sekundy między dwoma postami jednej osoby
setting-core-posting-perHour = Posty na osobę na godzinę (0: bez limitu)
setting-core-posting-maxLength = Najdłuższy post, w znakach
setting-core-polls-maxOptions = Najwięcej odpowiedzi w ankiecie
setting-core-newMembers-posts = Posty, po których można wstawiać linki i wysyłać wiadomości
setting-core-pm-inboxLimit = Pojemność skrzynki odbiorczej
setting-core-search-perMinute = Wyszukiwania na IP na minutę (0: bez limitu)
setting-core-memberlist-guests = Goście widzą listę użytkowników
setting-core-notify-digestHour = Godzina wysyłki dziennych podsumowań (0–23, w strefie czasowej użytkownika)
setting-core-email-members = Użytkownicy mogą pisać do siebie e-maile przez forum (do tych, którzy na to pozwalają)
setting-core-board-timeZone = Strefa czasowa (dla gości i użytkowników, którzy zostawili ustawienie forum)
setting-core-board-dateFormat = Format daty (dla gości i użytkowników, którzy zostawili ustawienie forum)
admin-kind = Rodzaj
admin-kind-forum = Forum
admin-kind-category = Kategoria
admin-kind-link = Link
admin-title-field = Tytuł
admin-description = Opis
admin-parent = Wewnątrz
admin-top-level = (najwyższy poziom)
admin-position = Pozycja (niższe wyżej)
admin-locked = Zamknięte (bez nowych postów)
admin-delete-empty = Usuń (tylko puste)
admin-forums-create = Nowe forum lub kategoria
admin-link-url = Adres linku
admin-create = Utwórz
admin-forums-error-invalid = Sprawdź formularz: potrzebny jest tytuł.
admin-forums-error-url = Link potrzebuje pełnego adresu (https://…).
admin-forums-error-parent = To nie może niczego zawierać.
admin-forums-error-move = Nie można przenieść do wnętrza samego siebie.
admin-forums-error-not-empty = Usunąć można tylko puste forum: najpierw przenieś tematy i podfora.
admin-name = Nazwa
admin-group-kind-open = otwarta
admin-group-kind-closed = zamknięta
admin-group-kind-hidden = ukryta
admin-group-kind-system = systemowa
admin-group-moderator = moderator grupy
admin-pending = oczekuje
admin-remove = Usuń
admin-remove-member = Usuń { $name } z { $group }
admin-no-members = Brak członków.
admin-add-member = Dodaj członka (nazwa użytkownika)
admin-add = Dodaj
admin-groups-create = Nowa grupa
admin-groups-error-invalid = Sprawdź formularz: potrzebna jest nazwa.
admin-groups-error-exists = Grupa o tej nazwie już istnieje.
admin-groups-error-user = Nie ma użytkownika o takiej nazwie.
rank-label = Ranga
rank-default-owner = Właściciel
rank-default-admin = Admin
rank-default-mod = Mod
rank-default-vip = VIP
rank-default-user = Użytkownik
admin-ranks-intro = Użytkownik ma rangę za liczbę postów, której minimum osiągnął, chyba że nadasz mu rangę specjalną.
admin-ranks-none = Nie ma jeszcze żadnych rang.
admin-rank-title = Nazwa
admin-rank-translated-hint = Ranga domyślna: każdy widzi jej nazwę i obrazek w swoim języku. Zmień nazwę, aby wszyscy widzieli tę samą.
admin-rank-kind = Rodzaj
admin-rank-kind-posts = Za liczbę postów
admin-rank-kind-special = Specjalna: nadawana wybranym użytkownikom
admin-rank-min-posts = Minimalna liczba postów
admin-rank-min-posts-hint = Tylko dla rang za liczbę postów.
admin-rank-image = Obrazek
admin-rank-image-hint = PNG, GIF, JPEG lub WebP, najwyżej 256 KB. Zostaw puste, aby zachować obecny.
admin-rank-remove-image = Usuń obrazek
admin-rank-image-of = Obrazek rangi { $rank }
admin-rank-from-posts = { $count ->
    [one] od { $count } postu
   *[other] od { $count } postów
}
admin-rank-special-members = { $count ->
    [one] specjalna, { $count } użytkownik
    [few] specjalna, { $count } użytkowników
   *[other] specjalna, { $count } użytkowników
}
admin-rank-delete = Usuń
admin-rank-edit = Edytuj
admin-rank-delete-named = Usuń rangę { $rank }
admin-rank-create = Nowa ranga
admin-rank-assign = Nadaj użytkownikowi rangę specjalną
admin-rank-assign-user = Użytkownik (nazwa)
admin-rank-assign-rank = Ranga
admin-rank-assign-none = Bez rangi specjalnej (według liczby postów)
admin-rank-assign-submit = Nadaj rangę
admin-rank-assigned = { $name } ma teraz rangę { $rank }.
admin-rank-unassigned = { $name } ma teraz rangę według liczby postów.
admin-rank-error-title = Podaj nazwę, najwyżej 50 znaków.
admin-rank-error-minPosts = Podaj minimalną liczbę postów (0 lub więcej).
admin-rank-error-image-empty = Plik obrazka jest pusty.
admin-rank-error-image-large = Obrazek jest większy niż 256 KB.
admin-rank-error-image-type = Obrazek musi być plikiem PNG, GIF, JPEG lub WebP.
admin-rank-error-missing = Ta ranga już nie istnieje.
admin-rank-error-user = Nie ma użytkownika o tej nazwie.
admin-rank-error-rank = Wybierz rangę specjalną.
admin-simulator = Sprawdź uprawnienie
admin-sim-who = Kto (nazwa użytkownika albo guest)
admin-sim-hint = Pokazuje, czy może, i które nadania o tym zdecydowały.
admin-sim-capability = Czy może…
admin-sim-where = Gdzie
admin-board-wide = Całe forum
admin-sim-check = Sprawdź
admin-sim-allowed = Dozwolone
admin-sim-denied = Niedozwolone
admin-grants = Nadania: kto ma jaką rolę i gdzie
admin-subject = Kto
admin-role = Rola
admin-revoke-grant = Usuń { $role } dla { $subject }
admin-grant-add = Nadaj rolę
admin-subject-group = grupa
admin-subject-user = użytkownik
admin-permissions-error-invalid = Sprawdź formularz.
admin-permissions-error-user = Nie ma użytkownika o takiej nazwie.
admin-permissions-error-last-admin = To ostatni administrator całego forum: najpierw nadaj tę rolę komuś innemu.
admin-users-find = Znajdź użytkownika (dokładna nazwa lub e-mail)
admin-user-done = Gotowe: { $name }.
admin-users-error-user = Nie ma takiego użytkownika albo to niemożliwe dla tego konta.
admin-users-error-self = Nie możesz zbanować samego siebie.
admin-status-active = aktywny
admin-status-pending = czeka na potwierdzenie e-maila
admin-status-banned = zbanowany (import)
admin-status-deleted = usunięty
admin-status-inactive = wyłączony przez administratora
admin-user-edit = Edytuj
admin-user-edit-title = Edycja użytkownika: { $name }
admin-user-back = Wróć do listy użytkowników
admin-user-account = Nazwa i adres e-mail
admin-user-username = Nazwa użytkownika
admin-user-username-hint = Obowiązują te same zasady co przy rejestracji. Dawna nazwa zostaje w dzienniku zdarzeń.
admin-user-email = Adres e-mail
admin-user-email-hint = Zmienia się od razu, bez e-maila z potwierdzeniem, którego wymaga zmiana dokonana przez samego użytkownika.
admin-user-error-gone = Tego konta nie można już edytować.
admin-user-status = Konto
admin-user-status-now = Stan: { $status }.
admin-user-deactivate = Wyłącz konto
admin-user-deactivate-hint = Użytkownik zostaje wylogowany wszędzie i nie może się zalogować, zresetować hasła ani potwierdzić adresu e-mail, dopóki administrator nie włączy konta z powrotem.
admin-user-reactivate = Włącz konto z powrotem
admin-user-status-self = Nie możesz wyłączyć własnego konta.
admin-user-error-status = Stan konta zmienił się w międzyczasie. Sprawdź go i spróbuj ponownie.
admin-user-rank = Ranga
admin-user-rank-submit = Zapisz rangę
admin-user-error-rank = Wybierz rangę specjalną albo żadną.
admin-user-delete = Usuń to konto
admin-user-delete-keeps-posts = Profil użytkownika, adres e-mail, hasło, prywatne wiadomości i ustawienia zostaną wymazane. Posty zostaną, podpisane „Usunięty użytkownik”, zgodnie z ustawieniami forum. Tego nie da się cofnąć.
admin-user-delete-removes-posts = Profil użytkownika, adres e-mail, hasło, prywatne wiadomości, ustawienia i posty zostaną wymazane, zgodnie z ustawieniami forum. Tego nie da się cofnąć.
admin-user-delete-confirm = Tak, usuń na zawsze konto użytkownika { $name }
admin-user-delete-submit = Usuń konto
admin-user-error-confirm = Zaznacz pole, aby potwierdzić.
admin-user-delete-self = Aby usunąć własne konto, użyj strony Twoje konto.
admin-user-deleted = Konto użytkownika { $name } zostało usunięte.
admin-banned = zbanowany
admin-no-email = brak adresu e-mail
admin-unban = Zdejmij bana
admin-ban = Zbanuj
admin-ban-days = Na dni (0: na zawsze)
admin-activate = Aktywuj
admin-force-reset = Wymuś zmianę hasła
admin-bans = Bany
admin-until = do { $date }
admin-remove-ban = Usuń bana z { $value }
admin-no-bans = Brak banów.
admin-ban-add = Zbanuj adres IP lub e-mail
admin-ban-pattern = Adres lub wzorzec
admin-ban-pattern-hint = * oznacza cokolwiek: 192.168.*, *@spam.example
admin-access-error-pattern = To nie jest poprawny wzorzec IP ani e-mail.
admin-invites = Zaproszenia
admin-invite-created = Link z zaproszeniem (widoczny tylko teraz, skopiuj go):
admin-invite-uses = { $count ->
    [one] zostało jedno użycie
    [few] zostały { $count } użycia
    [many] zostało { $count } użyć
   *[other] zostało { $count } użycia
}
admin-expired = wygasło
admin-revoke-invite = Usuń zaproszenie { $id }
admin-no-invites = Brak zaproszeń.
admin-invite-create = Nowy link z zaproszeniem
admin-invite-uses-field = Ile rejestracji
admin-invite-days = Ważne dni
admin-note = Notatka (dla Ciebie)
admin-packages-profile = Profil: { $profile }.
admin-packages-follows = Dopóki tu czegoś nie zmienisz, włączone pakiety wynikają z profilu.
admin-packages-enabled = Włączone pakiety
admin-packages-privacy-unavailable = Obsługa danych osobowych nie uruchomiła się. Eksport danych i usuwanie kont są zablokowane do czasu naprawy pakietu.
admin-actor = Kto
admin-action = Co
admin-target = Czego dotyczy
admin-system = system

## Privacy and your data
deleted-user = Usunięty użytkownik
account-deleted-notice = Twoje konto zostało usunięte. Dziękujemy, że tu byłeś.
account-data = Twoje dane
account-data-intro = Pobierz wszystko, co to forum przechowuje o Tobie: profil, posty i prywatne wiadomości.
account-export = Pobierz moje dane (JSON)
account-delete = Usuń moje konto
account-delete-keeps-posts = Twój profil, adres e-mail, hasło, prywatne wiadomości i ustawienia zostaną usunięte. Posty zostaną jako „Usunięty użytkownik”, żeby wątki miały sens. Tego nie da się cofnąć.
account-delete-removes-posts = Twój profil, adres e-mail, hasło, prywatne wiadomości, ustawienia i posty zostaną usunięte. Tego nie da się cofnąć.
account-delete-confirm = Tak, usuń moje konto na zawsze
account-delete-confirm-required = Zaznacz pole, żeby potwierdzić.
account-delete-submit = Usuń moje konto
privacy-title = Prywatność
privacy-link = Prywatność
setting-core-board-privacy = Informacja o prywatności (puste: wbudowana)
setting-core-accounts-deletedPosts = Posty usuniętego użytkownika (keep: jako „Usunięty użytkownik”)
privacy-default =
    { $board } działa na Postmodemie. Ta strona mówi, co przechowujemy o Tobie i po co.

    Przy rejestracji: nazwę użytkownika, adres e-mail, skrót hasła (nigdy samo hasło), datę dołączenia, ostatniej wizyty i końca poprzedniej wizyty, wersję zaakceptowanego regulaminu oraz, jeśli forum wymaga minimalnego wieku, jaki wiek potwierdzasz i kiedy (nigdy datę urodzenia). Adres e-mail służy do jego potwierdzenia, resetu hasła i wybranych przez Ciebie powiadomień; inni użytkownicy go nie widzą.

    To, co piszesz: posty, prywatne wiadomości i pola profilu. Posty są publiczne w forach, w których piszesz; prywatne wiadomości widzisz tylko Ty i druga osoba.

    Ciasteczka: jedno ciasteczko sesji po zalogowaniu i dwa na język i motyw, jeśli je wybierzesz. Bez śledzenia, bez reklam, bez skryptów zewnętrznych.

    Sesje zapamiętują rodzaj przeglądarki, żebyś widział, gdzie jesteś zalogowany. Moderatorzy mogą prowadzić zapis działań moderacyjnych z powodami.

    Gdy jesteś zalogowany, forum pamięta ostatnią otwartą przez Ciebie stronę i czas jej otwarcia. Każdy, także niezalogowani goście, widzi na stronie głównej forum i na stronie „Kto jest na forum”, że tu jesteś, pod swoją nazwą, kiedy ostatnio coś robiłeś i jakiego rodzaju stronę oglądasz, na przykład wyszukiwarkę. Które to forum lub który temat, widzą tylko osoby, które mogą je czytać. Możesz to ukryć w ustawieniach konta: liczymy Cię wtedy tylko jako ukrytą osobę, ale administratorzy nadal to widzą, a Twój profil nadal pokazuje ostatnią wizytę. Ostatnio otwartą stronę forum zapomina wkrótce po Twoim wyjściu. Niezalogowanych gości tylko liczymy: forum przechowuje skrót ich adresu sieciowego, z którego bez tajnego klucza forum nie da się odtworzyć adresu, i usuwa go w ciągu godziny.

    Administratorzy mogą wysłać e-mail do wszystkich użytkowników albo do grupy. W każdej takiej wiadomości jest link do rezygnacji, a w ustawieniach konta możesz je wyłączyć. Forum przechowuje Twój wybór, a to, że wiadomość jest w drodze do Ciebie, tylko do jej doręczenia albo rezygnacji z prób, nigdy listę odbiorców.

    W ustawieniach konta możesz pobrać wszystkie swoje dane i usunąć konto. Usunięcie kasuje profil, adres e-mail, hasło, prywatne wiadomości i ustawienia; posty zostają jako „Usunięty użytkownik”, chyba że to forum je usuwa.
register-privacy = Co przechowujemy o Tobie i po co:

password-error-package-min-length = Hasło jest krótsze niż wymagane minimum na forum.
password-error-letters-and-numbers = Użyj co najmniej jednej litery i jednej cyfry.
password-error-policy-unavailable = Forum nie mogło sprawdzić nowego hasła. Spróbuj ponownie później.
account-email-title = Zmiana adresu e-mail
account-email-help = Obecny adres pozostanie aktywny do czasu potwierdzenia nowego.
account-email-new = Nowy adres e-mail
account-email-send = Wyślij link potwierdzający
account-email-sent = Wysłaliśmy link potwierdzający na nowy adres.
account-email-confirm = Potwierdź zmianę adresu e-mail
account-email-confirm-text = Zmienić adres e-mail konta na { $email }?
account-email-changed = Twój adres e-mail został zmieniony.
email-error-throttled = Zbyt wiele prób. Spróbuj ponownie później.
mail-change-email-subject = Potwierdź zmianę adresu e-mail na forum { $board }
mail-change-email-body =
    Witaj, { $name },

    Otwórz ten link i zaloguj się, aby potwierdzić nowy adres e-mail:

    { $link }

    Jeśli nie proszono o tę zmianę, zignoruj tę wiadomość.

admin-trash-destination = Forum docelowe kosza
admin-trash-disabled = Bez kosza
admin-forums-error-trash-destination = Wybierz inne forum jako kosz.
admin-trash-view = Tematy w koszu
admin-trash-restored = Temat został przywrócony.
admin-trash-restore-error = Nie udało się przywrócić tematu.
admin-trash-empty = W koszu tego forum nie ma tematów.
admin-trash-restore-to = Przywróć „{ $title }” do
admin-trash-pick-forum = Wybierz forum
admin-trash-restore = Przywróć temat

# Forum pruning (#145)
admin-prune = Czyszczenie
admin-prune-help = Usuwa tematy, w których od podanej liczby dni nikt nie odpisał. Przyklejone, ogłoszenia i tematy z ankietą zostają. Podfora mają własne ustawienia. Temat znika tak samo, jak po usunięciu przez moderatora: nikt go nie widzi, ale zostaje w bazie danych.
admin-prune-auto = Automatyczne czyszczenie
admin-prune-enabled = Czyść to forum automatycznie
admin-prune-days = Dni bez odpowiedzi
admin-prune-every = Sprawdzaj co (dni)
admin-prune-next = Następne czyszczenie: { $date }
admin-prune-off = Automatyczne czyszczenie jest wyłączone.
admin-prune-badge = { $count ->
    [one] czyszczone po { $count } dniu
   *[other] czyszczone po { $count } dniach
}
admin-prune-now = Wyczyść teraz
admin-prune-preview = Pokaż, co zniknie
admin-prune-list = { $count ->
    [one] Bez odpowiedzi od { $count } dnia
   *[other] Bez odpowiedzi od { $count } dni
}
admin-prune-found = Do usunięcia: { $topics }, a w nich { $posts }.
admin-prune-none = Nie ma tak starych tematów.
admin-prune-to-deleted = Zostaną usunięte. Na forum nie ma przycisku, który je przywróci.
admin-prune-to-forum = Zostaną ukryte i przeniesione do „{ $forum }”.
admin-prune-confirm = Tak, usuń te tematy
admin-prune-submit = Wyczyść
admin-prune-started = Czyszczenie trwa. Odśwież stronę, żeby zobaczyć, ile tematów zostało.
admin-prune-left = { $count ->
    [one] Został { $count } temat.
    [few] Zostały { $count } tematy.
    [many] Zostało { $count } tematów.
   *[other] Zostało { $count } tematu.
}
admin-prune-hidden = Nie masz dostępu do czytania tego forum, więc tytuły są ukryte.
admin-prune-error-days = Podaj liczbę całkowitą od 1 do 36 500.
admin-prune-error-expired = Ta lista jest nieaktualna. Sprawdź ją ponownie i potwierdź.
admin-prune-error-confirm = Zaznacz pole, żeby potwierdzić.
admin-prune-error-destination = Odkąd widzisz tę listę, zmieniło się miejsce, do którego trafią tematy. Sprawdź je poniżej i potwierdź ponownie.
admin-prune-error-not-found = Tego forum już nie ma.
admin-prune-stopped = Czyszczenie zostaje przerwane: po potwierdzeniu zmieniło się miejsce, do którego trafią tematy. Sprawdź je poniżej i potwierdź ponownie.

ip-logging-title = Historia adresów IP
ip-logging-address = Adres IP
ip-logging-event = Zdarzenie
ip-logging-time = Czas (UTC)
ip-logging-kind-sign-in = Logowanie
ip-logging-kind-post = Post
ip-logging-kind-legacy = Wpis z importu
ip-logging-empty = Brak aktualnych wpisów.
ip-logging-purpose = Po włączeniu rejestrowania adresów IP forum zapisuje adresy użytkowników podczas logowania i publikowania postów na potrzeby moderacji. Zapisane i zaimportowane adresy wygasają po { $days } dniach. Dostęp do nich mają uprawnieni administratorzy.

## Własne pola profilu forum (#150)
profile-field-from = Skąd
profile-field-website = Strona WWW
profile-field-age = { $age ->
    [one] { $age } rok
    [few] { $age } lata
   *[other] { $age } lat
}
field-staff-only = Zmienić to może tylko obsługa forum.
field-date-day = Dzień
field-date-month = Miesiąc
field-date-year = Rok (opcjonalnie)
field-date-show-day = Pokazuj dzień i miesiąc (urodziny)
field-date-show-year = Pokazuj rok (wiek)
field-error-required = Uzupełnij to pole.
field-error-invalid = To nie jest poprawna wartość.
field-error-short = Wpisz co najmniej { $min } znaków.
field-error-long = Wpisz najwyżej { $max } znaków.
field-error-small = Wpisz { $min } lub więcej.
field-error-large = Wpisz { $max } lub mniej.
field-error-date = Wybierz istniejący dzień i miesiąc; rok, jeśli go podasz, ma cztery cyfry.
admin-fields-intro = Każde pole profilu poza nazwą użytkownika. Użytkownicy wypełniają je w profilu; ty decydujesz, kto widzi każde z nich i gdzie się pokazuje.
admin-fields-none = Nie ma pól profilu.
admin-field-title = Nazwa
admin-field-translated-hint = Pole gotowe: czytelnicy widzą jego nazwę we własnym języku. Zmień nazwę, by wszyscy widzieli tę samą.
admin-field-type = Rodzaj
admin-field-type-hint = Rodzaju nie można później zmienić, bo zależą od niego wartości użytkowników.
admin-field-type-text = Tekst
admin-field-type-textarea = Dłuższy tekst
admin-field-type-link = Link
admin-field-type-number = Liczba
admin-field-type-select = Wybór z listy
admin-field-type-date = Data
admin-field-help = Podpowiedź pod polem
admin-field-options = Możliwości wyboru
admin-field-options-hint = Dla wyboru z listy: każda w osobnym wierszu.
admin-field-min = Minimum
admin-field-max = Maksimum
admin-field-limits-hint = Dla tekstu długość, dla liczby wartość. Puste: bez limitu.
admin-field-visibility = Kto je widzi (poza użytkownikiem i administratorami)
admin-field-visibility-everyone = Wszyscy, także goście
admin-field-visibility-members = Zalogowani użytkownicy
admin-field-visibility-staff = Moderatorzy i administratorzy
admin-field-visibility-self = Nikt więcej
admin-field-editable = Kto może je zmieniać
admin-field-editable-member = Użytkownik
admin-field-editable-staff = Tylko administratorzy
admin-field-placements = Gdzie się pokazuje
admin-field-placement-profile = W profilu
admin-field-placement-author = Przy autorze postu
admin-field-placement-above = Nad każdym postem
admin-field-placement-below = Pod każdym postem
admin-field-placement-memberlist = Jako kolumna listy użytkowników
admin-field-edit = Edytuj
admin-field-create = Nowe pole profilu
admin-field-move-up = W górę
admin-field-move-down = W dół
admin-field-move-up-named = W górę: { $field }
admin-field-move-down-named = W dół: { $field }
admin-field-delete = Usuń
admin-field-delete-named = Usuń pole { $field }
admin-field-delete-confirm = Usuń też wartości wszystkich użytkowników. Tego nie da się cofnąć.
admin-field-error-title = Nadaj polu nazwę o długości najwyżej 50 znaków.
admin-field-error-help = Podpowiedź ma najwyżej 200 znaków.
admin-field-error-type = Wybierz rodzaj.
admin-field-error-options = Podaj od 1 do 50 możliwości, każdą w osobnym wierszu, najwyżej 100 znaków każda.
admin-field-error-limits = Sprawdź limity: liczby całkowite, minimum nie większe niż maksimum, tekst najwyżej 2000 znaków.
admin-field-error-invalid = Sprawdź formularz.
admin-field-error-missing = To pole już nie istnieje.
admin-field-error-confirm = Zaznacz pole, by potwierdzić.
field-required = (wymagane)
fields-reminder = Forum prosi każdego użytkownika o: { $fields }.
fields-reminder-link = Uzupełnij profil
admin-field-required = Wymagane
admin-field-required-hint = Pytamy o nie przy rejestracji, a użytkowników, którzy go nie uzupełnili, na każdej stronie, dopóki tego nie zrobią. Tylko dla pól, które zmienia użytkownik.
admin-field-required-short = wymagane
admin-field-error-required = Pole wymagane musi być takie, które użytkownik zmienia sam.

## Extensions (#186)
admin-extension-kind = Rodzaj
admin-extension-source = Źródło
admin-extension-status = Stan
admin-extension-kind-package = Pakiet
admin-extension-kind-theme = Motyw
admin-extension-built-in = Wbudowane
admin-extension-on = Włączone
admin-extension-off = Wyłączone
admin-extension-enable = Włącz
admin-extension-disable = Wyłącz
admin-extension-switch-error = Nie udało się zmienić stanu rozszerzenia.
admin-extension-files-changed = Nie włączono rozszerzenia: jego pliki różnią się od tych, które pokazywała strona. Sprawdź listę poniżej i włącz je ponownie.
admin-extension-disk = Wolumin danych
admin-extension-invalid = Nie można włączyć: { $reason }
admin-extension-problem = Nie da się go użyć: { $reason }
admin-extension-problem-reserved = inne rozszerzenie ma już identyfikator { $detail }
admin-extension-problem-duplicate = istnieje zarówno katalog, jak i plik .pmext o tym identyfikatorze
admin-extension-problem-unreadable = brakuje pliku, jest za duży lub nie da się go odczytać ({ $detail })
admin-extension-problem-malformed = { $detail } nie jest poprawnym plikiem JSON
admin-extension-problem-manifest = manifest jest nieprawidłowy ({ $detail })
admin-extension-problem-kind = rozszerzeń tego rodzaju nie można jeszcze wczytywać z dysku ({ $detail })
admin-extension-problem-engine = wymaga API rozszerzeń w wersji { $detail }
admin-extension-problem-tokens = tokeny motywu są nieprawidłowe ({ $detail })
admin-extension-problem-contrast = kolory mają za mały kontrast ({ $detail })
admin-extension-problem-css = CSS używa czegoś, czego motywy nie mogą używać ({ $detail })
admin-extension-missing = Włączone, ale na tym serwerze brakuje jego plików
admin-extension-changed = Włączone dla innych plików niż te na tym serwerze
admin-extension-unusable = Włączone, ale nie da się go użyć
admin-extension-enable-changed = Włącz te pliki
theme-unavailable = Niedostępny (używany jest Classic)

## FAQ i przewodnik po BBCode (#148, ADR 0029)
nav-faq = FAQ
faq-title = Często zadawane pytania
faq-intro = Jak działa forum. O formatowaniu postów mówi
faq-questions = Pytania
faq-back-to-top = Na górę
faq-empty = Nie ma tu jeszcze pytań.
faq-edit-link = Edytuj FAQ
faq-account-question = Czy potrzebuję konta?
faq-account-answer = Goście mogą czytać działy, które forum im udostępnia. Aby pisać, odpowiadać, wysyłać prywatne wiadomości lub obserwować tematy, zarejestruj się: forum poprosi o nazwę użytkownika, adres e-mail i hasło oraz o akceptację regulaminu. Niektóre fora proszą o kilka dodatkowych pól profilu albo o potwierdzenie adresu e-mail przed pierwszym logowaniem.
faq-password-question = Nie mogę się zalogować. Co teraz?
faq-password-answer = Hasła rozróżniają wielkość liter, więc sprawdź, czy Caps Lock jest wyłączony. Jeśli nie pamiętasz hasła, wybierz [i]Nie pamiętasz hasła?[/i] na stronie logowania, a forum wyśle Ci e-mailem link do ustawienia nowego. Jeśli forum prosiło o potwierdzenie adresu e-mail, najpierw otwórz link z tamtej wiadomości. Jeśli Twoje konto zostało dezaktywowane, napisz do administratorów forum.
faq-profile-question = Jak zmienić profil, awatar lub podpis?
faq-profile-answer = Otwórz stronę swojego konta: link z Twoją nazwą u góry każdej strony. Zmienisz tam profil, awatar, podpis widoczny pod Twoimi postami, adres e-mail i hasło.
faq-time-question = Godziny na forum się nie zgadzają.
faq-time-answer = Godziny są pokazywane w Twojej strefie czasowej. Ustawisz ją, razem z językiem i formatem daty, w sekcji [i]Czas i język[/i] na stronie konta. Goście widzą strefę czasową forum.
faq-formatting-question = Jak formatować posty?
faq-formatting-answer = Posty używają BBCode: znaczników w nawiasach kwadratowych wokół tekstu, do pogrubienia, cytatów, linków, list i nie tylko. Przewodnik po BBCode pokazuje każdy znacznik z przykładem. Emotikony, takie jak :-), zamieniają się w obrazki. [i]Podgląd[/i] pokazuje post tak, jak będzie wyglądał, zanim go wyślesz.
faq-editing-question = Czy mogę edytować lub usuwać swoje posty?
faq-editing-answer = Użyj [i]Edytuj[/i] przy swoim poście. Edytowany post jest tak oznaczony, a jego wcześniejsze wersje zostają w historii posta. To, czy możesz sam usunąć post, zależy od uprawnień na forum; moderatorzy nadal widzą usunięte posty.
faq-notifications-question = Jak dowiedzieć się o odpowiedziach?
faq-notifications-answer = Użyj [i]Obserwuj temat[/i] w temacie. W sekcji [i]Powiadomienia[/i] na stronie konta wybierz, czy odpowiedzi mają przychodzić e-mailem od razu, raz dziennie w jednym zestawieniu, czy wcale. E-mail przyjdzie też, gdy ktoś wspomni o Tobie, pisząc @ i Twoją nazwę, chyba że to tam wyłączysz. Tematy z postami, których nie czytałeś, są oznaczone jako nowe.
faq-messages-question = Jak działają prywatne wiadomości?
faq-messages-answer = [i]Wiadomości[/i] u góry strony to Twoja skrzynka, z liczbą nieprzeczytanych wiadomości obok. Napiszesz do kogoś z jego profilu albo ze swojej skrzynki. Forum ustala, ile wiadomości mieści skrzynka.
faq-ranks-question = Co to za tytuł pod moją nazwą?
faq-ranks-answer = To Twoja ranga. Większość rang zależy od liczby napisanych postów; administratorzy mogą też nadać komuś rangę specjalną.
faq-privacy-question = Co forum o mnie przechowuje?
faq-privacy-answer = Strona [i]Prywatność[/i], do której link jest na dole każdej strony, mówi, co forum przechowuje i po co. W sekcji [i]Twoje dane[/i] na stronie konta możesz pobrać wszystko, co forum o Tobie wie, albo usunąć konto.

bbcode-guide-title = Przewodnik po BBCode
bbcode-guide-intro = Wszystkie znaczniki, których możesz używać w postach, prywatnych wiadomościach i podpisach, i jak wyglądają. Znaczniki w nawiasach kwadratowych otaczają tekst.
bbcode-guide-you-type = Piszesz
bbcode-guide-you-get = Wychodzi
bbcode-guide-sample = Przykładowy tekst
bbcode-guide-generic = Znacznik { $tag }.
bbcode-guide-mentions = Wzmianki
bbcode-guide-mentions-text = Napisz w poście @nazwa, żeby wspomnieć o użytkowniku, albo @"dwa słowa", jeśli nazwa ma spację. Nazwa prowadzi do profilu. Po wysłaniu posta ta osoba dostanie e-mail, jeśli może czytać temat i chce takie wiadomości. Nazwy w cytatach i w ukrytym tekście go nie wysyłają.
bbcode-guide-b = Pogrubienie.
bbcode-guide-b-sample = pogrubiony tekst
bbcode-guide-i = Kursywa.
bbcode-guide-i-sample = tekst kursywą
bbcode-guide-u = Podkreślenie.
bbcode-guide-u-sample = podkreślony tekst
bbcode-guide-color = Kolor tekstu: nazwa koloru albo kod #rrggbb. Motyw dobiera odcień, który pozostaje czytelny.
bbcode-guide-color-sample = ciemnoczerwony tekst
bbcode-guide-size = Rozmiar tekstu, od małego (do 7) do bardzo dużego (od 20).
bbcode-guide-size-sample = większy tekst
bbcode-guide-url = Link. Samo [url]https://…[/url] pokazuje adres.
bbcode-guide-url-sample = strona phpBB
bbcode-guide-email = Adres e-mail, który można kliknąć.
bbcode-guide-img = Obrazek spod adresu w sieci.
bbcode-guide-code = Kod albo inny tekst, w którym odstępy i znaki muszą zostać tak, jak je wpisano. BBCode w środku nie działa.
bbcode-guide-code-sample = if (posty > 100) ranga = "Weteran";
bbcode-guide-quote = Cytat, z nazwą autora albo bez niej: [quote]…[/quote].
bbcode-guide-quote-sample = Przyniosę ciasto.
bbcode-guide-list = Lista. Każdy punkt zaczyna się od [*]; [list=1] numeruje punkty, [list=a] oznacza je literami.
bbcode-guide-list-sample = Amiga 500; Commodore 64; ZX Spectrum
bbcode-guide-center = Wyśrodkowany tekst.
bbcode-guide-center-sample = wyśrodkowany tekst
bbcode-guide-fade = Tekst, który pojawia się i znika. Nieruchomy dla czytelników, którzy wolą mniej ruchu.
bbcode-guide-fade-sample = migający tekst
bbcode-guide-glow = Świecący tekst.
bbcode-guide-glow-sample = świecący tekst
bbcode-guide-shadow = Tekst z cieniem.
bbcode-guide-shadow-sample = tekst z cieniem
bbcode-guide-scroll = Tekst przesuwający się jak na pasku. Nieruchomy dla czytelników, którzy wolą mniej ruchu.
bbcode-guide-scroll-sample = przesuwający się tekst
bbcode-guide-hide = Treść widoczna tylko dla tych, którzy odpowiedzieli w temacie. Gdzie indziej, tak jak tutaj, pozostaje ukryta.
bbcode-guide-hide-sample = rozwiązanie zagadki
bbcode-guide-you = Nazwa osoby, która właśnie czyta.
bbcode-guide-you-sample = Cześć,
posting-bbcode-guide = Przewodnik po BBCode (otwiera się w nowej karcie)

admin-faq = FAQ
admin-faq-intro = Pytania i odpowiedzi ze strony FAQ forum. Wbudowane wyświetlają się w języku czytelnika, dopóki ich nie zmienisz.
admin-faq-view = Zobacz FAQ
admin-faq-question = Pytanie
admin-faq-answer = Odpowiedź
admin-faq-answer-hint = BBCode działa tu tak jak w postach.
admin-faq-built-in = wbudowane
admin-faq-translated-hint = Każdy czytelnik widzi to we własnym języku. Gdy to zmienisz, wszyscy zobaczą Twój tekst.
admin-faq-edit = Edytuj
admin-faq-move-up = W górę
admin-faq-move-down = W dół
admin-faq-move-up-named = W górę: { $question }
admin-faq-move-down-named = W dół: { $question }
admin-faq-delete = Usuń
admin-faq-delete-named = Usuń: { $question }
admin-faq-create = Dodaj pytanie
admin-faq-restore = Przywróć wbudowane FAQ
admin-faq-restore-hint = Zastępuje wszystkie pytania, także te napisane przez Ciebie, wbudowaną listą w języku każdego czytelnika.
admin-faq-restore-confirm = Tak, zastąp FAQ wbudowaną listą
admin-faq-restore-submit = Przywróć
admin-faq-error-question = Napisz pytanie, do 200 znaków.
admin-faq-error-answer = Napisz odpowiedź, do 10 000 znaków.
admin-faq-error-full = FAQ mieści do 100 pytań. Usuń jedno, aby dodać kolejne.
admin-faq-error-missing = Tego pytania już nie ma. Odśwież stronę.
admin-faq-error-confirm = Zaznacz pole, aby potwierdzić.

# The word censor (#138).
admin-censor = Cenzura słów
admin-censor-intro = Słowa zastępowane wszędzie, gdzie widać teksty użytkowników: w tytułach tematów, postach, ankietach, podpisach, prywatnych wiadomościach i e-mailach. Sam tekst zostaje bez zmian, więc po usunięciu słowa stąd znów będzie widoczne.
admin-censor-word = Słowo
admin-censor-word-hint = Tylko całe słowa, bez względu na wielkość liter. * zastępuje dowolne litery i cyfry: „spam*” obejmuje też „spamer”. Może to być również kilka słów.
admin-censor-replacement = Zamiennik
admin-censor-create = Dodaj słowo
admin-censor-edit = Edytuj
admin-censor-delete = Usuń
admin-censor-delete-named = Usuń: { $word }
admin-censor-empty = Żadne słowo nie jest cenzurowane.
admin-censor-error-word = Wpisz słowo z co najmniej jedną literą lub cyfrą, do 100 znaków.
admin-censor-error-replacement = Wpisz zamiennik, do 100 znaków.
admin-censor-error-duplicate = To słowo jest już na liście.
admin-censor-error-full = Lista mieści do 1000 słów. Usuń jedno, aby dodać kolejne.
admin-censor-error-missing = Tego słowa nie ma już na liście. Odśwież stronę.

## Skocz do działu (#147)
jumpbox-label = Skocz do
jumpbox-go = Idź

## Package settings (#126)
admin-package-settings = Ustawienia: { $name }
admin-package-settings-back = Wróć do rozszerzeń
admin-package-settings-kept = Włącz, żeby zmienić ustawienia; gdy jest wyłączone, pozostają zapisane.
admin-invalid-number = Wpisz liczbę od { $min } do { $max }.
setting-unread-days = Przez ile dni post może być nieprzeczytany
setting-unread-days-help = Starsze posty są dla wszystkich przeczytane.
setting-edit-policy-windowMinutes = Przez ile minut można edytować lub usunąć własny post
setting-edit-policy-windowMinutes-help = 0: bez limitu. Moderatorzy mogą to robić zawsze.
setting-edit-policy-protectAdminPosts = Posty administratorów mogą edytować i usuwać tylko administratorzy
setting-revisions-keepDays = Przez ile dni przechowywać wcześniejsze wersje postów
setting-revisions-keepDays-help = 0: na stałe. Przy każdej innej liczbie starsze wersje są usuwane i nie da się ich odzyskać.
setting-revisions-authorsSee = Użytkownicy widzą wcześniejsze wersje własnych postów
setting-revisions-authorsSee-help = Moderatorzy widzą je zawsze.
setting-login-security-auth-maxFailures = Po ilu nieudanych logowaniach następuje przerwa
setting-login-security-auth-maxFailures-help = Liczone osobno dla każdej pary: nazwa i adres IP. 0: ten pakiet nie wymusza przerwy; limity samego forum nadal działają.
setting-login-security-auth-blockMinutes = Długość przerwy w minutach
setting-login-security-auth-blockMinutes-help = 0: ten pakiet nie wymusza przerwy; limity samego forum nadal działają.
setting-login-security-auth-minPasswordLength = Najkrótsze dozwolone hasło, w znakach
setting-login-security-auth-minPasswordLength-help = Dotyczy nowych haseł. Dotychczasowe hasła pozostają ważne.
setting-login-security-auth-requireLettersAndNumbers = Nowe hasło musi zawierać litery i cyfry
setting-login-security-auth-bindSessionIp = Wylogowuj użytkowników po zmianie adresu IP
setting-login-security-auth-bindSessionIp-help = Telefony często zmieniają adres, więc korzystające z nich osoby będą musiały logować się wciąż na nowo.

## Emotikony (#139)
smilies-title = Emotikony
smilies-intro = Wpisz kod w poście, podpisie lub prywatnej wiadomości, a w jego miejscu pojawi się obrazek. Przed kodem i po nim musi być odstęp albo początek lub koniec tekstu.
smilies-more = Więcej emotikon
smilies-image = Obrazek
smilies-codes = Kody
smilies-description = Opis
smilies-none = To forum nie ma emotikon.
smiley-smile = Uśmiech
smiley-wink = Mrugnięcie
smiley-grin = Szeroki uśmiech
smiley-sad = Smutek
smiley-lol = Śmiech
smiley-cool = Fajnie
smiley-razz = Wystawiony język
smiley-surprised = Zaskoczenie
smiley-shock = Szok
smiley-confused = Zmieszanie
smiley-mad = Złość
smiley-oops = Zawstydzenie
smiley-cry = Płacz
smiley-evil = Zły
smiley-twisted = Diabelski uśmiech
smiley-roll = Przewracanie oczami
smiley-neutral = Obojętność
smiley-mrgreen = Pan Zielony
smiley-exclaim = Wykrzyknik
smiley-question = Znak zapytania
smiley-idea = Pomysł
smiley-arrow = Strzałka
admin-smilies = Emotikony
admin-smilies-intro = Kody zamieniane na obrazki w postach, podpisach i prywatnych wiadomościach. Pierwsze 20 obrazków widać przy polu wiadomości, w tej kolejności.
admin-smilies-code = Kod
admin-smilies-code-hint = To, co wpisują użytkownicy, na przykład :piwo:. Kilka kodów może mieć ten sam obrazek.
admin-smilies-description-hint = Co przedstawia obrazek, na przykład „Na zdrowie”. Czytniki ekranu odczytują to zamiast obrazka.
admin-smilies-new-image = Nowy obrazek (puste: zostaje obecny)
admin-smilies-image-hint = PNG, GIF, JPEG lub WebP, do 128 KB i 200 × 200 pikseli.
admin-smilies-place = Miejsce na liście
admin-smilies-edit = Edytuj
admin-smilies-edit-named = Edytuj: { $code }
admin-smilies-move-up-named = W górę: { $code }
admin-smilies-move-down-named = W dół: { $code }
admin-smilies-delete = Usuń
admin-smilies-delete-named = Usuń: { $code }
admin-smilies-create = Dodaj emotikonę
admin-smilies-built-in = Wbudowane emotikony
admin-smilies-built-in-hint = { $count ->
    [one] Dodaje 1 emotikonę dołączoną do Postmodem, której nie ma na liście.
    [few] Dodaje { $count } emotikony dołączone do Postmodem, których nie ma na liście.
   *[other] Dodaje { $count } emotikon dołączonych do Postmodem, których nie ma na liście.
}
admin-smilies-built-in-submit = Dodaj wbudowane emotikony
admin-smilies-import = Importuj paczkę
admin-smilies-import-files = Plik ZIP albo plik .pak i jego obrazki
admin-smilies-import-hint = Paczka emotikon z phpBB2, do 512 KB naraz. Większą importuj w częściach: za każdym razem plik .pak i część obrazków. Obrazki bez pliku .pak dostają kody od swoich nazw, więc piwo.gif to :piwo:.
admin-smilies-import-replace = Zastąp emotikony o tym samym kodzie
admin-smilies-import-submit = Importuj
admin-smilies-imported = Dodane: { $added }. Zastąpione: { $replaced }. Już na liście i zachowane: { $kept }.
admin-smilies-import-without-image = { $count ->
    [one] Brakuje 1 obrazka lub nie można go użyć, więc jego emotikony pominięto: { $names }
   *[other] Brakuje { $count } obrazków lub nie można ich użyć, więc ich emotikony pominięto, między innymi: { $names }
}
admin-smilies-import-unreadable = { $count ->
    [one] Nie udało się odczytać 1 wiersza lub kodu.
   *[other] Nie udało się odczytać { $count } wierszy lub kodów.
}
admin-smilies-export = Eksport
admin-smilies-export-hint = Plik ZIP z plikiem smilies.pak i obrazkami, dla innego forum Postmodem lub phpBB2.
admin-smilies-export-submit = Pobierz smilies.zip
admin-smilies-delete-all = Usuń wszystkie emotikony
admin-smilies-delete-all-hint = W postach znów będzie widać kody jako tekst. Jeśli emotikony mogą się jeszcze przydać, najpierw je wyeksportuj.
admin-smilies-delete-all-confirm = Tak, usuń każdą emotikonę
admin-smilies-error-code = Wpisz kod do 50 znaków, bez „=+:”.
admin-smilies-error-duplicate = Inna emotikona ma ten kod.
admin-smilies-error-place = Wpisz miejsce, które jest na liście.
admin-smilies-error-full = Lista mieści do 1000 emotikon. Usuń jedną, aby dodać kolejną.
admin-smilies-error-missing = Tej emotikony nie ma już na liście. Odśwież stronę.
admin-smilies-error-confirm = Zaznacz pole, aby usunąć wszystkie emotikony.
admin-smilies-error-image-empty = Wybierz obrazek.
admin-smilies-error-image-large = Obrazek ma ponad 128 KB.
admin-smilies-error-image-type = Obrazek musi być plikiem PNG, GIF, JPEG lub WebP.
admin-smilies-error-image-dimensions = Obrazek jest większy niż 200 × 200 pikseli.
admin-smilies-error-empty = Wybierz plik ZIP, plik .pak lub obrazki.
admin-smilies-error-pack-large = Paczka jest za duża: do 8 MB po rozpakowaniu, a każdy obrazek do 128 KB.
admin-smilies-error-pack-unreadable = Nie udało się odczytać pliku ZIP.
admin-smilies-error-pack-several = Jest więcej niż jeden plik .pak. Importuj je pojedynczo.

nav-groups = Grupy
groups-title = Grupy
groups-none = Nie ma grup do pokazania.
groups-name = Grupa
groups-kind = Rodzaj
groups-you = Ty
groups-members = Członkowie
groups-moderators = Moderatorzy grupy
groups-kind-open = Grupa otwarta: może dołączyć każdy zalogowany.
groups-kind-closed = Grupa zamknięta: poproś o przyjęcie, a odpowie moderator grupy.
groups-kind-hidden = Grupa ukryta: widzą ją tylko jej członkowie i administratorzy.
groups-status-member = członek
groups-status-moderator = moderator
groups-status-pending = czeka na odpowiedź
groups-waiting = { $count ->
    [one] { $count } prośba do rozpatrzenia
    [few] { $count } prośby do rozpatrzenia
    [many] { $count } próśb do rozpatrzenia
   *[other] { $count } prośby do rozpatrzenia
}
groups-mine-member = Należysz do tej grupy.
groups-mine-moderator = Moderujesz tę grupę.
groups-mine-pending = Prośba o przyjęcie czeka na odpowiedź moderatora grupy.
groups-join = Dołącz do grupy
groups-request = Poproś o przyjęcie
groups-leave = Opuść grupę
groups-withdraw = Wycofaj prośbę
groups-sign-in = Zaloguj się, aby dołączyć
groups-requests = Prośby o przyjęcie
groups-no-requests = Brak próśb.
groups-more-requests = { $count ->
    [one] Jeszcze { $count } prośba: pojawi się po rozpatrzeniu powyższych.
    [few] Jeszcze { $count } prośby: pojawią się po rozpatrzeniu powyższych.
    [many] Jeszcze { $count } próśb: pojawią się po rozpatrzeniu powyższych.
   *[other] Jeszcze { $count } prośby: pojawią się po rozpatrzeniu powyższych.
}
groups-accept = Przyjmij
groups-accept-name = Przyjmij: { $name }
groups-refuse = Odmów
groups-refuse-name = Odmów: { $name }
groups-remove = Usuń
groups-remove-name = Usuń z grupy: { $name }
groups-no-moderators = Brak moderatorów.
groups-no-members = Brak członków.
groups-add = Dodaj członka (nazwa użytkownika)
groups-add-button = Dodaj
groups-done-joined = Należysz już do grupy.
groups-done-requested = Prośba została wysłana.
groups-done-left = Nie należysz już do grupy.
groups-done-withdrawn = Prośba została wycofana.
groups-done-accepted = { $name } należy już do grupy.
groups-done-refused = Odmówiono przyjęcia: { $name }.
groups-done-added = { $name } należy już do grupy.
groups-done-removed = { $name } nie należy już do grupy.
groups-error-forbidden = Nie możesz tego zrobić w tej grupie.
groups-error-already = Ta osoba już należy do grupy albo czeka na odpowiedź.
groups-error-not-member = Tego członkostwa lub prośby już nie ma.
groups-error-user = Nie ma aktywnego użytkownika o takiej nazwie.
groups-error-last-admin = Forum zostałoby bez administratora.
mail-group-request-subject = { $member } prosi o przyjęcie do grupy „{ $group }”
mail-group-request-body =
    Cześć { $name },

    { $member } prosi o przyjęcie do grupy „{ $group }” na forum { $board }.

    Przyjmij lub odmów: { $link }
mail-group-accepted-subject = Należysz już do grupy „{ $group }”
mail-group-accepted-body =
    Cześć { $name },

    Twoja prośba o przyjęcie do grupy „{ $group }” na forum { $board } została przyjęta.

    Strona grupy: { $link }
mail-group-refused-subject = Twoja prośba o przyjęcie do grupy „{ $group }”
mail-group-refused-body =
    Cześć { $name },

    Twoja prośba o przyjęcie do grupy „{ $group }” na forum { $board } została odrzucona.

    Strona grupy: { $link }
mail-group-added-subject = Należysz już do grupy „{ $group }”
mail-group-added-body =
    Cześć { $name },

    Dodano Cię do grupy „{ $group }” na forum { $board }.

    Strona grupy: { $link }
admin-group-page = Strona grupy: członkowie i prośby
admin-groups-kinds = Do grupy otwartej może dołączyć każdy zalogowany i dostaje wszystko, do czego grupa ma dostęp. O przyjęcie do zamkniętej trzeba poprosić, a odpowiada moderator grupy. Ukrytą widzą tylko jej członkowie i administratorzy.
admin-groups-error-last-admin = Forum zostałoby bez administratora.

# Mass e-mail (#146)
admin-mail = Masowy e-mail
admin-mail-help = Wysyła e-mail do wszystkich użytkowników albo do jednej grupy. Każdy dostaje osobną wiadomość, najwyżej { $rate } na minutę; nikt nie widzi cudzych adresów. Najpierw zobaczysz, jak wygląda i ile osób ją dostanie.
admin-mail-logged = E-maile nie są doręczane: to forum zapisuje je w logu. Masowy e-mail przejdzie wszystkie kroki, ale do nikogo nie dotrze. Aby je doręczać, ustaw POSTMODEM_MAIL_URL na adres smtp://.
admin-mail-one-at-a-time = Trwa wysyłka innego e-maila. Możesz już pisać następny, ale ruszy dopiero po jej zakończeniu.
admin-mail-write = Napisz e-mail
admin-mail-to = Do
admin-mail-everyone = Wszyscy użytkownicy
admin-mail-group = Grupa: { $group }
admin-mail-group-gone = Grupa, której już nie ma
admin-mail-subject = Temat
admin-mail-body = Treść
admin-mail-body-help = Zwykły tekst, do 20 000 znaków. Forum doda powitanie, informację o nadawcy i link do rezygnacji, w języku każdego odbiorcy.
admin-mail-preview = Podgląd
admin-mail-check = Sprawdź przed wysłaniem
admin-mail-to-everyone = Do wszystkich użytkowników.
admin-mail-to-group = Do grupy „{ $group }”.
admin-mail-people = { $count ->
    [one] { $count } odbiorca
   *[other] { $count } odbiorców
}
admin-mail-who = Nie liczymy kont nieaktywnych i bez poprawnego adresu, zbanowanych oraz osób, które wyłączyły takie e-maile. Kto zrobi to, zanim wyjdzie wiadomość do niego, też jej nie dostanie.
admin-mail-test = Wyślij próbny do mnie
admin-mail-tested = Próbny e-mail jest w drodze na Twój adres.
admin-mail-edit = Zmień
admin-mail-confirm-title = Wyślij
admin-mail-confirm = Tak, wyślij ten e-mail ({ $people })
admin-mail-password = Twoje hasło
admin-mail-send = Wyślij teraz
admin-mail-error-subject-missing = Wpisz temat.
admin-mail-error-subject-long = Temat może mieć najwyżej 100 znaków.
admin-mail-error-body-missing = Wpisz treść.
admin-mail-error-body-long = Treść może mieć najwyżej 20 000 znaków.
admin-mail-error-group = Wybierz odbiorców.
admin-mail-error-nobody = Nikt nie dostałby tego e-maila: nie ma aktywnego użytkownika z adresem, który chce takich wiadomości.
admin-mail-error-count = Liczba odbiorców się zmieniła. Nic nie wysłano. Sprawdź ją i potwierdź ponownie.
admin-mail-error-running = Trwa wysyłka innego e-maila. Poczekaj, aż się skończy, albo ją zatrzymaj.
admin-mail-error-no-address = Twoje konto nie ma adresu e-mail, na który można wysłać próbną wiadomość.
admin-mail-error-test-limit = Wysłano już kilka próbnych wiadomości. Odczekaj kilka minut przed następną.
admin-mail-error-confirm = Zaznacz pole, żeby potwierdzić.
admin-mail-error-password = Złe hasło. Nic nie wysłano.
admin-mail-error-throttled = Za dużo błędnych haseł. Spróbuj ponownie za { $seconds } s.
admin-mail-sent-title = Wysłane e-maile
admin-mail-none = Nie wysłano jeszcze żadnego masowego e-maila.
admin-mail-status-sending = Trwa wysyłka
admin-mail-status-stopped = Zatrzymano
admin-mail-status-done = Zakończono
admin-mail-stopped-admin = na polecenie administratora.
admin-mail-stopped-sender = bo administrator, który zaczął wysyłkę, nie może już wysyłać masowych e-maili.
admin-mail-stopped-group = bo grupa została usunięta.
admin-mail-stopped-late = bo forum nie działało przez wiele godzin albo odtworzono je z kopii. Dalsza wysyłka mogłaby trafić do niektórych dwa razy.
admin-mail-stopped-refused = bo serwer poczty odrzucał wiadomość za wiadomością. Zajrzyj do logu forum.
admin-mail-stopped-unreachable = bo przez około dobę nie dało się użyć serwera poczty.
admin-mail-paused = Serwer poczty jest teraz niedostępny. Forum samo spróbuje ponownie.
admin-mail-progress = Wysłano: { $sent } ({ $people }).
admin-mail-failed = Niedoręczone: { $count }.
admin-mail-unclear = Niepewne, bo zerwało się połączenie: { $count }. Forum nie ponawia ich, żeby nikt nie dostał wiadomości dwa razy.
admin-mail-reload = Odśwież stronę, żeby zobaczyć postęp.
admin-mail-stop = Zatrzymaj wysyłkę
admin-mail-stop-help = Tego nie można cofnąć: pozostali nie dostaną wiadomości.
setting-core-email-massPerMinute = Masowy e-mail: najwyżej tyle wiadomości na minutę (1–300)
pref-core-boardMail = E-maile od administratorów do wielu użytkowników (na przykład wieści z forum)
mail-mass-subject = [{ $board }] { $subject }
mail-mass-body =
    Witaj { $name },

    Administratorzy forum { $board } wysłali tę wiadomość do użytkowników.

    -----
    { $message }
    -----

    Jeśli nie chcesz już takich e-maili, zrezygnuj tutaj, bez logowania: { $unsubscribe }
unsubscribe-title = Rezygnacja z e-maili
unsubscribe-text = Nie chcesz już e-maili, które administratorzy forum { $board } wysyłają do wielu użytkowników? Potwierdzenia, resety hasła i wybrane przez Ciebie powiadomienia nadal będą przychodzić.
unsubscribe-submit = Rezygnuję
unsubscribe-done = Gotowe. Forum { $board } nie będzie Ci już wysyłać takich e-maili.
unsubscribe-again = Możesz je znowu włączyć w ustawieniach konta:
unsubscribe-invalid = Ten link jest niepełny albo nie pochodzi z tego forum. Skopiuj cały adres z e-maila albo wyłącz te e-maile w ustawieniach konta.
