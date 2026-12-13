# Google sign-in setup

Google sign-in is disabled until credentials are configured. Do not post the client secret in chat or commit it to Git.

1. In [Google Cloud Console](https://console.cloud.google.com/), select or create a project. Configure the Google Auth Platform consent screen and audience; if the app is in testing, add the intended test users.
2. Under Clients, create an OAuth client of type **Web application**. Add an authorized redirect URI matching the deployment's exact origin plus `/api/auth/callback/google`. For local development use `http://localhost:3000/api/auth/callback/google`; for a deployed app use `https://YOUR-DOMAIN/api/auth/callback/google`.
3. Put the issued values in the server's `.env.local` (or the deployment's secret environment settings):

   ```dotenv
   NEXTAUTH_URL=http://localhost:3000
   NEXTAUTH_SECRET=use-a-long-random-secret
   GOOGLE_CLIENT_ID=your-client-id
   GOOGLE_CLIENT_SECRET=your-client-secret
   ```

   Set `NEXTAUTH_URL` to the actual public HTTPS origin in production. Keep the existing `NEXTAUTH_SECRET` stable for existing sessions. Generate a new secret only for a new installation, for example with `openssl rand -base64 32`.
   For a client registered only for production, set `GOOGLE_OAUTH_ORIGIN` to the registered HTTPS origin in environments sharing that client. The application omits Google sign-in when `NEXTAUTH_URL` has a different origin. Wallet sign-in stays available. Leave this optional setting empty for clients registered for multiple environments.
4. Restart the server and confirm Google appears in the sign-in dialog. Complete a real sign-in and verify access to the account and an owned portfolio. Google may require app verification depending on the audience and configuration.

Google's [web-server OAuth instructions](https://developers.google.com/identity/protocols/oauth2/web-server) describe the console flow and redirect URI requirements.

## Deployment check

On the target origin, check `/api/auth/providers` for a successful JSON response with the Google provider and the exact registered callback. A 404 means this origin does not serve the expected NextAuth route. Updating credentials alone cannot resolve that condition. Test sign-in after deploying the authentication routes and configuring durable storage for the account database. Checking provider configuration alone cannot confirm a real login.
