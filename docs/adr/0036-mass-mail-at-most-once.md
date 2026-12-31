# ADR 0036 — Mass e-mail: at most once per member, no list of recipients

- Status: proposed · 2026-12-31 · an exception to [ADR 0017](0017-job-queue-v0-and-mail.md) (delivery
  at least once) · [#146](https://github.com/postmodem-bbs/postmodem/issues/146)

## Context

phpBB2's admin_mass_email.php put every address into one message's Bcc and sent it inside the web
request. #146 asks for the job queue, throttling, retries and an unsubscribe link. ADR 0017 accepts
a duplicate rather than a lost e-mail, which is right for a password reset. For a mailing it is the
other way round: a worker that crashes in a loop must not write to the same member again and again.
Queueing one ordinary mail job per member would also store every address and copy the text
thousands of times, decide who gets it too early, and hold up password resets.

## Decision

- **At most once per member.** A member is claimed in the database, and the claim committed, before
  the message is handed to the mail server. If the process dies or the connection breaks after that,
  nobody can know whether it went out: it counts as *unclear* and is never sent again. A clear
  "not now" from the server is retried, up to five times.
- **One chain of small jobs per mailing**, whose payload is only the mailing's and the run's number. A run
  works for about five seconds and queues the next one in the transaction that starts it, so a
  crash doesn't end the chain, a job run twice does nothing, and other mail gets its turn.
- **No recipient list.** Members are visited in the order of their ids. The mailing keeps how far it got,
  and rows only for members whose message is in hand or waiting for a retry.
- **Who gets it is decided when each message is sent**: active members with a usable address, not
  banned, not opted out, in the group if one was chosen, and registered before the send began.
- **One mailing at a time, and stopping is final.** The board itself stops one whose author may no longer
  send, whose group is gone, that the server keeps refusing, or that is more than six hours late:
  a board restored from a backup must not write to everyone again.
- **Its own capability, `admin.mail`.** Only full administrators have it until someone grants it.
  Starting asks for the admin's password, so an unlocked browser or a stolen session isn't enough.
- **Opting out is a preference**, `core.boardMail`, on by default as in phpBB2. The unsubscribe link carries
  the member's id and an HMAC of it under the board's secret key. It doesn't expire, nothing about it is
  stored, and it can do nothing but switch this preference off. Opening it only shows a button; the
  one-click POST of RFC 8058 works too, though it comes without an Origin header, and so does the
  page for a reader whose IP address is banned.

## Consequences

- A crash or a broken connection can cost one member the message. The page shows how many are unclear.
- Changing the secret key breaks unsubscribe links in messages already sent; the switch on the account
  page remains. Web and worker processes must share the key, which the stack already requires.
- A backup restored within six hours of being made, while a mailing was running, can repeat part of it.
- A board that was down for more than six hours has to write to the remaining members some other way.
- Boards with their own privacy notice should add a sentence about these e-mails.

## Documents this changes

ADR 0017 (delivery), PARITY.md §12 (core, not the notifications module), M2c.md (decisions),
CONTAINERS.md and guide/configure.md (what the secret key signs), guide/administer.md.
