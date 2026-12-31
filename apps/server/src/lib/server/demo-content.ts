// SPDX-License-Identifier: AGPL-3.0-or-later
// What the demo board says and who is on it (#163), apart from how it is seeded (demo.ts).
//
// Two parts:
// - the base board (forums, topics and the four original accounts): the e2e suite's fixture.
//   Its order and IDs must not change: specs open t=3, f=6 and count Hydepark's pages.
// - the feature tour, appended after it: one place per visible feature. A pull request that
//   adds something visible adds it here (CONTRIBUTING.md, "Demo board").
import type { GroupKind, PostOptions } from "@postmodem/core";

// ── base board ────────────────────────────────────────────────────────────────────────────

export const SHOWCASE = `Witajcie na forum [b]Postmodem[/b]! :-D

To jest pokaz formatowania postów:

[list]
[*][b]pogrubienie[/b], [i]kursywa[/i], [u]podkreślenie[/u]
[*][color=red]kolory[/color] z palety phpBB2, [color=#336699]także zapisane szesnastkowo[/color]
[*]rozmiary: [size=9]mały[/size], [size=18]duży[/size], [size=24]ogromny[/size]
[*]efekty Przemo: [glow=blue]poświata[/glow], [shadow=red]cień[/shadow], [fade]pulsowanie[/fade]
[/list]

[quote="Przemo"]Wszystkie dodatkowe funkcje można wyłączyć w Panelu Administracyjnym.[/quote]

[code]// kod pokazany dosłownie, [b]bez[/b] formatowania:
for (const post of topic.posts) render(post);[/code]

[center]Linki: [url=https://github.com/postmodem-bbs/postmodem]repozytorium[/url], albo po prostu www.example.org :-)[/center]

Cześć, [you]! Ten fragment widzi każdy, ale [hide]ten jest ukryty[/hide] — do czasu odpowiedzi w tym temacie.

[scroll]Przewijany tekst, jak w 2005 roku ;-)[/scroll]

Więcej do obejrzenia w kategorii [b]Pokaz funkcji · Feature tour[/b].`;

export const RULES = `[b]Regulamin / Rules[/b]

[list=1]
[*]Bądźcie dla siebie mili. / Be kind to each other.
[*]Bez spamu i reklam. / No spam, no ads.
[*]Pisz po polsku albo po angielsku. / Polish or English, both are fine.
[/list]

Naruszenia zgłaszajcie moderatorom 8-)`;

export const MEMORIES = [
  "Mój pierwszy był [b]Commodore 64[/b]. Kasety ładowały się wieki :lol:",
  "Atari 65XE i joystick Quickshot. Do dziś pamiętam [i]River Raid[/i].",
  "ZX Spectrum od wujka. Gumowa klawiatura!",
  "Pentium 75 MHz, 8 MB RAM, Windows 95. I modem 33.6k — ten dźwięk :-D",
  "Amiga 500 z rozszerzeniem pamięci. [color=green]Najlepsze gry na świecie[/color].",
  "Mine was a 486DX2 with a Sound Blaster. Doom ran beautifully.",
  '[quote="retro_fan"]Gumowa klawiatura![/quote]O tak, i ten kolorowy ekran ładowania :-)',
  "Pierwszy dostęp do internetu w kafejce — i pierwsze forum na phpBB2 ;-)",
];

export const GUEST_ANSWER = "Nie, czytanie jest otwarte. Zarejestruj się, gdy zechcesz coś napisać ;-)";

// ── feature tour ──────────────────────────────────────────────────────────────────────────

/** Members of the tour. `key` names them in the topics, messages and reports below. */
export interface DemoMember {
  key: string;
  username: string;
  /**
   * Active members sign in with the demo password; pending ones wait for their e-mail; an
   * inactive one was switched off by an admin (#136) and can't sign in until switched back on.
   */
  status: "active" | "pending" | "inactive";
  email?: string;
  /** The ready-made profile fields (#150). */
  location?: string;
  website?: string;
  /** Values of the tour's own profile fields, by TOUR_FIELDS name. */
  fields?: Record<string, unknown>;
  locale?: "en" | "pl";
  timezone?: string;
  signature?: string;
  /** upload: their own (drawn at seed time); gallery: picked from the board's gallery. */
  avatar?: "upload" | "gallery";
  /** Given the tour's special rank. */
  specialRank?: boolean;
  /** Hides their online status (#134): left out of who's online, except for Admin. */
  hideOnline?: boolean;
  /** Banned, with this reason. */
  banned?: string;
}

export const TOUR_MEMBERS: DemoMember[] = [
  {
    key: "kasia",
    username: "Kasia",
    status: "active",
    location: "Gdańsk",
    website: "https://example.org",
    fields: {
      birthday: { year: 1987, month: 3, day: 12, showDay: true, showYear: true },
      computer: "Commodore 64",
    },
    locale: "pl",
    timezone: "Europe/Warsaw",
    signature: "[i]Kasia z Gdańska[/i] · [url=https://example.org]mój blog o grach[/url] :-)",
    avatar: "upload",
    specialRank: true,
  },
  {
    key: "tom",
    username: "Tom",
    status: "active",
    location: "Leeds",
    // The year stays private: the profile shows the birthday without the age.
    fields: {
      birthday: { year: 1979, month: 11, day: 2, showDay: true, showYear: false },
      computer: "ZX Spectrum",
    },
    locale: "en",
    timezone: "Europe/London",
    signature: "[b]Tom[/b] — retro hardware, one capacitor at a time.",
    avatar: "upload",
  },
  {
    key: "mika",
    username: "Mika",
    status: "active",
    location: "Ōsaka",
    locale: "en",
    timezone: "Asia/Tokyo",
    avatar: "gallery",
    hideOnline: true,
  },
  {
    key: "spammer",
    username: "tanie_zegarki_24",
    status: "active",
    banned: "Spam (pokaz banów)",
  },
  {
    key: "newcomer",
    username: "nowy_czlonek",
    status: "pending",
    email: "nowy_czlonek@example.invalid",
  },
  {
    key: "dormant",
    username: "uspiony_czlonek",
    status: "inactive",
    email: "uspiony_czlonek@example.invalid",
    location: "Kraków",
  },
];

/**
 * The board's own profile fields (#150), after the ready-made "From" and "Website": a birthday
 * (a date field: the member chooses whether the day and the year show) and a choice shown on
 * the post author card and as a member-list column, which sorts the list (#144).
 */
export const TOUR_FIELDS = [
  {
    name: "birthday",
    title: "Urodziny",
    help: "Dzień i miesiąc pokazują się, jeśli zechcesz; rok jest opcjonalny.",
    type: "date",
    options: [],
    visibility: "members",
    placements: ["profile"],
  },
  {
    name: "computer",
    title: "Pierwszy komputer",
    help: "",
    type: "select",
    options: ["Atari 65XE", "Commodore 64", "ZX Spectrum", "Amiga 500", "PC"],
    visibility: "everyone",
    placements: ["profile", "author", "memberlist"],
  },
] as const;

/** The special rank, given by hand (#130). */
export const TOUR_RANK = "Weteranka forum";

/** The avatar gallery's demo category (#131): images members pick instead of uploading. */
export const TOUR_GALLERY = { category: "Demo", images: ["Fala", "Las", "Morze", "Pustynia"] };

export const TOUR_CATEGORY = "Pokaz funkcji · Feature tour";

export interface DemoForum {
  key: string;
  title: string;
  description: string;
}

export const TOUR_FORUMS: DemoForum[] = [
  {
    key: "intro",
    title: "Przedstaw się · Introductions",
    description: "Profiles at a glance: avatars, signatures, ranks, locations.",
  },
  {
    key: "english",
    title: "English corner",
    description: "The board in English: a poll, quotes and a watched topic.",
  },
  {
    key: "moderation",
    title: "Moderacja na pokaz · Moderation",
    description: "A locked topic, an open report and a banned member's post. Sign in as Admin.",
  },
  {
    key: "classifieds",
    title: "Ogłoszenia drobne · Classifieds",
    description: "Old ads to clear out: Admin → Forums → Pruning.",
  },
];

/** A post: who wrote it (a member key, or an original account: admin, ola, lukasz, fan). */
export type DemoPost = [author: string, source: string, options?: Partial<PostOptions>];

export interface DemoTopic {
  forum: string;
  title: string;
  type?: "normal" | "sticky";
  locked?: boolean;
  posts: DemoPost[];
  poll?: {
    question: string;
    options: [text: string, votes: number][];
    /** Runs this many days from the topic's start; none: no end. */
    days?: number;
    /** Members who have voted, so they see results instead of the ballot (#137). */
    votedBy?: string[];
  };
  /** Members watching it (notifications on reply). */
  watchedBy?: string[];
  /** Members last here just before it, so it is under "New posts since your last visit" (#143). */
  newFor?: string[];
  /** Days between its first post and the demo's making; none: some four weeks, in order. */
  age?: number;
}

export const TOUR_TOPICS: DemoTopic[] = [
  {
    forum: "intro",
    title: "Cześć, jestem Kasia!",
    posts: [
      [
        "kasia",
        "Hej wszystkim! Gram od czasów Amigi, teraz zbieram stare konsole. Mój podpis i awatar widać pod każdym postem.",
      ],
      ["tom", "Welcome, Kasia! Lovely avatar. I'm Tom, I fix old computers in Leeds."],
      [
        "mika",
        "Hello from Ōsaka! My avatar comes from the board's gallery: [i]Profile → Avatar → Gallery[/i].",
      ],
      ["admin", "Witamy! Kasia ma specjalną rangę „Weteranka forum”: nadaje ją administrator."],
    ],
    watchedBy: ["kasia"],
  },
  {
    forum: "english",
    title: "Which theme do you browse in?",
    posts: [
      [
        "tom",
        "The board comes with a classic theme and a modern one, each in light and dark. Pick yours at the bottom of any page.",
      ],
      [
        "mika",
        '[quote="Tom"]Pick yours at the bottom of any page.[/quote]Dark modern here, it\'s late in Japan :-)',
      ],
      ["kasia", "Classic, always. It looks like 2005 and I love it ;-)"],
      [
        "admin",
        "Open Admin → Extensions to see which themes are available. Classic stays available as the fallback.",
      ],
      [
        "admin",
        "Want more themes? Every release offers 16 more as files to download. An administrator copies one into the board's extensions folder and enables it under Admin → Extensions. It then appears in the theme picker.",
      ],
    ],
    poll: {
      question: "Your favourite theme?",
      options: [
        ["Classic", 5],
        ["Classic (dark)", 2],
        ["Modern", 3],
        ["Modern (dark)", 4],
      ],
    },
    watchedBy: ["tom"],
  },
  {
    forum: "english",
    title: "Time zones: when did I post this?",
    posts: [
      [
        "mika",
        "Every member picks their own time zone and date format in their preferences, so post times show in your own clock.",
      ],
      ["tom", "Mine says Europe/London. Yours shows Tokyo time on your screen and London time on mine."],
    ],
  },
  {
    forum: "moderation",
    title: "Ten temat jest zamknięty · This topic is locked",
    type: "sticky",
    locked: true,
    posts: [
      [
        "ola",
        "Zamknięty i przyklejony: nikt poza moderatorami już tu nie odpowie. / Locked and sticky: only moderators can reply.",
      ],
    ],
  },
  {
    forum: "moderation",
    title: "Super okazja!!!",
    posts: [
      ["spammer", "Tanie zegarki, tylko dziś!!! www.example.invalid"],
      ["kasia", "Zgłosiłam ten post moderatorom. / I've reported this post."],
    ],
  },
  // The FAQ and the BBCode guide (#148): both linked from the header and the editor.
  {
    forum: "english",
    title: "Where do I find the FAQ?",
    posts: [
      ["mika", "How do I make a list in a post? Is there a help page somewhere?"],
      [
        "admin",
        "Two of them:\n[list]\n[*][b]FAQ[/b] at the top of every page: the common questions. We edit it in Admin → FAQ.\n[*]The [b]BBCode guide[/b], linked under the editor: every tag with an example, lists included.\n[/list]",
      ],
    ],
  },
  // Polls (#137): sign in and vote; Tom, Kasia and Mika already have, so they see the results.
  {
    forum: "english",
    title: "Polls: vote, or start your own",
    posts: [
      [
        "mika",
        "Sign in to vote below: one vote each. [i]View results[/i] shows the count before you vote.\n\nTo start a poll, open [b]New topic[/b]: [i]Add a poll[/i], below the [i]Post[/i] button, has its question, options and length. You can change it until someone votes; moderators can change or end it at any time.",
      ],
      ["tom", "Voted! The topic list marks topics with a poll, too."],
    ],
    poll: {
      question: "Where should we meet next?",
      options: [
        ["London", 1],
        ["Łódź", 1],
        ["Ōsaka", 1],
      ],
      days: 60,
      votedBy: ["tom", "kasia", "mika"],
    },
  },
  // Mentions (#40, ADR 0032): names that link to profiles, one of them with a space.
  {
    forum: "english",
    title: "Mention someone by name",
    posts: [
      [
        "tom",
        '@Kasia, is the Amiga meet-up still on? And is @"Łukasz Żółć" coming?\n\nWrite @ and a name to mention a member: it links to their profile, and they get an e-mail about your post. Names with a space go in quotes. Type the first letters after the @ and pick the name from the list: it adds the quotes for you.',
      ],
      ["kasia", "@Tom yes, Saturday at noon! :-)"],
    ],
  },
  // The word censor (#138): TOUR_CENSOR replaces "fiddlesticks" in the title and the posts.
  {
    forum: "english",
    title: "Oh fiddlesticks, my floppy drive died",
    posts: [
      ["tom", "It just clicks. Fiddlesticks! Does anyone have a spare 3.5 inch drive?"],
      [
        "admin",
        "I may have one. And mind your language, Tom: the board shows that word as asterisks. The list is in Admin → Word censor. Your text is kept as you wrote it: press [b]Edit[/b] on your own post and it's there.",
      ],
    ],
  },
  // Smilies (#139): the built-in ones, in a post and under the message box.
  {
    forum: "english",
    title: "All the smilies we have",
    posts: [
      [
        "kasia",
        "They are under the message box now :idea: Pick one and its code lands where you were typing. My favourites: :mrgreen: :twisted: :roll:",
      ],
      [
        "admin",
        ":arrow: [b]More smilies[/b] shows the rest. I can add our own in Admin → Smilies, or a whole phpBB2 pack at once 8-)",
      ],
    ],
  },
  // The one editor (#228): the lists, colours and sizes its buttons write.
  {
    forum: "english",
    title: "New buttons over the message box",
    posts: [
      [
        "tom",
        "Lists, colours and sizes, without typing a single tag:\n[list=1]\n[*]select some lines\n[*]press [b]Numbered list[/b]\n[*][color=darkred]be[/color] [color=green]very[/color] [color=indigo][size=18]proud[/size][/color]\n[/list]",
      ],
      [
        "kasia",
        "The same buttons are in private messages, in the quick-reply box below and in your signature :-)",
      ],
    ],
  },
  // Per-post options and the topic review (#140).
  {
    forum: "english",
    title: "How do I show BBCode without it turning into something?",
    posts: [
      ["kasia", "I want to explain bold text to a friend, but my tags keep disappearing."],
      [
        "tom",
        "Tick [b]Disable BBCode in this post[/b] under the message box, like I did here. My smilies are off too :-) and this post has no signature.",
        { bbcode: false, smilies: false, signature: false },
      ],
      ["kasia", "Thank you! And I can read your post again under the form while I reply :-D"],
    ],
  },
  // The search shortcuts (#143): without a reply, and new to Kasia.
  {
    forum: "english",
    title: "Nobody has answered this yet",
    posts: [
      [
        "tom",
        "So it is under [b]Unanswered topics[/b], at the top of the board index. Members also find [b]New posts since your last visit[/b] and [b]Your posts[/b] there. Reply, and this topic leaves the list.",
      ],
    ],
    newFor: ["kasia"],
  },
  // Forum pruning (#145): 14 days take the two old ads; the sticky and Kasia's ad stay.
  {
    forum: "classifieds",
    title: "Zasady ogłoszeń · Read before you post",
    type: "sticky",
    age: 28,
    posts: [
      [
        "admin",
        "Stare ogłoszenia znikają: sprzątam je w Admin → Fora → Czyszczenie. / Old ads go: I clear them out under [i]Admin → Forums → Pruning[/i]. This topic is a sticky, so it stays.",
      ],
    ],
  },
  {
    forum: "classifieds",
    title: "Sprzedam Amigę 500",
    age: 28,
    posts: [["fan", "Sprawna, z myszką i pudełkiem dyskietek. Odbiór w Krakowie."]],
  },
  {
    forum: "classifieds",
    title: "Oddam monitor CRT",
    age: 20,
    posts: [["lukasz", "17 cali, ciężki, ale działa. Za darmo, tylko trzeba go wynieść."]],
  },
  {
    forum: "classifieds",
    title: "Kupię joystick",
    age: 2,
    posts: [["kasia", "Do Commodore 64, może być po przejściach :-)"]],
  },
];

/** The classifieds' pruning (#145): off, or it would empty its own exhibit within a week. */
export const TOUR_PRUNING = { forum: "classifieds", days: 14, everyDays: 7 };

/** The demo board's word censor (#138): see "Oh fiddlesticks" above. */
export const TOUR_CENSOR = [{ word: "fiddlestick*", replacement: "****" }];

/**
 * Groups (#141), one of each kind. Kasia moderates the closed one, where Tom is waiting for an
 * answer; only its members and Admin see the hidden one.
 */
export const TOUR_GROUPS: {
  name: string;
  description: string;
  kind: GroupKind;
  moderators: string[];
  members: string[];
  asking: string[];
}[] = [
  {
    name: "Klub 8-bit · 8-bit club",
    description: "Dla każdego, kto ma w domu coś z ośmioma bitami. Anyone can join.",
    kind: "open",
    moderators: ["kasia"],
    members: ["fan", "tom"],
    asking: [],
  },
  {
    name: "Tłumacze · Translators",
    description: "Tłumaczymy instrukcje do starych gier. Ask to join, and Kasia will answer.",
    kind: "closed",
    moderators: ["kasia"],
    members: ["lukasz"],
    asking: ["tom"],
  },
  {
    name: "Organizatorzy zlotu · Meet-up organisers",
    description: "Zlot to niespodzianka: tej grupy nie widać na liście.",
    kind: "hidden",
    moderators: ["ola"],
    members: ["kasia"],
    asking: [],
  },
];

/** Private conversations (ADR 0035). Unread ones show as a count in the recipient's header. */
export interface DemoConversation {
  /** Who starts it; null: the board itself. */
  from: string | null;
  to: string;
  subject: string;
  messages: { from: string | null; source: string; read: boolean }[];
  /** Who has it in their archive. */
  archivedBy?: string[];
}

export const TOUR_MESSAGES: DemoConversation[] = [
  {
    from: "kasia",
    to: "ola",
    subject: "Zlot w Krakowie · Meet-up in Kraków",
    messages: [
      { from: "kasia", source: "Bilety kupione, widzimy się na dworcu o 9:00!", read: true },
      { from: "ola", source: "Super, do zobaczenia! Do archiwum, żeby nie zginęło. :-)", read: true },
    ],
    archivedBy: ["kasia"],
  },
  {
    from: null,
    to: "kasia",
    subject: "Twoje zgłoszenie zostało rozpatrzone",
    messages: [
      {
        from: null,
        source:
          "Moderatorzy zajęli się zgłoszonym przez Ciebie postem. The board writes such messages itself.",
        read: true,
      },
    ],
  },
  {
    from: "kasia",
    to: "admin",
    subject: "Spam w moderacji",
    messages: [
      {
        from: "kasia",
        source: "Zgłosiłam post w „Super okazja!!!”. Zajrzysz do zgłoszeń? :-)",
        read: false,
      },
    ],
  },
  {
    from: "tom",
    to: "kasia",
    subject: "Amiga 500 parts",
    messages: [
      { from: "tom", source: "Hi Kasia, do you still have that spare Amiga 500 keyboard?", read: true },
      {
        from: "kasia",
        source:
          '[quote="Tom"]do you still have that spare Amiga 500 keyboard?[/quote]Yes! Send me a message when you need it.',
        read: false,
      },
    ],
  },
];

/** Open reports (the reports package): a post, by its topic's title and position. */
export const TOUR_REPORTS = [
  { topic: "Super okazja!!!", post: 0, by: "kasia", reason: "Spam: reklama zegarków." },
];

/**
 * Most users ever online (#142), some time before the demo was made. Well above what the e2e
 * suite's visitors reach, so it stays this number.
 */
export const TOUR_ONLINE_RECORD = 137;

// ── release notes (#175) ──────────────────────────────────────────────────────────────────

/**
 * The demo board's Release notes forum (ADR 0025): one thread per released version, from the
 * CHANGELOG.md this build carries, posted by an account that can't sign in. Only the demo
 * board has it; every board links to /release-notes in its footer.
 */
export const RELEASE_NOTES = {
  category: "Postmodem",
  forum: "Informacje o wydaniach · Release notes",
  description:
    "One thread per version of Postmodem, patches included. The same notes are linked in the footer.",
  author: "Postmodem",
  title: (version: string, date: string) => `Postmodem ${version} (${date})`,
};
