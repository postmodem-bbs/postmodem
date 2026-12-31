# SPDX-License-Identifier: AGPL-3.0-or-later

skip-to-content = Skip to content
nav-label = Main navigation
nav-index = Board index
nav-search = Search
nav-members = Members

welcome-title = Welcome to { $board }
welcome-body = This board is brand new. Forums, topics and posts arrive in the next milestone.

posts-count = { $count ->
    [one] { $count } post
   *[other] { $count } posts
}

footer-powered = Powered by { $product } { $version }
footer-source = Source code
footer-licence = Licensed under the GNU AGPL v3
release-notes-link = Release notes
release-notes-title = Release notes
release-notes-intro = What changed in each version of Postmodem, newest first. This board runs { $version }.
release-notes-unreleased = Not released yet
release-notes-current = This board's version
release-notes-current-build = This board runs a build with these changes
release-notes-empty = This build carries no release notes.
release-notes-kind-added = Added
release-notes-kind-changed = Changed
release-notes-kind-deprecated = Deprecated
release-notes-kind-removed = Removed
release-notes-kind-fixed = Fixed
release-notes-kind-security = Security
language-label = Language
theme-label = Theme
theme-board-default = Board default
colour-scheme-label = Colour scheme
setting-core-board-defaultTheme = Default theme
theme-light = Light
theme-dark = Dark
theme-system = System

bb-you-guest = guest
bb-hidden-content = This content is hidden.

guest = Guest
by-author = by { $name }
breadcrumb-label = You are here
board-empty = This board has no forums yet. Run “postmodem seed-demo” to fill it with demo content.

index-forum = Forum
index-topics = Topics
index-posts = Posts
index-last-post = Last post
index-no-posts = No posts
index-restricted = Restricted: you cannot read this forum
index-subforums = Sub-forums
index-locked = (locked)

topics-count = { $count ->
    [one] { $count } topic
   *[other] { $count } topics
}
users-count = { $count ->
    [one] { $count } registered user
   *[other] { $count } registered users
}
stats-heading = Statistics
stats-totals = Our users have written { $posts } in { $topics }. We have { $users }.
stats-newest-label = Newest member:
online-hidden = hidden
# Who's online (#142): on the index and on /viewonline.php.
online-title = Who is online
online-summary = On the board in the last { $minutes } minutes: { $total } ({ $members }, { $hidden }, { $guests })
online-total = { $count ->
    [one] { $count } person
   *[other] { $count } people
}
online-members = { $count } registered
online-hidden-count = { $count } hidden
online-guests = { $count ->
    [one] { $count } guest
   *[other] { $count } guests
}
online-more = and { $count } more
online-record = Most users ever online: { $count }
online-link = See where everyone is
online-caption = Members online
online-last-activity = Last activity
online-location = Location
online-nobody = No members to show.
online-place-profile = Reading a profile
online-place-online = Who is online
online-place-elsewhere = Elsewhere on the board

forum-topic = Topic
forum-author = Author
forum-replies = Replies
forum-views = Views
forum-no-topics = There are no topics in this forum yet.
forum-category-hint = Choose a forum:

topic-announcement = Announcement
topic-sticky = Sticky
topic-locked = Locked
topic-poll = Poll
topic-moved = Moved

pagination-label = Pages
pagination-status = Page { $current } of { $total }
pagination-prev = Previous
pagination-next = Next
pagination-goto = Page { $n }

post-permalink = Link to this post
post-author-posts = Posts: { $count }
post-author-joined = Joined
post-guest = guest

## Error pages
error-404-title = Page not found
error-404-body = This forum, topic or post does not exist, or you are not allowed to see it.
error-403-title = Access denied
error-403-body = You can see this forum exists, but you are not allowed to read it. Signing in may help.
error-other-title = Something went wrong
error-other-body = The board could not show this page. Please try again in a moment.
error-back = Back to the board index

## Accounts
signed-in-as = Signed in as { $name }
login-link = Sign in
register-link = Register
logout = Sign out
logout-everywhere = Sign out on all devices
logout-everywhere-hint = { $count ->
    [0] You are not signed in anywhere else.
    [one] You are also signed in on one other device.
   *[other] You are also signed in on { $count } other devices.
}
login-title = Sign in
login-signed-in-as = You are signed in as { $name }.
login-name = Username or e-mail address
login-password = Password
login-submit = Sign in
login-no-account = No account yet?
login-error-invalid = That username or password is not right.
login-error-inactive = This account can’t sign in right now. Contact the board’s administrators if you think that’s a mistake.
login-error-throttled = Too many attempts. Please wait { $seconds ->
    [one] one second
   *[other] { $seconds } seconds
} and try again.
register-title = Register
register-username = Username
register-username-hint = 2 to 25 letters or digits; spaces, dots, hyphens and underscores between them are fine.
register-email = E-mail address
register-email-hint = Used to sign in and to reset your password. Never shown to other users.
register-password = Password
register-password-hint = At least 10 characters. A few unrelated words make a strong password.
register-rules = Board rules
register-accept-rules = I have read and accept the board rules
register-minimum-age = I am at least { $age } years old
register-submit = Create account
register-have-account = Already registered?
register-error-throttled = Too many registrations from your network. Please try again in { $minutes ->
    [one] a minute
   *[other] { $minutes } minutes
}.
register-welcome = Welcome aboard, { $name }! You are signed in.
form-has-errors = Please correct the fields marked below.
username-error-too-short = The username is too short.
username-error-too-long = The username is too long (at most 25 characters).
username-error-characters = Use letters, digits, spaces, dots, hyphens and underscores only.
username-error-edges = Spaces, dots, hyphens and underscores can only go between letters or digits, one at a time.
username-error-mixed-scripts = Please use one alphabet: mixing, say, Latin and Cyrillic letters isn’t allowed.
username-error-disallowed = This username is reserved.
username-error-taken = This username, or one that looks just like it, is already taken.
email-error-invalid = This doesn’t look like an e-mail address.
email-error-taken = An account with this e-mail address already exists.
password-error-too-short = The password must be at least 10 characters long.
password-error-too-long = The password is too long.
password-error-same-as-name = The password can’t be your username or e-mail address.
rules-error-required = You need to accept the rules to register.
minimum-age-error-required = To register, confirm that you are at least { $age } years old.
minimum-age-error-changed = The minimum age has changed while the form was open. Confirm that you are at least { $age } years old.
rules-default =
    Be kind. Disagree with ideas, not with people.

    No spam, advertising or illegal content. Posts that break the rules may be edited or removed by moderators.

    Write in a way others can read: a descriptive topic title helps everyone.

## E-mail verification and password reset
mail-verify-subject = Confirm your e-mail address for { $board }
mail-verify-body =
    Hello { $name },

    someone (hopefully you) registered the account “{ $name }” on { $board } with this e-mail address. To finish, open this link:

    { $link }

    The link works once and for 7 days. If this wasn’t you, ignore this message and the account won’t be activated.
mail-reset-subject = Reset your password on { $board }
mail-reset-body =
    Hello { $name },

    someone (hopefully you) asked to reset the password of the account “{ $name }” on { $board }. To choose a new password, open this link:

    { $link }

    The link works once and for one hour. If this wasn’t you, ignore this message: your password stays as it is.
verify-title = Confirm your e-mail address
verify-sent = Almost there! We’ve sent a link to your e-mail address. Open it to activate your account. It may take a minute to arrive; check your spam folder too.
verify-confirm-text = Confirm the e-mail address of the account “{ $name }” and sign in.
verify-confirm-submit = Confirm and sign in
verify-invalid = This link has expired or has already been used. Sign in to get a new one.
verified-notice = Thanks, { $name }! Your e-mail address is confirmed and you are signed in.
login-error-unverified = Your e-mail address isn’t confirmed yet. Open the link we sent you, or get a new one.
login-resend = Send a new link
login-resent = If that account is waiting for confirmation, we’ve sent a new link to its e-mail address.
login-forgot = Forgot your password?
login-demo-title = Demo board
login-demo-intro = This board is a demo: sign in as any of these accounts. They all use the password { $password }.
login-demo-as = Sign in as { $name }
login-demo-admin = The admin panel: settings, forums, groups, members, permissions.
login-demo-moderator = A moderator: the reports queue, locking, moving, splitting and merging topics.
login-demo-member = A member: posting, private messages, watches, reports and their own profile.
login-demo-showcase = A member with everything filled in: avatar, signature, special rank, private messages.
reset-title = Reset your password
reset-request-text = Enter the e-mail address of your account and we’ll send you a link to choose a new password.
reset-request-submit = Send the link
reset-requested = If an account uses that address, we’ve sent it a link. It works for one hour.
reset-error-throttled = Too many requests from your network. Please try again later.
reset-new-text = Choose a new password for “{ $name }”. You will be signed out everywhere else.
reset-new-password = New password
reset-submit = Save and sign in
reset-invalid = This link has expired or has already been used. You can ask for a new one below.
reset-done-notice = Your password has been changed and you are signed in. Other devices have been signed out.

## Profiles
profile-title = Profile of { $name }
profile-last-seen = Last visit
profile-avatar = Avatar of { $name }
profile-contact = Contact { $name }
profile-send-message = Send a private message
profile-send-email = Send an e-mail through the board
profile-find-posts = Find all posts by { $name }
profile-online = Online now
profile-online-hidden = Online now, hidden from other members
profile-post-stats = { $share }% of all posts, { $perDay } a day
member-mail-title = E-mail { $name }
member-mail-back = Back to { $name }'s profile
member-mail-intro = The board sends your message. { $name } won't see your e-mail address, and you won't see theirs; they can answer with a private message.
member-mail-copy = Send me a copy
member-mail-send = Send e-mail
member-mail-sent = Your message to { $name } is on its way.
member-mail-error-disabled = E-mail between members is switched off on this board.
member-mail-error-sign-in = Sign in to send e-mail.
member-mail-error-forbidden = You can't send e-mail to members.
member-mail-error-recipient = This member can't be e-mailed.
member-mail-error-self = You can't e-mail yourself.
member-mail-error-new-member = New members can send e-mail after their first posts.
member-mail-error-subject-missing = Write a subject.
member-mail-error-subject-long = The subject is too long.
member-mail-error-body-missing = Write a message.
member-mail-error-body-long = The message is too long (at most 5000 characters).
member-mail-error-throttled = You've sent several e-mails in a short time. Try again later.
mail-member-subject = [{ $board }] { $subject }
mail-member-body =
    Hello { $to },

    { $from } sent you this message through { $board }. They haven't seen your e-mail address.

    -----
    { $message }
    -----

    To answer, send { $from } a private message: { $reply }
    Their profile: { $profile }

    You get these because you allow members to e-mail you. You can switch it off on your account page: { $account }
mail-member-copy-subject = [{ $board }] Copy: { $subject }
mail-member-copy-body =
    This is a copy of the message you sent { $to } through { $board }.

    -----
    { $message }
    -----
profile-recent-topics = Recent topics
profile-no-topics = No topics to show.

## Polls
poll-results = Poll results
poll-percent = { $percent }%
poll-votes = { $count ->
    [one] { $count } vote
   *[other] { $count } votes
}
poll-total = Total votes: { $count }
poll-hidden = Results are shown when the poll ends.
poll-ends = Ends
poll-ended = Ended
poll-vote = Vote
poll-view-results = View results
poll-you-voted = You have voted in this poll.
poll-end-now = End poll now
poll-error-sign-in = Sign in to vote.
poll-error-not-found = This poll doesn't exist (any more).
poll-error-forbidden = You can't do that here.
poll-error-locked = This topic is locked, so the poll takes no votes.
poll-error-ended = This poll has ended.
poll-error-already-voted = You have already voted in this poll.
poll-error-no-option = Choose one of the options.

## Posting
posting-new-topic = New topic
posting-reply = Reply
posting-edit = Edit post
posting-delete = Delete post
posting-in-topic = In the topic
posting-title = Topic title
posting-subject = Subject
posting-optional = optional
posting-type = Topic type
posting-type-normal = Normal
posting-type-sticky = Sticky
posting-type-announcement = Announcement
posting-body = Message
posting-toolbar = Formatting
posting-tag-b = Bold
posting-tag-i = Italic
posting-tag-u = Underline
posting-tag-quote = Quote
posting-tag-code = Code
posting-tag-url = Link
posting-tag-img = Image
posting-tag-list = List
posting-tag-list-numbered = Numbered list
posting-tag-color = Colour
posting-tag-size = Size
posting-color-darkred = Dark red
posting-color-red = Red
posting-color-orange = Orange
posting-color-brown = Brown
posting-color-yellow = Yellow
posting-color-green = Green
posting-color-olive = Olive
posting-color-cyan = Cyan
posting-color-blue = Blue
posting-color-darkblue = Dark blue
posting-color-indigo = Indigo
posting-color-violet = Violet
posting-color-white = White
posting-color-black = Black
posting-size-7 = Tiny
posting-size-9 = Small
posting-size-12 = Normal
posting-size-18 = Large
posting-size-24 = Huge
posting-bbcode-hint = BBCode works: [b]bold[/b], [quote]…[/quote], [url]https://…[/url]. Smilies too.
posting-mention-hint = Mention a member with @name.
posting-mention-list = Members to mention
posting-mention-count = { $count ->
    [one] 1 member matches. Press the down arrow to choose.
   *[other] { $count } members match. Press the down arrow to choose.
}
posting-options = Options
posting-disable-bbcode = Disable BBCode in this post
posting-disable-smilies = Disable smilies in this post
posting-attach-signature = Attach the author's signature
posting-review = Topic review
posting-submit = Post
posting-save = Save
posting-preview = Preview
posting-cancel = Cancel
posting-delete-confirm = Delete this post? Moderators can still see deleted posts.
posting-delete-submit = Delete
posting-quote = Quote
posting-edit-link = Edit
posting-delete-link = Delete
posting-error-sign-in = Sign in to post.
posting-error-not-found = This topic or forum doesn't exist (any more).
posting-error-forbidden = You can't do that here.
posting-error-locked = This topic is locked.
posting-error-flood = You're posting too fast. Try again in { $seconds } s.
posting-error-title-missing = Give the topic a title.
posting-error-title-long = The title is too long (at most 100 characters).
posting-error-body-missing = Write a message.
posting-error-body-long = The message is too long.
posting-error-not-last-post = You can only delete your post while nobody has replied after it.
posting-poll = Poll
posting-poll-start = Add a poll
posting-poll-intro = Optional: leave the question empty for a topic without a poll.
posting-poll-question = Question
posting-poll-option = Option { $n }
posting-poll-options-hint = Up to { $max } options. Empty an option to remove it.
posting-poll-add = Add option
posting-poll-days = Length in days
posting-poll-days-hint = 0: the poll never ends.
posting-poll-delete = Delete poll
posting-poll-moderator-note = Members have voted in this poll. Your changes go into the moderation log, and removing an option removes its votes.
posting-poll-locked-note = Members have voted in this poll, so only a moderator can change it.
posting-error-poll-question-missing = Give the poll a question.
posting-error-poll-question-long = The poll's question is too long (at most 255 characters).
posting-error-poll-options-few = A poll needs at least two options.
posting-error-poll-options-many = The poll has too many options (at most { $max }).
posting-error-poll-option-long = An option is too long (at most 255 characters).
posting-error-poll-days = Give the length as a whole number of days, from 0 to 3650.
posting-error-poll-locked = Members have voted in this poll, so only a moderator can change it.
post-edited = { $count ->
    [one] Edited once, last
   *[other] Edited { $count } times, last
}
topic-locked-hint = This topic is locked: no new replies.
topic-new-replies = { $count ->
    [one] 1 new reply since you opened this page: show it
   *[other] { $count } new replies since you opened this page: show them
}

## Bans
banned-title = You have been banned from this board.
banned-reason = Reason:
email-error-banned = This e-mail address can't be used here.

## Moderation
modcp-title = Moderate topic
modcp-link = Moderate
modcp-reason = Reason
modcp-lock = Lock topic
modcp-unlock = Unlock topic
modcp-move = Move topic
modcp-move-to = Move to
modcp-move-shadow = Leave a "moved" link in the old forum
modcp-merge = Merge into another topic
modcp-merge-target = Topic to merge into (number or link)
modcp-merge-hint = Every post of this topic moves there; this topic's links will lead there too.
modcp-split = Split topic
modcp-split-posts = Posts to move to the new topic
modcp-split-title = Title of the new topic
modcp-split-forum = Forum of the new topic
modcp-delete = Delete topic
modcp-delete-confirm = Yes, delete this topic and all its posts
modcp-error-forbidden = You can't do that in this forum.
modcp-error-not-found = That topic or forum doesn't exist.
modcp-error-same-forum = The topic is already in that forum.
modcp-error-title-missing = Give the new topic a title.
modcp-error-title-long = The title is too long (at most 100 characters).
modcp-error-nothing-selected = Choose some of the posts, but not all of them.
modcp-error-invalid = That didn't work: check the form.

## Package: quick-reply
quick-reply-heading = Quick reply

## Package: reports
edit-policy-admin-post = Only administrators can change an administrator's post.
edit-policy-window-closed = { $minutes ->
    [one] Posts can be changed for 1 minute after posting; ask a moderator.
   *[other] Posts can be changed for { $minutes } minutes after posting; ask a moderator.
}
revisions-link = History
revisions-title = Post history
revisions-back = Back to the post
revisions-current = Current version
revisions-replaced = Replaced on { $when }
revisions-by = edited by { $name }
core-package-error = Something went wrong while checking this. Please try again later.
reports-report = Report
reports-queue = Reports
reports-title = Report a post
reports-reason = What's wrong with this post?
reports-submit = Send to the moderators
reports-sent = Thanks: the moderators have your report.
reports-already = You've already reported this post; the moderators will look at it.
reports-error-reason = Say briefly what's wrong (up to 1000 characters).
reports-queue-title = Open reports
reports-queue-empty = No open reports. All quiet.
reports-by = Reported by { $name }
reports-outcome = Outcome
reports-close = Close report
reports-view-post = View post

## Package: unread-tracking
unread-new = new
unread-mark-forum = Mark forum read
unread-mark-all = Mark all forums read

## Notifications
mail-digest-subject = { $count ->
    [one] New replies in a topic you watch on { $board }
   *[other] New replies in { $count } topics you watch on { $board }
}
mail-digest-topic =
    "{ $topic }": { $count ->
        [one] 1 new reply
       *[other] { $count } new replies
    }
    { $link }
mail-digest-body =
    Hello { $name },

    Here's what happened on { $board } in the topics you watch:

    { $topics }

    You get this digest once a day. To get e-mails right away, or none, change
    "E-mail about replies" in your settings: { $settings }
mail-mention-subject = { $author } mentioned you in "{ $topic }"
mail-mention-body =
    Hello { $name },

    { $author } mentioned you in "{ $topic }" on { $board }:

    { $excerpt }

    Read it: { $link }

    You can switch these e-mails off under Notifications on your account page: { $settings }
mail-reply-subject = New reply in "{ $topic }"
mail-reply-body =
    Hello { $name },

    { $author } replied in "{ $topic }" on { $board }:

    { $excerpt }

    Read it: { $link }

    You're watching this topic. You won't get more e-mails about it until you visit it again.
    To stop watching, open the topic and choose "Stop watching": { $unwatch }
mail-pm-subject = New private message on { $board }
mail-pm-body =
    Hello { $name },

    { $from } sent you a private message on { $board }.

    Read it: { $link }

    You can turn these e-mails off in your account settings.
watch-start = Watch this topic
watch-stop = Stop watching

## Private messages
pm-title = Private messages
pm-folders = Folders
pm-inbox = Inbox
pm-sent = Sent
pm-new = New message
pm-sent-notice = Message sent.
pm-empty = No messages here.
pm-subject = Subject
pm-from = From
pm-to = To
pm-date = Date
pm-not-read = not read yet
pm-reply = Reply
pm-delete = Delete
pm-send = Send
pm-header = Messages
pm-error-sign-in = Sign in to send messages.
pm-error-forbidden = You can't send private messages.
pm-error-recipient-unknown = There's no member with that name.
pm-error-inbox-full = Their inbox is full. Try again later.
pm-error-subject-missing = Give the message a subject.
pm-error-subject-long = The subject is too long (at most 100 characters).
pm-error-body-missing = Write a message.
pm-error-body-long = The message is too long.
pm-error-flood = You're sending too fast. Try again in { $seconds } s.
reports-closed-subject = Your report was handled
reports-closed-body = The moderators have looked at the post you reported ({ $link }).{ $outcome }

## Account
account-title = Your account
account-link = Account
account-intro = Signed in as { $name }
account-profile = Profile
account-saved = Saved.
account-signature = Signature
account-signature-now = Your signature now:
account-avatar = Avatar
account-avatar-current = Your avatar
account-avatar-none = You have no avatar.
account-avatar-remove = Remove my avatar
account-avatar-limits = PNG, GIF, JPEG or WebP, at most { $kb } KB and { $width } × { $height } pixels. Larger images are refused, not shrunk.
account-avatar-file = Upload an image
account-avatar-link = Or take it from a link
account-avatar-link-hint = The board downloads the image once and keeps its own copy.
account-avatar-use = Use this avatar
account-avatar-gallery = Gallery
account-avatar-category = Category
account-avatar-show = Show
account-avatar-error-empty = Choose an image, or give a link.
account-avatar-error-large = The image is larger than { $kb } KB.
account-avatar-error-dimensions = The image is larger than { $width } × { $height } pixels.
account-avatar-error-type = That isn't a PNG, GIF, JPEG or WebP image the board can use.
account-avatar-error-fetch = The image couldn't be downloaded from that link.
account-avatar-error-address = That link points to an address the board doesn't download from.
account-notifications = Notifications
account-notify-pm = E-mail me when I get a private message
account-auto-watch = Watch the topics I start or reply to
account-allow-email = Let members e-mail me through the board (they never see my address)
account-posting = Posting
account-attach-signature = Always attach my signature
account-allow-bbcode = Always allow BBCode in my posts
account-allow-smilies = Always allow smilies in my posts
account-privacy = Privacy
account-hide-online = Hide my online status (other members won't see when I'm on the board)
account-regional = Time and language
account-language-auto = Your browser's language
account-language-hint = The board and the e-mails it sends you use this language.
account-timezone = Time zone
account-timezone-board = The board's time zone ({ $zone })
account-timezone-hint = Dates on the board and the time of your daily digest follow it.
account-date-format = Date format
account-date-format-board = The board's format
pref-core-replyMail = E-mail about replies in watched topics
pref-core-replyMail-instant = Right away (one e-mail per topic until I visit it)
pref-core-replyMail-daily = Once a day, in one digest
pref-core-replyMail-off = Never
pref-core-mentionMail = E-mail when someone mentions me (@name)
account-password = Change password
account-password-current = Current password
account-password-new = New password
account-password-change = Change password
account-password-saved = Password changed. Other devices have been signed out.
account-error-signature = The signature is too long (at most { $max } characters).
account-error-current = That's not your current password.

## Search
search-title = Search
search-keywords = Words to find
search-hint = The start of a word is enough, and accents don't matter.
search-author = Posted by
search-forum = In the forum
search-all-forums = All forums
search-submit = Search
search-found = { $count ->
    [0] Nothing found.
    [one] One post found.
   *[other] { $count } posts found.
}
search-found-more = More than { $count } posts found: these are the newest { $count }. Add words or choose a forum to narrow it down.
search-error-terms = Enter a word of two or more letters, or an author.
search-error-author = There's no member with that name.
search-error-throttled = Too many searches. Try again in { $seconds } s.
search-shortcuts = Search shortcuts
search-newposts = New posts since your last visit
search-egosearch = Your posts
search-unanswered = Unanswered topics
search-by-words = Search by words or author
search-new-since = Counted from { $date }.
search-options = Options
search-terms = Words
search-terms-all = All words
search-terms-any = Any word
search-time = Written
search-time-0 = Any time
search-time-1 = Last day
search-time-7 = Last 7 days
search-time-14 = Last 2 weeks
search-time-30 = Last month
search-time-90 = Last 3 months
search-time-180 = Last 6 months
search-time-364 = Last year
search-show = Show results as
search-show-posts = Posts
search-show-topics = Topics
search-sort = Sort by
search-sort-0 = Time
search-sort-1 = Post subject
search-sort-2 = Topic title
search-sort-3 = Author
search-sort-4 = Forum
search-order = Order
search-order-desc = Descending
search-order-asc = Ascending
search-found-topics = { $count ->
    [0] Nothing found.
    [one] One topic found.
   *[other] { $count } topics found.
}
search-more-topics = More than { $count } posts match: these are the topics of the newest { $count }.
search-found-more-topics = More than { $count } topics: these are the latest { $count }.
search-error-expired = This saved search has expired. Search again below.
members-title = Members
members-name = Username
members-top = Top posters
members-all = All members
members-top-caption = { $count ->
    [one] The member with the most posts
   *[other] The { $count } members with the most posts
}
posting-error-new-member-links = New members can't post links yet. Write a few posts first.
pm-error-new-member = New members can't send private messages yet. Write a few posts first.
register-invite-only = Registration is by invitation only right now. Ask an administrator for an invite link.
register-captcha-checking = Checking that you're a person (a second or two)…
register-error-captcha-missing = The form was incomplete. Please try again.
register-error-captcha-invalid = The form was incomplete. Please try again.
register-error-captcha-expired = The form was open too long. Please send it again.
register-error-captcha-too-fast = That was very fast. Wait a few seconds and send it again.
register-error-captcha-reused = This form was already sent. Please send it again.

## Admin panel
admin-title = Admin panel
admin-nav = Admin sections
admin-link = Admin
admin-overview = Overview
admin-settings = Board settings
admin-forums = Forums
admin-groups = Groups
admin-ranks = Ranks
admin-fields = Profile fields
admin-permissions = Permissions
admin-users = Members
admin-access = Bans and invites
admin-packages = Extensions
admin-audit = Audit log
admin-stat-users = Members
admin-stat-forums = Forums
admin-stat-topics = Topics
admin-stat-posts = Posts
admin-stat-bans = Active bans
admin-stat-packages = Packages on
admin-stat-version = Running
admin-mail-log = mail goes to the log
admin-mail-log-warning = E-mail isn't being delivered: set POSTMODEM_MAIL_URL to an smtp:// address so members get confirmation and reset e-mails.
admin-recent = Recent changes
admin-saved = { $count ->
    [0] Nothing changed.
   *[other] Saved.
}
admin-invalid-value = This value isn't allowed.
admin-settings-board = Board
admin-settings-avatars = Avatars
setting-core-avatars-upload = Members may upload an avatar
setting-core-avatars-remote = Members may take an avatar from a link (the board keeps a copy)
setting-core-avatars-gallery = Members may pick an avatar from the gallery
setting-core-avatars-maxBytes = Largest avatar file, in bytes (larger ones are refused)
setting-core-avatars-maxWidth = Widest avatar, in pixels
setting-core-avatars-maxHeight = Tallest avatar, in pixels
admin-settings-signatures = Signatures
setting-core-signatures-allow = Members may have a signature (off hides them all without deleting them)
setting-core-signatures-maxLength = Longest signature, in characters (never more than the longest post)
admin-avatars = Avatar gallery
admin-avatars-intro = Members pick these on their account page, by category. Images follow the board's avatar limits.
admin-avatars-none = The gallery is empty.
admin-avatars-add = Add an image
admin-avatars-category = Category
admin-avatars-category-hint = Letters, digits, spaces, dashes and underscores. A new name starts a new category.
admin-avatars-image = Image
admin-avatars-delete = Delete { $name }
admin-avatars-in-use = { $count ->
    [one] used by { $count } member
   *[other] used by { $count } members
}
admin-avatars-error-category = Enter a category name of at most 40 letters, digits, spaces, dashes or underscores.
admin-avatars-error-missing = That image isn't in the gallery any more.
admin-settings-registration = Registration
admin-settings-posting = Posting and limits
setting-core-board-name = Board name
setting-core-board-description = Description
setting-core-board-defaultLocale = Default language
setting-core-urls-style = Link style (classic keeps phpBB2's links)
setting-core-registration-open = Registration is open
setting-core-registration-inviteOnly = Only with an invite link
setting-core-registration-verifyEmail = New members confirm their e-mail address
setting-core-registration-rules = Board rules (shown at registration)
setting-core-registration-rulesVersion = Rules version (raise it when the rules change)
setting-core-registration-minimumAge = Minimum age, confirmed at registration
setting-core-registration-minimumAge-option = { $age ->
    [0] Off
   *[other] { $age } years
}
setting-core-registration-minimumAge-help = New members tick "I am at least N years old"; no date of birth is asked for. Raising the age later doesn't lock out existing members or ask them again.
setting-core-registration-disallowedUsernames = Disallowed usernames, one per line (* wildcards)
setting-core-posting-floodSeconds = Seconds between two posts by a member
setting-core-posting-perHour = Posts per member and hour (0: no limit)
setting-core-posting-maxLength = Longest post, in characters
setting-core-polls-maxOptions = Most options a poll may have
setting-core-newMembers-posts = Posts before members may post links and send messages
setting-core-pm-inboxLimit = Messages an inbox holds
setting-core-search-perMinute = Searches per IP and minute (0: no limit)
setting-core-memberlist-guests = Guests may see the member list
setting-core-notify-digestHour = Hour daily digests go out (0–23, in each member's time zone)
setting-core-email-members = Members may e-mail each other through the board (to members who allow it)
setting-core-board-timeZone = Time zone (for guests and members who keep the board's)
setting-core-board-dateFormat = Date format (for guests and members who keep the board's)
admin-kind = Kind
admin-kind-forum = Forum
admin-kind-category = Category
admin-kind-link = Link
admin-title-field = Title
admin-description = Description
admin-parent = Inside
admin-top-level = (top level)
admin-position = Position (lower first)
admin-locked = Locked (no new posts)
admin-delete-empty = Delete (only when empty)
admin-forums-create = New forum or category
admin-link-url = Link target
admin-create = Create
admin-forums-error-invalid = Check the form: a title is needed.
admin-forums-error-url = A link needs a full address (https://…).
admin-forums-error-parent = That can't contain anything.
admin-forums-error-move = It can't move inside itself.
admin-forums-error-not-empty = Only empty forums can be deleted: move its topics and sub-forums first.
admin-name = Name
admin-group-kind-open = open
admin-group-kind-closed = closed
admin-group-kind-hidden = hidden
admin-group-kind-system = system
admin-group-moderator = group moderator
admin-pending = waiting
admin-remove = Remove
admin-remove-member = Remove { $name } from { $group }
admin-no-members = No members.
admin-add-member = Add a member (username)
admin-add = Add
admin-groups-create = New group
admin-groups-error-invalid = Check the form: a name is needed.
admin-groups-error-exists = A group with that name exists.
admin-groups-error-user = There's no member with that name.
rank-label = Rank
rank-default-owner = Owner
rank-default-admin = Admin
rank-default-mod = Mod
rank-default-vip = VIP user
rank-default-user = User
admin-ranks-intro = A member shows the post-count rank whose minimum they have reached, unless you give them a special rank.
admin-ranks-none = There are no ranks yet.
admin-rank-title = Title
admin-rank-translated-hint = A default rank: readers see its title and badge in their own language. Change the title to show the same one to everyone.
admin-rank-kind = Kind
admin-rank-kind-posts = Reached by post count
admin-rank-kind-special = Special: given to members one by one
admin-rank-min-posts = Minimum posts
admin-rank-min-posts-hint = Only for ranks reached by post count.
admin-rank-image = Image
admin-rank-image-hint = PNG, GIF, JPEG or WebP, at most 256 KB. Leave empty to keep the current one.
admin-rank-remove-image = Remove the image
admin-rank-image-of = Image of the rank { $rank }
admin-rank-from-posts = { $count ->
    [one] from { $count } post
   *[other] from { $count } posts
}
admin-rank-special-members = { $count ->
    [one] special, { $count } member
   *[other] special, { $count } members
}
admin-rank-delete = Delete
admin-rank-edit = Edit
admin-rank-delete-named = Delete the rank { $rank }
admin-rank-create = New rank
admin-rank-assign = Give a member a special rank
admin-rank-assign-user = Member (username)
admin-rank-assign-rank = Rank
admin-rank-assign-none = No special rank (by post count)
admin-rank-assign-submit = Give rank
admin-rank-assigned = { $name } now has the rank { $rank }.
admin-rank-unassigned = { $name } now has the rank of their post count.
admin-rank-error-title = Enter a title of at most 50 characters.
admin-rank-error-minPosts = Enter a minimum number of posts (0 or more).
admin-rank-error-image-empty = The image file is empty.
admin-rank-error-image-large = The image is larger than 256 KB.
admin-rank-error-image-type = The image must be a PNG, GIF, JPEG or WebP file.
admin-rank-error-missing = That rank no longer exists.
admin-rank-error-user = There's no member with that name.
admin-rank-error-rank = Choose a special rank.
admin-simulator = Check a permission
admin-sim-who = Who (username, or guest)
admin-sim-hint = Shows whether they may, and which grants decided it.
admin-sim-capability = May they…
admin-sim-where = Where
admin-board-wide = Whole board
admin-sim-check = Check
admin-sim-allowed = Allowed
admin-sim-denied = Not allowed
admin-grants = Grants: who has which role, where
admin-subject = Who
admin-role = Role
admin-revoke-grant = Remove { $role } from { $subject }
admin-grant-add = Give a role
admin-subject-group = a group
admin-subject-user = a member
admin-permissions-error-invalid = Check the form.
admin-permissions-error-user = There's no member with that name.
admin-permissions-error-last-admin = That's the last board-wide administrator: give the role to someone else first.
admin-users-find = Find a member (exact name or e-mail address)
admin-user-done = Done: { $name }.
admin-users-error-user = No such member, or not possible for this account.
admin-users-error-self = You can't ban yourself.
admin-status-active = active
admin-status-pending = waiting for e-mail confirmation
admin-status-banned = banned (imported)
admin-status-deleted = deleted
admin-status-inactive = switched off by an admin
admin-user-edit = Edit
admin-user-edit-title = Edit member: { $name }
admin-user-back = Back to Members
admin-user-account = Name and e-mail address
admin-user-username = Username
admin-user-username-hint = The same rules as at registration. The old name stays in the audit log.
admin-user-email = E-mail address
admin-user-email-hint = Changed at once, without the confirmation e-mail a member's own change needs.
admin-user-error-gone = This account can't be edited any more.
admin-user-status = Account
admin-user-status-now = Status: { $status }.
admin-user-deactivate = Switch the account off
admin-user-deactivate-hint = The member is signed out everywhere and can't sign in, reset the password or confirm an e-mail address until an admin switches the account back on.
admin-user-reactivate = Switch the account back on
admin-user-status-self = You can't switch off your own account.
admin-user-error-status = The account's status has changed in the meantime. Check it and try again.
admin-user-rank = Rank
admin-user-rank-submit = Save rank
admin-user-error-rank = Choose a special rank, or none.
admin-user-delete = Delete this account
admin-user-delete-keeps-posts = The member's profile, e-mail address, password, private messages and settings are erased. Their posts stay, as "Deleted user", as the board's settings say. This can't be undone.
admin-user-delete-removes-posts = The member's profile, e-mail address, password, private messages, settings and posts are erased, as the board's settings say. This can't be undone.
admin-user-delete-confirm = Yes, delete { $name }'s account for good
admin-user-delete-submit = Delete the account
admin-user-error-confirm = Tick the box to confirm.
admin-user-delete-self = To delete your own account, use your Account page.
admin-user-deleted = The account of { $name } has been deleted.
admin-banned = banned
admin-no-email = no e-mail address
admin-unban = Lift ban
admin-ban = Ban
admin-ban-days = For days (0: for good)
admin-activate = Activate
admin-force-reset = Force a password reset
admin-bans = Bans
admin-until = until { $date }
admin-remove-ban = Remove the ban on { $value }
admin-no-bans = No bans.
admin-ban-add = Ban an IP or e-mail address
admin-ban-pattern = Address or pattern
admin-ban-pattern-hint = * stands for anything: 192.168.*, *@spam.example
admin-access-error-pattern = That isn't a valid IP or e-mail pattern.
admin-invites = Invites
admin-invite-created = Invite link (shown only now, copy it):
admin-invite-uses = { $count ->
    [one] one use left
   *[other] { $count } uses left
}
admin-expired = expired
admin-revoke-invite = Remove invite { $id }
admin-no-invites = No invites.
admin-invite-create = New invite link
admin-invite-uses-field = How many registrations
admin-invite-days = Valid for days
admin-note = Note (for you)
admin-packages-profile = Profile: { $profile }.
admin-packages-follows = Until you change something here, the enabled set follows it.
admin-packages-enabled = Enabled packages
admin-packages-privacy-unavailable = Privacy handlers did not start. Account export and deletion are blocked until this package is repaired.
admin-actor = Who
admin-action = What
admin-target = On what
admin-system = system

## Privacy and your data
deleted-user = Deleted user
account-deleted-notice = Your account has been deleted. Thank you for having been here.
account-data = Your data
account-data-intro = Download everything this board holds about you: your profile, posts and private messages.
account-export = Download my data (JSON)
account-delete = Delete my account
account-delete-keeps-posts = Your profile, e-mail address, password, private messages and settings are erased. Your posts stay, as "Deleted user", so threads keep making sense. This can't be undone.
account-delete-removes-posts = Your profile, e-mail address, password, private messages, settings and posts are erased. This can't be undone.
account-delete-confirm = Yes, delete my account for good
account-delete-confirm-required = Tick the box to confirm.
account-delete-submit = Delete my account
privacy-title = Privacy
privacy-link = Privacy
setting-core-board-privacy = Privacy notice (empty: the built-in one)
setting-core-accounts-deletedPosts = A deleted member's posts (keep: as "Deleted user")
privacy-default =
    { $board } runs Postmodem. This page says what it stores about you and why.

    When you register: your username, e-mail address, a hash of your password (never the password itself), when you joined, when you last visited and when your visit before that ended, the version of the board rules you accepted and, if the board asks for a minimum age, which age you confirmed and when (never your date of birth). Your e-mail address is used for confirming it, resetting your password and the notifications you choose; it isn't shown to other members.

    What you write: posts, private messages and your profile fields. Posts are public in the forums you post in; private messages only to you and the other member.

    Cookies: one session cookie when you sign in, and two for your language and theme if you choose them. No tracking, no advertising, no third-party scripts.

    Sessions remember the kind of browser you use, so you can see where you're signed in. Moderators may keep a record of moderation actions with their reasons.

    While you are signed in, the board keeps the last page you opened and when. Everyone, visitors who aren't signed in included, can see on the board index and the Who is online page that you are here, by name, when you were last active and what kind of page you are on, such as the search. Which forum or topic it is, only people who may read it can see. You can hide this in your account settings: you are then only counted as a hidden member, but administrators still see it, and your profile still shows your last visit. The last page you opened is forgotten soon after you leave. Visitors who aren't signed in are only counted: the board keeps a scrambled form of their network address, which can't be turned back without the board's secret key, and deletes it within the hour.

    The administrators can send an e-mail to all members or a group. Every such message has a link to unsubscribe, and you can switch them off in your account settings. The board keeps your choice, and a note that a message is on its way to you only until it is delivered or given up, never a list of who got it.

    You can download everything about you and delete your account in your account settings. Deleting it erases your profile, e-mail address, password, private messages and settings; your posts stay under "Deleted user" unless this board removes them.
register-privacy = What we store about you, and why:

password-error-package-min-length = This password is shorter than the board’s minimum length.
password-error-letters-and-numbers = Use at least one letter and one number.
password-error-policy-unavailable = The board couldn’t check your new password. Try again later.
account-email-title = Change e-mail address
account-email-help = Your current address stays active until you confirm the new one.
account-email-new = New e-mail address
account-email-send = Send confirmation link
account-email-sent = We sent a confirmation link to your new address.
account-email-confirm = Confirm e-mail change
account-email-confirm-text = Change your account e-mail address to { $email }?
account-email-changed = Your e-mail address was changed.
email-error-throttled = Too many requests. Try again later.
mail-change-email-subject = Confirm your e-mail change on { $board }
mail-change-email-body =
    Hello { $name },

    Open this link and sign in to confirm your new e-mail address:

    { $link }

    If you did not request this change, you can ignore this message.

admin-trash-destination = Trash destination
admin-trash-disabled = No trash destination
admin-forums-error-trash-destination = Choose a different forum for the trash destination.
admin-trash-view = Trashed topics
admin-trash-restored = Topic restored.
admin-trash-restore-error = The topic could not be restored.
admin-trash-empty = This forum has no trashed topics.
admin-trash-restore-to = Restore “{ $title }” to
admin-trash-pick-forum = Choose a forum
admin-trash-restore = Restore topic

# Forum pruning (#145)
admin-prune = Pruning
admin-prune-help = Removes topics nobody has replied to for a number of days. Stickies, announcements and topics with a poll stay. Sub-forums have their own settings. A pruned topic goes the way a moderator's deletion does: it is hidden from everyone, and stays in the database.
admin-prune-auto = Automatic pruning
admin-prune-enabled = Prune this forum automatically
admin-prune-days = Days without a reply
admin-prune-every = Check every (days)
admin-prune-next = Next run: { $date }
admin-prune-off = Automatic pruning is off.
admin-prune-badge = { $count ->
    [one] pruned after { $count } day
   *[other] pruned after { $count } days
}
admin-prune-now = Prune now
admin-prune-preview = Show what would go
admin-prune-list = { $count ->
    [one] No reply for { $count } day
   *[other] No reply for { $count } days
}
admin-prune-found = Would go: { $topics } with { $posts }.
admin-prune-none = No topics are that old.
admin-prune-to-deleted = They will be deleted. The board has no button to bring them back.
admin-prune-to-forum = They will be moved out of sight to “{ $forum }”.
admin-prune-confirm = Yes, remove these topics
admin-prune-submit = Prune
admin-prune-started = Pruning has started. Reload the page to see how many topics are left.
admin-prune-left = { $count ->
    [one] { $count } topic left.
   *[other] { $count } topics left.
}
admin-prune-hidden = You can't read this forum, so its titles aren't shown.
admin-prune-error-days = Enter a whole number from 1 to 36,500.
admin-prune-error-expired = This list is out of date. Check it again, then confirm.
admin-prune-error-confirm = Tick the box to confirm.
admin-prune-error-destination = Where these topics go has changed since you saw the list. Check it below, then confirm again.
admin-prune-error-not-found = This forum is gone.
admin-prune-stopped = Pruning stops: where these topics go has changed since you confirmed. Check it below, then confirm again.

ip-logging-title = IP history
ip-logging-address = IP address
ip-logging-event = Event
ip-logging-time = Time (UTC)
ip-logging-kind-sign-in = Sign-in
ip-logging-kind-post = Post
ip-logging-kind-legacy = Imported record
ip-logging-empty = No recent IP records.
ip-logging-purpose = When IP logging is enabled, the board records IP addresses for member sign-ins and posts to support moderation. Recorded and imported addresses expire after { $days } days and are visible to authorized administrators.

## The board's own profile fields (#150)
profile-field-from = From
profile-field-website = Website
profile-field-age = age { $age }
field-staff-only = Only the board's staff can change this.
field-date-day = Day
field-date-month = Month
field-date-year = Year (optional)
field-date-show-day = Show the day and month (your birthday)
field-date-show-year = Show the year (your age)
field-error-required = Fill this in.
field-error-invalid = This isn't a valid value.
field-error-short = Use at least { $min } characters.
field-error-long = Use at most { $max } characters.
field-error-small = Enter { $min } or more.
field-error-large = Enter { $max } or less.
field-error-date = Choose a day and a month that exist; the year, if you give it, has four digits.
admin-fields-intro = Every profile field but the username. Members fill them in on their profile; you decide who sees each and where it shows.
admin-fields-none = There are no profile fields.
admin-field-title = Name
admin-field-translated-hint = A ready-made field: readers see its name in their own language. Change the name to show the same one to everyone.
admin-field-type = Type
admin-field-type-hint = The type can't be changed later, since members' values depend on it.
admin-field-type-text = Text
admin-field-type-textarea = Longer text
admin-field-type-link = Link
admin-field-type-number = Number
admin-field-type-select = Choice from a list
admin-field-type-date = Date
admin-field-help = Help shown under the input
admin-field-options = Choices
admin-field-options-hint = For a choice from a list: one per line.
admin-field-min = Minimum
admin-field-max = Maximum
admin-field-limits-hint = For text, the length; for a number, the value. Leave empty for no limit.
admin-field-visibility = Who sees it (besides the member and admins)
admin-field-visibility-everyone = Everyone, guests included
admin-field-visibility-members = Signed-in members
admin-field-visibility-staff = Moderators and admins
admin-field-visibility-self = No one else
admin-field-editable = Who can change it
admin-field-editable-member = The member
admin-field-editable-staff = Admins only
admin-field-placements = Where it shows
admin-field-placement-profile = The profile
admin-field-placement-author = The post author card
admin-field-placement-above = Above each post
admin-field-placement-below = Below each post
admin-field-placement-memberlist = A column of the member list
admin-field-edit = Edit
admin-field-create = New profile field
admin-field-move-up = Move up
admin-field-move-down = Move down
admin-field-move-up-named = Move up: { $field }
admin-field-move-down-named = Move down: { $field }
admin-field-delete = Delete
admin-field-delete-named = Delete the field { $field }
admin-field-delete-confirm = Delete every member's value too. This can't be undone.
admin-field-error-title = Give the field a name of at most 50 characters.
admin-field-error-help = The help text is at most 200 characters.
admin-field-error-type = Choose a type.
admin-field-error-options = Give between 1 and 50 choices, one per line, each at most 100 characters.
admin-field-error-limits = Check the limits: whole numbers, the minimum no larger than the maximum, and text at most 2000 characters.
admin-field-error-invalid = Check the form.
admin-field-error-missing = That field no longer exists.
admin-field-error-confirm = Tick the box to confirm.
field-required = (required)
fields-reminder = { $count ->
    [one] The board asks every member for this: { $fields }.
   *[other] The board asks every member for these: { $fields }.
}
fields-reminder-link = Fill in your profile
admin-field-required = Required
admin-field-required-hint = Asked for at registration, and of members who haven't filled it in, on every page until they do. Only for a field members change.
admin-field-required-short = required
admin-field-error-required = A required field must be one members change themselves.

## Extensions (#186)
admin-extension-kind = Kind
admin-extension-source = Source
admin-extension-status = Status
admin-extension-kind-package = Package
admin-extension-kind-theme = Theme
admin-extension-built-in = Built in
admin-extension-on = Enabled
admin-extension-off = Disabled
admin-extension-enable = Enable
admin-extension-disable = Disable
admin-extension-switch-error = This extension could not be changed.
admin-extension-files-changed = This extension was not enabled: its files are not the ones the page showed you. Check the list below, then enable it again.
admin-extension-disk = Data volume
admin-extension-invalid = Can't be enabled: { $reason }
admin-extension-problem = Can't be used: { $reason }
admin-extension-problem-reserved = another extension already has the ID { $detail }
admin-extension-problem-duplicate = there is both a directory and a .pmext file with this ID
admin-extension-problem-unreadable = a file is missing, too large or unreadable ({ $detail })
admin-extension-problem-malformed = { $detail } isn't valid JSON
admin-extension-problem-manifest = the manifest is invalid ({ $detail })
admin-extension-problem-kind = this kind of extension can't be loaded from disk yet ({ $detail })
admin-extension-problem-engine = it needs extension API version { $detail }
admin-extension-problem-tokens = the theme's tokens are invalid ({ $detail })
admin-extension-problem-contrast = the colours don't have enough contrast ({ $detail })
admin-extension-problem-css = the CSS uses something themes may not use ({ $detail })
admin-extension-missing = Enabled, but its files are missing on this server
admin-extension-changed = Enabled for other files than the ones on this server
admin-extension-unusable = Enabled, but it can't be used
admin-extension-enable-changed = Enable these files
theme-unavailable = Unavailable (using Classic)

## FAQ and BBCode guide (#148, ADR 0029)
nav-faq = FAQ
faq-title = Frequently asked questions
faq-intro = How the board works. For formatting posts, see the
faq-questions = Questions
faq-back-to-top = Back to top
faq-empty = There are no questions here yet.
faq-edit-link = Edit the FAQ
faq-account-question = Do I need an account?
faq-account-answer = Guests can read the forums the board opens to them. To post, reply, send private messages or watch topics, register: the board asks for a username, an e-mail address and a password, and for you to accept its rules. Some boards ask for a few more profile fields, or for you to confirm your e-mail address before you can sign in.
faq-password-question = I can't sign in. What now?
faq-password-answer = Passwords are case-sensitive, so check that Caps Lock is off. If you've forgotten yours, follow [i]Forgot your password?[/i] on the sign-in page, and the board e-mails you a link to set a new one. If the board asked you to confirm your e-mail address, open the link in that e-mail first. If your account has been deactivated, ask the board's administrators.
faq-profile-question = How do I change my profile, avatar or signature?
faq-profile-answer = Open your account page: the link with your name at the top of every page. There you change your profile, your avatar, the signature shown under your posts, your e-mail address and your password.
faq-time-question = The times on the board are wrong.
faq-time-answer = Times are shown in your own time zone. Set it, with your language and date format, under [i]Time and language[/i] on your account page. Guests see the board's time zone.
faq-formatting-question = How do I format my posts?
faq-formatting-answer = Posts use BBCode: tags in square brackets around your text, for bold, quotes, links, lists and more. The BBCode guide shows every tag with an example. Smilies such as :-) turn into pictures. [i]Preview[/i] shows a post as it will look before you send it.
faq-editing-question = Can I edit or delete my posts?
faq-editing-answer = Use [i]Edit[/i] on your own post. An edited post says so, and its earlier versions stay in the post's history. Whether you can delete a post yourself depends on the board's permissions; moderators still see deleted posts.
faq-notifications-question = How do I hear about replies?
faq-notifications-answer = Use [i]Watch this topic[/i] on a topic. Under [i]Notifications[/i] on your account page, choose whether replies reach you by e-mail right away, once a day in one digest, or never. You also get an e-mail when someone mentions you with @ and your name, unless you switch that off there. Topics with posts you haven't read are marked as new.
faq-messages-question = How do private messages work?
faq-messages-answer = [i]Messages[/i] at the top of the page is your inbox, with the number of unread messages next to it. Write to a member from their profile or from your inbox. The board sets how many messages an inbox holds.
faq-ranks-question = What is the title under my name?
faq-ranks-answer = It's your rank. Most ranks come with the number of posts you've written; the administrators can also give a special rank to a member.
faq-privacy-question = What does the board keep about me?
faq-privacy-answer = The [i]Privacy[/i] page, linked at the bottom of every page, says what the board stores and why. Under [i]Your data[/i] on your account page you can download everything the board holds about you, or delete your account.

bbcode-guide-title = BBCode guide
bbcode-guide-intro = Every tag you can use in posts, private messages and signatures, with what it looks like. Tags go in square brackets around your text.
bbcode-guide-you-type = You type
bbcode-guide-you-get = You get
bbcode-guide-sample = Sample text
bbcode-guide-generic = The { $tag } tag.
bbcode-guide-mentions = Mentions
bbcode-guide-mentions-text = Write @name in a post to mention a member, or @"two words" if the name has a space. The name links to their profile. When you post, they get an e-mail about it, if they can read the topic and want to know. Names in quotes and hidden text don't send one.
bbcode-guide-b = Bold text.
bbcode-guide-b-sample = bold text
bbcode-guide-i = Italic text.
bbcode-guide-i-sample = italic text
bbcode-guide-u = Underlined text.
bbcode-guide-u-sample = underlined text
bbcode-guide-color = Coloured text: a colour name or a #rrggbb code. The theme picks the shade that stays readable.
bbcode-guide-color-sample = dark red text
bbcode-guide-size = Text size, from small (up to 7) to very large (20 and up).
bbcode-guide-size-sample = larger text
bbcode-guide-url = A link. On its own, [url]https://…[/url] shows the address itself.
bbcode-guide-url-sample = the phpBB website
bbcode-guide-email = An e-mail address people can click.
bbcode-guide-img = An image from a web address.
bbcode-guide-code = Code or anything else whose spacing and characters must stay as typed. BBCode inside it isn't applied.
bbcode-guide-code-sample = if (posts > 100) rank = "Veteran";
bbcode-guide-quote = A quote, with the name of whoever said it, or without: [quote]…[/quote].
bbcode-guide-quote-sample = I'll bring the cake.
bbcode-guide-list = A list. Each item starts with [*]; [list=1] numbers it, [list=a] letters it.
bbcode-guide-list-sample = Amiga 500; Commodore 64; ZX Spectrum
bbcode-guide-center = Centred text.
bbcode-guide-center-sample = centred text
bbcode-guide-fade = Text that fades in and out. Still for readers who ask for less motion.
bbcode-guide-fade-sample = fading text
bbcode-guide-glow = Glowing text.
bbcode-guide-glow-sample = glowing text
bbcode-guide-shadow = Text with a shadow.
bbcode-guide-shadow-sample = shadowed text
bbcode-guide-scroll = Text that scrolls across, like a marquee. Still for readers who ask for less motion.
bbcode-guide-scroll-sample = scrolling text
bbcode-guide-hide = Content only members who have replied to the topic see. Elsewhere, such as here, it stays hidden.
bbcode-guide-hide-sample = the answer to the riddle
bbcode-guide-you = The name of whoever is reading.
bbcode-guide-you-sample = Hello,
posting-bbcode-guide = BBCode guide (opens in a new tab)

admin-faq = FAQ
admin-faq-intro = The questions and answers on the board's FAQ page. Built-in ones are shown in each reader's language until you change them.
admin-faq-view = View the FAQ
admin-faq-question = Question
admin-faq-answer = Answer
admin-faq-answer-hint = BBCode works here as in posts.
admin-faq-built-in = built in
admin-faq-translated-hint = Each reader sees this in their own language. Once you change it, everyone sees your text.
admin-faq-edit = Edit
admin-faq-move-up = Move up
admin-faq-move-down = Move down
admin-faq-move-up-named = Move up: { $question }
admin-faq-move-down-named = Move down: { $question }
admin-faq-delete = Delete
admin-faq-delete-named = Delete: { $question }
admin-faq-create = Add a question
admin-faq-restore = Restore the built-in FAQ
admin-faq-restore-hint = Replaces every question, including the ones you wrote, with the built-in list in each reader's language.
admin-faq-restore-confirm = Yes, replace the FAQ with the built-in list
admin-faq-restore-submit = Restore
admin-faq-error-question = Write a question, up to 200 characters.
admin-faq-error-answer = Write an answer, up to 10,000 characters.
admin-faq-error-full = The FAQ holds up to 100 questions. Delete one to add another.
admin-faq-error-missing = This question no longer exists. Reload the page.
admin-faq-error-confirm = Tick the box to confirm.

# The word censor (#138).
admin-censor = Word censor
admin-censor-intro = Words to replace wherever members' text is shown: topic titles, posts, polls, signatures, private messages and e-mails. The text itself is kept as written, so deleting a word here brings it back.
admin-censor-word = Word
admin-censor-word-hint = Whole words only, in upper or lower case. * stands for any letters or digits: "spam*" also covers "spammer". A phrase works too.
admin-censor-replacement = Replacement
admin-censor-create = Add a word
admin-censor-edit = Edit
admin-censor-delete = Delete
admin-censor-delete-named = Delete: { $word }
admin-censor-empty = No words are censored.
admin-censor-error-word = Write a word with at least one letter or digit, up to 100 characters.
admin-censor-error-replacement = Write a replacement, up to 100 characters.
admin-censor-error-duplicate = This word is already on the list.
admin-censor-error-full = The list holds up to 1,000 words. Delete one to add another.
admin-censor-error-missing = This word is no longer on the list. Reload the page.

## Jump to forum (#147)
jumpbox-label = Jump to
jumpbox-go = Go

## Package settings (#126)
admin-package-settings = Settings: { $name }
admin-package-settings-back = Back to the extensions
admin-package-settings-kept = Enable it to change its settings; they are kept while it is off.
admin-invalid-number = Enter a number from { $min } to { $max }.
setting-unread-days = Days a post can count as unread
setting-unread-days-help = Older posts count as read for everyone.
setting-edit-policy-windowMinutes = Minutes in which members can edit or delete their own posts
setting-edit-policy-windowMinutes-help = 0: no limit. Moderators can always do it.
setting-edit-policy-protectAdminPosts = Only administrators can edit or delete administrators' posts
setting-revisions-keepDays = Days to keep earlier versions of posts
setting-revisions-keepDays-help = 0: keep them for good. With any other number, older versions are deleted and can't be brought back.
setting-revisions-authorsSee = Members can see the earlier versions of their own posts
setting-revisions-authorsSee-help = Moderators always can.
setting-login-security-auth-maxFailures = Failed sign-ins before a pause
setting-login-security-auth-maxFailures-help = Counted for each name and IP address together. 0: no pause from this package; the board's own limits still apply.
setting-login-security-auth-blockMinutes = Length of the pause, in minutes
setting-login-security-auth-blockMinutes-help = 0: no pause from this package; the board's own limits still apply.
setting-login-security-auth-minPasswordLength = Shortest password allowed, in characters
setting-login-security-auth-minPasswordLength-help = Applies to new passwords. Members keep the ones they have.
setting-login-security-auth-requireLettersAndNumbers = New passwords need both letters and numbers
setting-login-security-auth-bindSessionIp = Sign members out when their IP address changes
setting-login-security-auth-bindSessionIp-help = Phones change address often, so members who use one will have to sign in again and again.

## Smilies (#139)
smilies-title = Smilies
smilies-intro = Type a code in a post, a signature or a private message, and the picture is shown in its place. A code needs a space before and after it, or the start or end of the text.
smilies-more = More smilies
smilies-image = Image
smilies-codes = Codes
smilies-description = Description
smilies-none = This board has no smilies.
smiley-smile = Smile
smiley-wink = Wink
smiley-grin = Grin
smiley-sad = Sad
smiley-lol = Laughing
smiley-cool = Cool
smiley-razz = Tongue out
smiley-surprised = Surprised
smiley-shock = Shocked
smiley-confused = Confused
smiley-mad = Angry
smiley-oops = Embarrassed
smiley-cry = Crying
smiley-evil = Evil
smiley-twisted = Twisted
smiley-roll = Rolling eyes
smiley-neutral = Neutral
smiley-mrgreen = Mr. Green
smiley-exclaim = Exclamation mark
smiley-question = Question mark
smiley-idea = Idea
smiley-arrow = Arrow
admin-smilies = Smilies
admin-smilies-intro = Codes that turn into pictures in posts, signatures and private messages. The first 20 pictures are shown next to the message box, in this order.
admin-smilies-code = Code
admin-smilies-code-hint = What members type, such as :beer:. Several codes may have the same image.
admin-smilies-description-hint = What the picture shows, such as "Cheers". Screen readers read it out instead of the picture.
admin-smilies-new-image = New image (empty: keep the current one)
admin-smilies-image-hint = PNG, GIF, JPEG or WebP, up to 128 KB and 200 × 200 pixels.
admin-smilies-place = Place in the list
admin-smilies-edit = Edit
admin-smilies-edit-named = Edit: { $code }
admin-smilies-move-up-named = Move up: { $code }
admin-smilies-move-down-named = Move down: { $code }
admin-smilies-delete = Delete
admin-smilies-delete-named = Delete: { $code }
admin-smilies-create = Add a smiley
admin-smilies-built-in = Built-in smilies
admin-smilies-built-in-hint = { $count ->
    [one] Adds 1 smiley that comes with Postmodem and isn't on the list.
   *[other] Adds { $count } smilies that come with Postmodem and aren't on the list.
}
admin-smilies-built-in-submit = Add the built-in smilies
admin-smilies-import = Import a pack
admin-smilies-import-files = ZIP file, or the .pak file and its images
admin-smilies-import-hint = A phpBB2 smiley pack, up to 512 KB at a time. Import a larger one in parts: the .pak file with some of the images each time. Images without a .pak file get their names as codes, so beer.gif becomes :beer:.
admin-smilies-import-replace = Replace smilies that have the same code
admin-smilies-import-submit = Import
admin-smilies-imported = Added: { $added }. Replaced: { $replaced }. Already on the list and kept: { $kept }.
admin-smilies-import-without-image = { $count ->
    [one] 1 image is missing or can't be used, so its smilies were skipped: { $names }
   *[other] { $count } images are missing or can't be used, so their smilies were skipped, among them: { $names }
}
admin-smilies-import-unreadable = { $count ->
    [one] 1 line or code couldn't be read.
   *[other] { $count } lines or codes couldn't be read.
}
admin-smilies-export = Export
admin-smilies-export-hint = A ZIP file with smilies.pak and the images, for another Postmodem or phpBB2 board.
admin-smilies-export-submit = Download smilies.zip
admin-smilies-delete-all = Delete all smilies
admin-smilies-delete-all-hint = Posts show the codes as text again. Export the smilies first if you may want them back.
admin-smilies-delete-all-confirm = Yes, delete every smiley
admin-smilies-error-code = Write a code of up to 50 characters, without "=+:".
admin-smilies-error-duplicate = Another smiley has this code.
admin-smilies-error-place = Write a place that is on the list.
admin-smilies-error-full = The list holds up to 1,000 smilies. Delete one to add another.
admin-smilies-error-missing = This smiley is no longer on the list. Reload the page.
admin-smilies-error-confirm = Tick the box to delete every smiley.
admin-smilies-error-image-empty = Choose an image.
admin-smilies-error-image-large = The image is larger than 128 KB.
admin-smilies-error-image-type = The image must be a PNG, GIF, JPEG or WebP file.
admin-smilies-error-image-dimensions = The image is larger than 200 × 200 pixels.
admin-smilies-error-empty = Choose a ZIP file, a .pak file or images.
admin-smilies-error-pack-large = The pack is too large: up to 8 MB unpacked, with images up to 128 KB each.
admin-smilies-error-pack-unreadable = The ZIP file couldn't be read.
admin-smilies-error-pack-several = There is more than one .pak file. Import them one at a time.

nav-groups = Groups
groups-title = Groups
groups-none = There are no groups to show.
groups-name = Group
groups-kind = Type
groups-you = You
groups-members = Members
groups-moderators = Group moderators
groups-kind-open = Open group: anyone signed in can join.
groups-kind-closed = Closed group: ask to join, and a group moderator answers.
groups-kind-hidden = Hidden group: only its members and administrators see it.
groups-status-member = member
groups-status-moderator = moderator
groups-status-pending = waiting for an answer
groups-waiting = { $count ->
    [one] { $count } request to answer
   *[other] { $count } requests to answer
}
groups-mine-member = You are a member of this group.
groups-mine-moderator = You are a moderator of this group.
groups-mine-pending = You asked to join. A group moderator will answer.
groups-join = Join the group
groups-request = Ask to join
groups-leave = Leave the group
groups-withdraw = Withdraw the request
groups-sign-in = Sign in to join
groups-requests = Requests to join
groups-no-requests = No requests.
groups-more-requests = { $count ->
    [one] { $count } more request, shown once these are answered.
   *[other] { $count } more requests, shown once these are answered.
}
groups-accept = Accept
groups-accept-name = Accept { $name }
groups-refuse = Refuse
groups-refuse-name = Refuse { $name }
groups-remove = Remove
groups-remove-name = Remove { $name } from the group
groups-no-moderators = No moderators.
groups-no-members = No members.
groups-add = Add a member (username)
groups-add-button = Add
groups-done-joined = You have joined the group.
groups-done-requested = Your request has been sent.
groups-done-left = You have left the group.
groups-done-withdrawn = Your request has been withdrawn.
groups-done-accepted = { $name } is now a member.
groups-done-refused = The request from { $name } was refused.
groups-done-added = { $name } is now a member.
groups-done-removed = { $name } is no longer in the group.
groups-error-forbidden = You can't do that in this group.
groups-error-already = Already a member, or already waiting for an answer.
groups-error-not-member = That membership or request is no longer there.
groups-error-user = There's no active member with that name.
groups-error-last-admin = The board would be left without an administrator.
mail-group-request-subject = { $member } asks to join "{ $group }"
mail-group-request-body =
    Hello { $name },

    { $member } asks to join the group "{ $group }" on { $board }.

    Accept or refuse: { $link }
mail-group-accepted-subject = You are now in the group "{ $group }"
mail-group-accepted-body =
    Hello { $name },

    Your request to join the group "{ $group }" on { $board } was accepted.

    The group: { $link }
mail-group-refused-subject = Your request to join "{ $group }"
mail-group-refused-body =
    Hello { $name },

    Your request to join the group "{ $group }" on { $board } was refused.

    The group: { $link }
mail-group-added-subject = You are now in the group "{ $group }"
mail-group-added-body =
    Hello { $name },

    You were added to the group "{ $group }" on { $board }.

    The group: { $link }
admin-group-page = The group's page: members and requests
admin-groups-kinds = Anyone signed in can join an open group, and gets whatever the group has access to. For a closed one they ask, and a group moderator answers. A hidden group is seen only by its members and administrators.
admin-groups-error-last-admin = The board would be left without an administrator.

# Mass e-mail (#146)
admin-mail = Mass e-mail
admin-mail-help = Sends an e-mail to all members or to one group. It goes to each member separately, at most { $rate } a minute; nobody sees anyone else's address. First you see how it looks and how many people get it.
admin-mail-logged = E-mail isn't being delivered: this board writes it to the log. A mass e-mail would go through all the steps, but reach nobody. Set POSTMODEM_MAIL_URL to an smtp:// address to deliver it.
admin-mail-one-at-a-time = An e-mail is being sent now. You can write the next one, but it can't start before this one has ended.
admin-mail-write = Write an e-mail
admin-mail-to = To
admin-mail-everyone = All members
admin-mail-group = Group: { $group }
admin-mail-group-gone = A group that no longer exists
admin-mail-subject = Subject
admin-mail-body = Message
admin-mail-body-help = Plain text, up to 20,000 characters. The board adds a greeting, who sent it, and a link to unsubscribe, in each member's language.
admin-mail-preview = Preview
admin-mail-check = Check before sending
admin-mail-to-everyone = To all members.
admin-mail-to-group = To the group "{ $group }".
admin-mail-people = { $count ->
    [one] { $count } recipient
   *[other] { $count } recipients
}
admin-mail-who = Not counted: accounts that aren't active or have no usable address, banned members, and members who switched these e-mails off. Whoever does so before their message goes out won't get it either.
admin-mail-test = Send a test to me
admin-mail-tested = The test is on its way to your own address.
admin-mail-edit = Change it
admin-mail-confirm-title = Send it
admin-mail-confirm = Yes, send this e-mail to { $people }
admin-mail-password = Your password
admin-mail-send = Send now
admin-mail-error-subject-missing = Enter a subject.
admin-mail-error-subject-long = The subject can have at most 100 characters.
admin-mail-error-body-missing = Enter a message.
admin-mail-error-body-long = The message can have at most 20,000 characters.
admin-mail-error-group = Choose who gets it.
admin-mail-error-nobody = Nobody would get this e-mail: there is no active member with an address who wants such e-mails.
admin-mail-error-count = The number of recipients has changed. Nothing was sent. Check it and confirm again.
admin-mail-error-running = Another e-mail is being sent. Wait until it has ended, or stop it.
admin-mail-error-no-address = Your account has no e-mail address to send a test to.
admin-mail-error-test-limit = You have sent several tests. Wait a few minutes before the next one.
admin-mail-error-confirm = Tick the box to confirm.
admin-mail-error-password = Wrong password. Nothing was sent.
admin-mail-error-throttled = Too many wrong passwords. Try again in { $seconds } s.
admin-mail-sent-title = Sent e-mails
admin-mail-none = No mass e-mail has been sent yet.
admin-mail-status-sending = Being sent
admin-mail-status-stopped = Stopped
admin-mail-status-done = Finished
admin-mail-stopped-admin = by an administrator.
admin-mail-stopped-sender = because the administrator who started it may no longer send mass e-mail.
admin-mail-stopped-group = because the group was deleted.
admin-mail-stopped-late = because the board was down for hours or restored from a backup. Going on could have sent it to people twice.
admin-mail-stopped-refused = because the mail server refused message after message. See the board's log.
admin-mail-stopped-unreachable = because the mail server couldn't be used for about a day.
admin-mail-paused = The mail server can't be used right now. The board tries again by itself.
admin-mail-progress = Sent: { $sent } of { $people }.
admin-mail-failed = Not delivered: { $count }.
admin-mail-unclear = Unclear, because the connection broke: { $count }. They aren't tried again, so that nobody gets it twice.
admin-mail-reload = Reload the page to see how far it is.
admin-mail-stop = Stop sending
admin-mail-stop-help = This can't be undone: the remaining members won't get it.
setting-core-email-massPerMinute = Mass e-mail: messages a minute, at most (1–300)
pref-core-boardMail = E-mails from the administrators to many members (such as board news)
mail-mass-subject = [{ $board }] { $subject }
mail-mass-body =
    Hello { $name },

    The administrators of { $board } sent this message to its members.

    -----
    { $message }
    -----

    If you don't want such e-mails any more, unsubscribe here, without signing in: { $unsubscribe }
unsubscribe-title = Unsubscribe
unsubscribe-text = Do you no longer want the e-mails that the administrators of { $board } send to many members? Confirmations, password resets and the notifications you chose will still arrive.
unsubscribe-submit = Unsubscribe
unsubscribe-done = Done. You won't get such e-mails from { $board } any more.
unsubscribe-again = You can switch them on again on your account page:
unsubscribe-invalid = This link isn't complete or isn't from this board. Copy the whole address from the e-mail, or switch these e-mails off on your account page.
