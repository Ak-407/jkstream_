# JK Stream

On Vercel, visitors without a session get the homepage from the CDN with recruitment notices already in the HTML. Visible feeds refresh in the background. Flask renders the personalized homepage for visitors with a session.

## Accounts and community jobs

The public job board is at `/job-posting`. The navbar’s **Post a Job** link opens `/jobform` and brings signed-out visitors back to the form after login or registration. The server records the signed-in author with each new listing.

For local development, install `requirements.txt` and run `flask --app app run`. The local app uses the existing SQLite database. On Vercel, set a stable `SECRET_KEY` and a pooled PostgreSQL `DATABASE_URL` for each environment. Use separate databases for production and preview. Initialize or upgrade the schema with a schema-owning direct connection and `flask --app app init-community`. The running app can use a database role with read/write access to the initialized tables and sequences.

### Social sign-in

Configure web app credentials on the provider and in the matching Vercel environment, then redeploy. Each provider button appears when its credentials are present.

| Provider | Vercel variables | Authorized redirect URI for production |
| --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `https://jkjobs.vercel.app/authorize` |
| Facebook | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | `https://jkjobs.vercel.app/oauth/facebook/callback` |

Google uses a **Web application** OAuth client. In Meta’s app dashboard, configure **Facebook Login**, add the valid OAuth redirect URI, and enable the app for the intended audience. Keep secrets in server-side environment variables. For a custom domain, register its exact callback URLs with each provider. The app also accepts `GOOGLE_REDIRECT_URI` and `FACEBOOK_REDIRECT_URI` overrides.

### Footer counts

The footer shows visitors, total accounts, Google signups and Facebook signups. A social signup is counted when its account is first created. Existing Google-only accounts with saved provider IDs are recognized during a database upgrade. Visits begin when tracking is enabled. The counter deduplicates visits using a first-party cookie that lasts one year. Clearing it or switching browsers starts a new visitor identity. The database stores a hash of a random browser ID and does not need an IP address for this counter.

Run the account, OAuth, visitor and job-posting regression tests with `python -m unittest discover -s tests`.
