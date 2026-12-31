# How it is checked

- **Every release.** The build runs the type check, the lint rules and all unit and database tests. If one fails, that build is not released. Files that passed all of this on their pull request are not checked a second time.
- **In the browser.** Tests open every screen of a running clinic in Chromium at laptop width and in WebKit, the engine of the iPhone, at phone width. An accessibility scan goes over each one.
- **Who may see what.** A test opens every page that needs a permission as every role.
- **Security.** A review on 25 December 2026, of the app as it was then, found nothing critical or high. What it left open is in [SECURITY.md](../SECURITY.md).
- **Not checked.** A real printer, a real iPhone with its keyboard open, many staff at once.

Automatic checks do not run on pull requests in this repository for now. Whoever sends one says which checks they ran: see [contributing](../CONTRIBUTING.md). The commands are in [developing](developing.md#test-it).
