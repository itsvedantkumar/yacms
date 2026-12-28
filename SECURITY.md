# Security

Please do not open a public issue for a security problem. Use **Report a vulnerability** under this repository's **Security** tab.

Say which version (commit) you looked at, what someone could do, and how to repeat it. Never send real patient data.

Supported: the newest release.

## Known limits

These are known, and need no report:

- **A receipt link cannot be taken back.** Whoever has it can open that one receipt until it stops working after 30 days.
- **A search can reach the hosting's log.** A search sent with Enter from the top bar puts the typed name or number in the web address, which the hosting keeps in its request log for a short time. Give access to the hosting only to people who may see patient details.
- **Steady traffic can use up a free database.** The sign-in page and the receipt links are public. For real use, take a database plan without a monthly cut-off and add a rate limit, as [going live](docs/going-live.md) describes.
- **Guessing can make someone wait.** After five wrong passwords for a username, whoever signs in with it from a new place and in a new browser has to wait up to 15 minutes. Places and browsers that person has used lately are counted apart. The setup code of a new site has the same limit, for everyone at once.
