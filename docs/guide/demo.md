# Demo board

A board full of demo content, where every account signs in with one click: for trying
Postmodem, showing it to someone, or checking a change. It runs on your own machine at
<http://localhost:8080>. Nothing here is meant to be reachable from the internet: the demo
accounts, Admin included, share a published password (`postmodem doctor` fails on a demo
board at a public address).

## 1. Start it

Pick one.

**A. Docker, one command** (needs only Docker):

```bash
docker run -d --name postmodem-demo -p 8080:8080 -e POSTMODEM_DEMO=1 -v postmodem-demo:/data ghcr.io/postmodem-bbs/postmodem:edge
```

`POSTMODEM_DEMO=1` sets an empty board up as the demo when it starts. (`:edge` is the latest
build of `main`; releases before the demo command don't have it.)

**B. The installer** (needs Docker; see [install.md](install.md)), from a checkout:

```bash
sh deploy/install.sh --solo --demo
```

or without one, into `./postmodem`:

```bash
curl -fsSL https://raw.githubusercontent.com/postmodem-bbs/postmodem/main/deploy/install.sh | sh -s -- --solo --demo --version edge
```

**C. From the source checkout** (needs Node 24 and pnpm; see [develop.md](develop.md)). One
terminal, kept open: the board's log, including the e-mails it would send, shows here.

```bash
pnpm install && pnpm build
```

```bash
POSTMODEM_DATA_DIR=var/live-demo POSTMODEM_DEMO=1 node apps/server/build/postmodem.js run
```

Give it ten seconds, then open <http://localhost:8080>.

## 2. The board's command line

A shortcut, in a second terminal:

**A. Docker:**

```bash
alias pm='docker exec -i postmodem-demo postmodem'
```

**B. The installer** (in the folder it set up):

```bash
alias pm='docker compose -f compose.solo.yaml exec -T postmodem postmodem'
```

**C. From the source checkout** (in the repository folder):

```bash
alias pm='POSTMODEM_DATA_DIR=var/live-demo pnpm -s cli'
```

Forgot a password, or changed a setting while trying things? This puts the demo's passwords
and settings back:

```bash
pm demo
```

## 3. Who you can be

The sign-in page lists every account with a **Sign in as …** button. They all use the
password `postmodem-demo`.

| Sign in as | Shows |
|---|---|
| `Admin` | the admin panel (**Admin** in the header) |
| `Ola` | a moderator of "Gry retro" and the hidden "Moderatornia" |
| `Łukasz Żółć` | a regular member |
| `retro_fan` | another member, for private messages and reports |
| `Kasia` | a member with everything filled in: avatar, signature, special rank, messages |

Use a normal window and a private window to be two people at once.

## 4. A tour that shows it off (about 15 minutes)

1. **It's phpBB2.** Open <http://localhost:8080/viewtopic.php?t=3>: an old-style link works
   as is. Page through the topic; note "Page 1 of 3".
2. **Links are a setting.** In the terminal: `pm settings set core.urls.style slug`. Reload
   the same old link: it redirects to `/topic/wasze-pierwsze-komputery`. Switch back with
   `pm settings set core.urls.style classic`.
3. **Looks and language.** At the bottom of any page, switch to Polish and to the dark theme.
   Narrow the window to phone width: everything still fits.
4. **Posting.** Sign in as `Łukasz Żółć`, open "Hydepark" → **New topic**. Use the toolbar,
   type `@kas` and pick Kasia from the names that appear, **Preview**, then **Post**. **Add a
   poll**, under the buttons, unfolds the poll's fields. Reply with the quick-reply box under the posts; **Quote** a
   post; **Edit** your own.
5. **Unread.** In the private window, sign in as `retro_fan`: Łukasz's new topic shows a
   "new" badge, in the forum list and on the index. Open it; the badge goes.
6. **Private messages.** As `retro_fan`, click **Messages** → **New message** to
   `Łukasz Żółć`. Until he opens it you can **Edit** or **Withdraw** it. In the other window the
   header shows a count; open it and reply: the answer stays in the same conversation. **Archive**
   puts it away until the next message.
7. **Reports and moderation.** As `retro_fan`, open "Gry retro" → "Najlepsza gra na Amigę?"
   and **Report** Łukasz's reply. Sign in as `Ola`: **Reports 1** in the header. Close the
   report (retro_fan gets a message saying so). On the topic, **Moderate**: lock it, split a
   post into a new topic, merge it back.
8. **Search.** Search for `zeby czytac`, typed without Polish letters: it finds "Czy trzeba
   się rejestrować, żeby czytać?". Search `sobote` as a guest (nothing: it's in a
   members-only forum), then signed in (found: "Spotykamy się w sobotę!").
9. **Admin.** Sign in as `Admin` → **Admin**: board settings, forums, groups, members,
   bans and invites. Under **Board settings** → **Signatures**, switch signatures off: Kasia's
   disappears from her posts in "Przedstaw się", and comes back when you switch them on. In **Permissions**, check "May `guest` read *Moderatornia*?" and see
   which grants decide it. Under **Extensions**, an enabled package that has settings links to
   them: give "Edit policy" a time limit, and members can edit their posts only that long.
10. **Joining.** Sign out and **Register** a new account: the anti-bot check runs invisibly
    (no puzzles to solve). The demo asks for a minimum age: leave **I am at least 16 years old**
    unticked and registration refuses; tick it and you're in. As `Admin`, **Board settings** →
    **Registration** sets the age or switches it off.
11. **The feature tour.** The **Pokaz funkcji · Feature tour** category on the index has a place
    for each feature: avatars (uploaded and from the gallery), signatures and a special rank in
    "Przedstaw się", polls (one to vote in) and members in other time zones in "English corner", a locked
    topic, a banned member's post and an open report in "Moderacja na pokaz". Sign in as
    `Admin` for an unread message and the report, or as `Kasia` for her messages (step 25).
    `Mika` hides her online status: signed in as her, she isn't in "who is online" for anyone
    else, while `Admin` sees her name there in italics. `uspiony_czlonek` was switched off by
    an admin and can't sign in: as `Admin`, find them under **Admin** → **Members**, choose
    **Edit**, and switch the account back on. The same page renames a member, changes their
    e-mail address, profile, rank, avatar and preferences, or deletes the account.
12. **Profile fields.** Every profile field but the username is the board's own. Kasia's
    profile shows her birthday with her age, and her first computer, which also shows next to
    her posts; Tom shows only the day and month of his. As `Admin`, **Admin** →
    **Profile fields** lists "From", "Website", "Urodziny" and "Pierwszy komputer": add one (a
    text, a link, a number, a choice from a list or a date), choose who sees it and where it
    shows, and it is on every member's form under **Your account** at once. Tick **Required**
    and registration asks for it, and members who haven't filled it in are asked on every page.
13. **FAQ and BBCode guide.** **FAQ** in the header answers the common questions, in your
    language; "English corner" → "Where do I find the FAQ?" points to both. The **BBCode guide**,
    linked from the FAQ and under the editor, shows every tag with its result. As `Admin`,
    **Admin** → **FAQ**: add a question, move it up, edit a built-in one (from then on it reads
    the same in every language), or restore the built-in list.
14. **Jump to a forum.** At the bottom of every forum and topic page, **Jump to** lists the
    forums you can see, grouped by category, with the current one chosen: pick another and
    press **Go**. Signed in as `Ola`, it also offers "Moderatornia".
15. **The member list.** **Members** sorts by name, joining date and posts, and by the
    profile fields shown in it that you may see: "From" and "Pierwszy komputer". Members who
    left a field empty come last. **Top posters** lists the ten with the most posts.
16. **Mentions.** "English corner" → "Mention someone by name": `@Kasia` and `@"Łukasz Żółć"`
    link to their profiles. Mention a member in a post of your own and they get an e-mail about
    it, unless they switched that off under **Your account** → **Notifications**.
17. **The word censor.** "English corner" → "Oh \*\*\*\*, my floppy drive died" shows asterisks
    where Tom wrote a ruder word. Search for `fiddlesticks`: it is found, and still shown as
    asterisks. As `Admin`, **Admin** → **Word censor**: delete the word and the topic reads as
    Tom wrote it, or add another, with `*` for any letters.
18. **Smilies.** "English corner" → "All the smilies we have". Reply: the smilies are under the
    message box, and **More smilies** shows the rest. As `Admin`, **Admin** → **Smilies**: change
    their order, add your own, or import a phpBB2 pack.
19. **One editor.** "English corner" → "New buttons over the message box": select a few lines in
    the quick-reply box and press **List**, or pick a **Colour**. A new private message and the
    signature (**Account**) have the same buttons. Arrow keys move between them.
20. **Post options.** "English corner" → "How do I show BBCode without it turning into
    something?": Tom's post has BBCode, smilies and his signature switched off. **Reply**: the
    boxes are under the message, and the topic's latest posts under the form. **Account** →
    **Posting** sets what the boxes start with.
21. **Groups.** **Groups** in the header. As `Tom`, join or leave "Klub 8-bit · 8-bit club" at
    once, and see that "Tłumacze · Translators" is still waiting for an answer. As `Kasia`, open
    that group and accept or refuse Tom. She also sees "Organizatorzy zlotu", a hidden group;
    Tom doesn't.
22. **Who's online.** The bottom of the index counts members, hidden members and guests, and has
    the record: 137. In the private window, open a topic as `Kasia`; within ten seconds
    **See where everyone is** shows her there, with a link. Open "Moderatornia" as `Ola`: guests see
    her "Elsewhere on the board". `Mika` is only counted; `Admin` sees her name in italics.
23. **Search shortcuts.** At the top of the index, **Unanswered topics** has "Nobody has
    answered this yet". As `Kasia`, **New posts since your last visit** lists it as well, and
    **Your posts** the topics she wrote in. In **Search**, look for `amiga pentium` with **Any
    word**, show the results as topics and sort them by author.
24. **Pruning.** As `Admin`, **Admin** → **Forums** → "Ogłoszenia drobne · Classifieds" →
    **Pruning** → **Show what would go**: 14 days would take the two old ads, but not the sticky
    or Kasia's new ad. Tick the box, press **Prune** and reload: they are gone, and the
    **Audit log** says which. Automatic pruning, below, is off until you switch it on.
25. **Conversations.** As `Kasia`, **Messages**: her answer in "Amiga 500 parts" is "not read yet",
    so she can still change it. Sign in as `Tom` and open it, then try to edit it as `Kasia`: too
    late. Her inbox also has a message from the board itself, which can't be answered, and the
    **Archive** has "Zlot w Krakowie". As `Tom`, **Report** Kasia's message: `Admin` gets a copy
    under **Reports**, and opening it goes into the **Audit log**.

E-mails the board would send (notifications, password resets) go to its log instead: the
first terminal for C, or `docker logs -f postmodem-demo` for A, or `docker compose -f
compose.solo.yaml logs -f` for B.

## 5. A fresh demo

The demo content grows with every visible feature (CONTRIBUTING.md, "Demo board"). To see
what's new after an update, throw the old demo away and start again.

**A. Docker:**

```bash
docker rm -f postmodem-demo && docker volume rm postmodem-demo
```

then pull the image again (`docker pull ghcr.io/postmodem-bbs/postmodem:edge`) and run step 1.

**B. The installer** (in its folder):

```bash
docker compose -f compose.solo.yaml down -v && docker compose -f compose.solo.yaml pull && docker compose -f compose.solo.yaml up -d --wait
```

**C. From the source checkout:** stop the board (Ctrl+C), `git pull && pnpm build`, then

```bash
pm demo --reset
```

and start it again as in step 1.
