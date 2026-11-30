# Privacy Policy

Last updated: 2026-11-29

This covers the hosted HiBeam site at [hibeam.somab.dev](https://hibeam.somab.dev) and the HiBeam Kiro power (`power-hibeam/`), which talks to that site. HiBeam is a small open-source project run by its three authors, not a company. If you run your own copy of HiBeam, your server keeps your data and this policy doesn't apply to it.

## What we store

When you make an account:

- **Account details:** username, email address, display name, and an optional avatar image.
- **Password:** only as a bcrypt hash. We can't read it.
- **Preferences:** settings like light or dark theme.

When you use HiBeam:

- **Sources:** the name and type of each source and its connection details (a URL, query, or connection string). Connection details are encrypted at rest with AES-256-GCM. If you upload a spreadsheet (.xlsx or .csv), the file is stored with the source.
- **Dashboards:** each board's layout, widget settings, and whether it's public.
- **Sessions:** a hashed session token, so you stay signed in.
- **Security records:** sign-in attempts (the username or email tried, success or failure, and time) for lockout after repeated failures. Kept for about a day.

HiBeam reads rows from your sources when a board is opened and doesn't keep a copy of them. The exception is a spreadsheet you uploaded.

There are no ads, no analytics, and no tracking scripts. The only cookie is the session cookie that keeps you signed in.

## Demo accounts

"Try the demo" on the site, and the Kiro power when no account is configured, create a throwaway demo account with copies of the showcase boards. A demo account and everything in it are deleted automatically after 24 hours.

## The Kiro power

The power runs on your computer. It sends requests only to the HiBeam server you point it at (by default `https://hibeam.somab.dev`). It uses the username and password you give it, or a demo account if you give none. Those credentials stay on your machine, in your environment or `~/.config/hibeam/mcp.env`. They're sent to the server only to sign in. The power doesn't send anything to us or to anyone else.

The `screenshot_dashboard` tool opens your board in a headless browser on your own machine. The images go back to your agent, not to us.

## Who else sees it

- **Public boards:** anyone with the link can see a board you make public. That includes the data its widgets show. Boards are private until you share them.
- **Board logos:** if a board owner sets a logo for the branded public view, a visitor's browser loads it from the host the owner chose, and that host sees the visitor's IP address. We don't fetch or store the image.
- **Email:** account emails (password reset, email change) are sent through [Resend](https://resend.com). Resend receives your email address and the message.
- **Hosting:** the site runs on a server we manage. The web server may keep standard request logs (IP address, time, and the page requested) for troubleshooting.

We don't sell or share your data with anyone else.

## Your choices

- Edit your details, or remove your avatar, on the Account page.
- **Delete account** on the Account page removes your account, sources, dashboards, and sessions right away.
- Questions or requests: open an issue at [github.com/Samsong1018/HiBeam/issues](https://github.com/Samsong1018/HiBeam/issues). Don't put passwords or private data in an issue.

## Changes

If this policy changes, the new version will be in this file. The repository history shows what changed and when.
