# JK Stream 1.5.0 for Expo Go

## Run on Android or iPhone

1. Unzip the project on your computer. Install Node.js 24 LTS and an Expo Go version compatible with SDK 58.
2. Connect your phone and computer to the same Wi-Fi network.
3. Open Terminal in the JKStreamExpo folder containing package.json. Run the two commands below.
4. Keep the terminal open. Scan the QR code using Expo Go on Android or Camera on iPhone. Sign in to Expo on both devices with the same account if prompted.

```sh
npm ci
npm start
```

If your network blocks local connections, stop the server with Ctrl+C and run `npx expo start --go --tunnel` instead. The CLI may prompt you to install its tunnel helper.

## Preview tab

Select **Preview** in the bottom bar. Use **My picks** to choose features and share the list. Only your choices are saved on this device. Sample jobs, profiles, CVs and application changes stay within this preview until it reloads. No real applications, charges or notifications are sent. Use a sample PDF for testing.

Try **Explore → Apply in 1 tap → View as employer → Shortlist** and check **Tracker**. **Admin** lets you try optional sponsored placements. The demo runs locally after the app loads. Official study resources need internet.

## What to try

- **Jobs** lets you search by district and save listings.
- **Updates** opens News first. JKSSB and JKPSC remain available alongside it.
- **Chat** has the JKSSB and JKPSC shortcuts.
- **More** includes mock tests, résumé analysis, news and Post a local job.
- **Post a local job** asks you to sign in first. Fill in one job and review the ₹99 one-time publication fee. Drafts, sign-in, browsing and applications are free.

Outside the Preview tab, this copy connects to the real JK Stream service at https://jkstream.vercel.app. Accounts and drafts are saved on that service. Use sample data for testing. Files you select for analysis are sent to the service.

Expo Go cannot start a Razorpay payment. To test native payments, use a dedicated app build with a properly configured server. A saved draft never publishes without server payment confirmation. Keep merchant keys on the server.

## Development

The install step builds the local PDF reader and prepares the Razorpay module for native builds. Leave npm installation scripts enabled. Run `npm test` for the project checks. The Android and iOS build configuration is included in app.json and eas.json.
