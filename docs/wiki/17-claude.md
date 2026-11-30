# Claude panel

The panel on the right answers questions about whatever is on screen: "what does this do?", "is this OK for my quad?", "why is my quad bouncing back after flips?". It can also search the web, for example "find me a 1300 mAh 6S pack".

## Turning it on
The panel is **off** when you install the app, and the app works fully without it. To use it, click **Turn on Claude panel** on the **Home** tab. **Turn off Claude panel** there hides it again; your saved key and spending limit are kept, and nothing is sent to Claude while it's off.

## Setting it up
1. Get an API key from the Anthropic Console (console.anthropic.com). API use is billed by Anthropic, separately from any Claude subscription.
2. In the panel click **Settings**, paste the key and save. It's stored **encrypted** with Windows' own protection in `Documents\OmniQuad Hub\claude`. It's never shown again and never put in bug reports.
3. Set a **monthly limit** (default **$5**). The panel shows this month's spend and stops when it reaches the limit.

## Using it
- Type a question and press **Ask** (or Ctrl+Enter). **New chat** starts fresh.
- The text on your current screen is sent with each question, so Claude sees the same numbers you do.
- **CLI suggestions** come with **Put in CLI box**. The lines go to the CLI tab's pending block, where the safety rules check them and you send them one at a time.
- **Part suggestions** come as cards with **Add to my parts list**.

## What Claude can't do
Claude **only suggests**. It can't change settings, save, flash, spin motors or write to your ESCs or radio. Every change still goes through you and the app's [safety rules](03-safety.md).

[Back to the guide](README.md)
