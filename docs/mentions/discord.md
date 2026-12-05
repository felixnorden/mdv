---
mention:
  provider: discord
---

# Discord mentions

mdv can replace Discord identity tokens with names and formatted timestamps.
The feature is opt-in per document and runs only in `preview`. `render` and
`export` never contact Discord.

This page covers the bot token, the front matter profile, the Discord
permissions, and the commands used for troubleshooting.

## What expands

A profile claims only these token shapes:

| Token                         | Shows                                                       | Network |
| ----------------------------- | ----------------------------------------------------------- | ------- |
| `<@123456789012345678>`       | The user's global name, else the username                   | yes     |
| `<@!123456789012345678>`      | The same user, in the legacy spelling                       | yes     |
| `<#123456789012345678>`       | The channel name                                            | yes     |
| `<@&123456789012345678>`      | The role name from the profile's guild (needs `scope`)      | yes     |
| `<:name:123456789012345678>`  | `:name:` for a custom emoji                                 | no      |
| `<a:name:123456789012345678>` | `:name:` for an animated custom emoji                       | no      |
| `<t:1700000000:f>`            | A formatted timestamp; the style may be omitted (means `f`) | no      |

The timestamp styles are `t`, `T`, `d`, `D`, `f`, `F`, and `R`. Emoji and
timestamp tokens are answered from the token itself, so they need neither a
token nor a `scope`. They still need a valid profile because the profile
decides which bytes are claimed.

Without a `mention` profile, mdv claims nothing. Every document renders exactly
as it did before the feature.

## 1. Create the Discord bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications)
   and create an application.
2. Open **Bot**, add a bot, reset its token, and copy the token. This is the
   value for `DISCORD_TOKEN`.
3. Invite the bot to the guild whose ids the document uses. Use **OAuth2** →
   **URL Generator**:
   - Scope: `bot`
   - Bot permissions: **View Channels**
   - `applications.commands` is not needed.
4. Copy the guild id. With Discord's Developer Mode on, right-click the server
   and choose **Copy Server ID**.

mdv does not need privileged intents. It does not connect to the gateway and
does not read message content. It makes three REST calls:

| Purpose          | Request                     |
| ---------------- | --------------------------- |
| User or bot name | `GET /users/{id}`           |
| Channel name     | `GET /channels/{id}`        |
| Guild role names | `GET /guilds/{scope}/roles` |

The bot must be a member of the guild for the channel and role calls. The
channel must be one the bot can view. The role call reads the guild's role
list; mdv never creates, edits, or assigns roles.

## 2. Set `DISCORD_TOKEN`

Use a **bot token**, not a user token. Put the bare token in the environment;
do not add the `Bot ` prefix, because mdv adds it to the request header.

The token must be in the environment of the process that starts the preview
server. Neovim and Vim start that process as a child job, so the job inherits
the editor's environment. Set the variable before starting the editor:

```sh
export DISCORD_TOKEN="your-bot-token"
nvim notes.md
```

```fish
set -x DISCORD_TOKEN "your-bot-token"
nvim notes.md
```

```powershell
$env:DISCORD_TOKEN = "your-bot-token"
nvim notes.md
```

On Windows, set a persistent user variable with `setx DISCORD_TOKEN "..."`,
then open a new terminal. Environment changes made after the preview starts do
not reach the running server.

Do not put the token in front matter, a document, or the repository. The page
never receives it.

## 3. Declare the profile

Add one profile to the document's front matter:

```yaml
---
mention:
  provider: discord
---
```

This is enough for user, channel, emoji, and timestamp tokens. Add `scope`
when the document mentions role names:

```yaml
---
mention:
  provider: discord
  scope: "123456789012345678"
---
```

The value may also be a one-element list holding the same object. The provider
name is lowercase. `scope` is a quoted string so YAML does not treat the large
number as an integer.

A document can declare only one profile.

## What `scope` means

`mention.scope` is a **Discord guild id**, not an OAuth2 scope.

It selects the guild whose role list is fetched. Role tokens are resolved
against that one guild map, so a role from another guild cannot resolve unless
the document uses that guild's id. User and channel requests use their own ids
and do not read the scope.

`scope` is optional. User, channel, emoji, and timestamp tokens never read it.
In `preview`, role tokens do: without a scope a role stays literal and reports
`the mention profile has no scope for role lookups`. `render` and `export`
report `offline_export` instead, like every identity on those surfaces.

The value is 17–20 decimal digits. A present but malformed scope claims no
tokens and reports a document-level `invalid_profile` diagnostic.

## OAuth2 scopes and permissions

The word "scope" has two different meanings in this setup:

| Place           | Meaning                           |
| --------------- | --------------------------------- |
| Bot invite URL  | OAuth2 scope `bot`                |
| `mention.scope` | Guild id used for the role lookup |

The minimum invite is `scope=bot` with **View Channels**. No user OAuth2 scopes
are used: mdv does not request `identify`, `email`, `guilds`, or
`messages.read`. A bot token is not a user access token.

No privileged intents are required. No `Manage Roles` permission is required
to read the role list. If channel names are all that matter, **View Channels**
is the only permission the bot needs.

## 4. Preview

Set the token and add the profile, then run `:MarkdownPreview` as usual. The
first render is fast and leaves unresolved identities as the author wrote
them. A second pass resolves the deduplicated batch and patches the page.

Only ids leave the machine:

- User and channel ids for their lookup calls.
- The role ids, plus the guild `scope` id for the role-list call.
- No document text, no message content, and no gateway connection.

Lookups share one 1.5-second budget and at most eight requests run at once.
Results are cached. A failed or slow lookup leaves the token in place and
raises a diagnostic; it never fails the render.

`render` and `export` use the offline tier. They answer emoji and timestamps
and never send identity ids, so their unresolved identities report
`offline_export`.

## Troubleshooting

Set `MDV_DEBUG_MENTIONS=1` in the editor's environment before starting the
preview to print each request URL, status, timing, and a short response excerpt
to standard error. The token is redacted. A one-time line also reports the
first time a document sends ids to `discord.com`.

Common reasons:

| Reason                                              | Meaning and fix                                                       |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| `DISCORD_TOKEN is not set`                          | Set the token before starting the editor, then restart the preview.   |
| `DISCORD_TOKEN was rejected`                        | The token is wrong, revoked, or a user token. Reset the bot token.    |
| `the provider did not answer`                       | Check the id, the bot's guild membership, and the channel visibility. |
| `the mention profile has no scope for role lookups` | Add `mention.scope` with the guild id to expand role names.           |
| `the provider rate-limited the request`             | Wait for Discord's retry window, then preview again.                  |
| `this surface renders offline`                      | Expected in `render` and `export`; use `preview` for lookups.         |

The page's issues card and hover tooltip show the same reasons. The editor
prints one diagnostics frame per reason set. `preview.diagnostics` controls
that verbosity: `off`, `summary`, or `full`; the default is `summary`.
