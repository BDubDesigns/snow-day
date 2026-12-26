---
name: add-action-item
description: Put anything that waits on Brandon (a build to play, a PR to try or merge, a decision only he can make, an account, key, payment or dashboard setting) on his Action items list in Notion. Use it the moment something starts to wait on him, before you report it.
---

# Add an action item

Brandon's Action items database in Notion is his one to-do list. A check reads it every hour and
nags him until each item is done, so anything that waits on him must land there, or it gets lost
in the chat.

## What counts

Only Brandon can do it, and it's waiting on him now:

- **Review:** a build or preview to play, or a PR to try, review or say merge on
- **Decide:** a decision the work waits on (a design call, a yes or no, a pick between options)
- **Do:** a job outside the code: making an account, adding a key, token or secret, paying for
  something, changing a setting in a dashboard (Cloudflare, Coolify, the Play Console, GitHub
  settings)

Don't add optional ideas, offers of more work, a question that only clears up what he just asked
for, something already merged, or anything you can do yourself. The project's Owner's checklist
(AGENTS.md) still gets its line too.

## Where it goes

- Database: **Action items** (Notion, under My schedule)
- Data source: `collection://4332a9ef-9db2-819c-be3b-000b3c911992`

Fields for something to play, try or decide:

- **Name** (title): the game, then what to do, e.g. "Snow Day: play the ice preview (PR 14), then
  say merge or what to fix"
- **Kind** (select): `Review` for something to play or try, `Decide` for a decision
- **Due** (date): today, by Brandon's own date. A cloud machine's clock runs on UTC, where his evening
  is already tomorrow; the commits he makes himself carry his time zone
- **Source** (text): the PR's link
- **Proof** (text): the preview link and what to try or decide, in a sentence or two

Fields for a job outside the code:

- **Name** (title): the job as a short instruction, e.g. "Add the LOGS KV binding to the Warchest
  Pages project"
- **Kind** (select): `Do`, or `Approve` if he only has to say yes
- **Due** (date): the real deadline if there is one; otherwise two days from today
- **Source** (text): the PR or page it came from. Leave **Proof** empty

For both:

- **Project** (select): the option that matches this game or site; read the current options from
  the data source. If none matches, leave it empty and keep the project's name at the front of the
  Name. Don't create options
- Leave **Snoozed** alone: it's Brandon's

## Steps

1. **Look for its row first.** Query the data source for rows where Done is not checked, and compare
   the PR link, the project and the meaning, not just the wording. One thing waiting is one row.
2. **Row there already?** Don't add another. If something changed (a newer build, a new link, a new
   PR that replaces the old one), update that row's Name, Source, Proof and Due.
3. **No row?** Add one with the fields above. For a job outside the code, write a line or two in the
   page body on why it's needed, with a link straight to where he does it.
4. **Check it landed**: fetch the page and make sure the Name, Due and links are right.
5. **End your reply with the marker line**, exactly, one line per thing waiting:

   `Added to your schedule: <item>, due <date>`

   or, if its row was already there: `Already on your schedule: <item>`

When Brandon answers in your session (he says merge, picks an option, says it's done), tick that
row's **Done** and put a word on how it ended in **Proof**, so he isn't nagged about it.

## If you can't reach Notion

Some sessions don't have the Notion tools (a cloud session without the connector, or another
agent). Don't loop. End your reply with:

`Not added to your schedule: <item> (<why>)`

so Brandon sees it in the reply and can add it himself.

## What checks this, and where it can't

A Stop hook (`.claude/settings.json`) reads your final reply when you finish. It can't see your
tool calls, only the text, so the marker line is its only proof. Without it, the hook sends you back.

**The hook only runs in a session that was started inside this repo.** A cloud thread (Claude Duet)
or a session with several repos starts in the folder above, and Claude Code never loads a
repo's hooks from there. Nothing will send you back, so do these steps yourself **before** you send
your report. The pre-push hook (`.husky/pre-push`) prints a reminder there, because it runs
wherever `git push` does.
