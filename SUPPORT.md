# Getting help

Before you open an issue, these usually answer the question:

1. **[Getting started](docs/getting-started.md)** for the shortest path to a working setup.
2. **[Troubleshooting](docs/troubleshooting.md)** lists every error message UAKS can show and what to do.
3. **[FAQ](docs/faq.md)** covers the common questions.
4. `node bin/uaks.js doctor` checks your Node version, master key, storage, Firebase and `cloudflared`.
5. The **Recent requests** table on the dashboard's Overview page shows why a request failed.

## Still stuck?

- **A bug:** open an issue with the **Bug report** form.
- **A question or an idea:** use GitHub Discussions if the repository has them turned on, otherwise open an issue with the **Feature request** form.
- **A security problem:** do not open an issue. Follow the [security policy](SECURITY.md).

When you ask for help, include the output of `node bin/uaks.js doctor`, your UAKS version, and the failing row from Recent requests. **Remove every key, token and service-account file first.** Nobody needs them to help you.
