# Security policy

## Reporting a vulnerability

Please report security problems privately through
[GitHub's private vulnerability reporting](https://github.com/c0ldplasma/coldtv/security/advisories/new),
not in a public issue. Include what an attacker could do, the steps to reproduce it, and the version (on Samsung TVs shown
in the settings).

You'll get an answer within a week.

## Scope

ColdTV runs on your TV and talks to Twitch, the emote services, recent-messages.robotty.de and, on Samsung TVs, the
address it gets its updates from. In scope are problems in the app and in the relay at that address, for example a way to
read or leak your Twitch login, to make the relay reach other servers, or a message or emote that makes the app do
something it shouldn't. Problems in Twitch or the other services themselves have to be reported to them.
