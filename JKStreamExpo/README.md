# JK Stream • Expo SDK 58

## Open on iPhone or Android with Expo Go

Install Node.js 24 LTS on the computer and the latest compatible Expo Go on your phone. Use the same Wi-Fi and the same Expo login. On macOS open Terminal inside this folder and run:

    bash Start-on-Mac.command

Or run these commands on any platform:

    npm ci
    npx expo login
    npx expo start --go --lan

Use the iPhone Camera or Expo Go on Android to scan the terminal QR. Keep the computer running. If LAN access fails, try npx expo start --go --tunnel and accept the CLI dependency prompt if needed.

## Standalone installations

Android preview APKs contain the JavaScript bundle. They do not require Expo Go. The 1.3.0 preview includes ARM and x86-64 builds. Test builds use a development key. Back up your own release signing key for distribution. The application ID is in.jkstream.expoapp so the old web wrapper can coexist.

For your own builds from this directory with an Expo account:

    npm ci
    npx eas-cli@latest login
    npx eas-cli@latest init
    npx eas-cli@latest build -p android --profile preview

For an iPhone internal build, use an Apple Developer team, register the iPhone using the link from the first command, then build and install from the resulting link. Follow the prompts for signing and Developer Mode. EAS build quotas and Apple fees may apply.

    npx eas-cli@latest device:create
    npx eas-cli@latest build -p ios --profile preview

## Changes in 1.3.0

Tap Chat, the fourth tab, for StreamChat. Use the JKSSB and JKPSC shortcuts or type a question. More → Mock tests opens the practice sets. News is available in the header, Updates and More. Articles show available publisher photos. Saved articles retain their thumbnail links.

Go to More → Resume analysis. Select a local PDF with selectable text, DOCX or TXT and tap Analyse. The native Expo uploader sends the document to JK Stream for processing. Internet access is required. If the service returns an error, you can retry without choosing the file again.

## What stays in the app

Use the person icon at the top of the Jobs screen or open More → Account. Sign in with your existing JK Stream username or email and password, or create an account. Return to the same screen to sign out. The app checks the session after both actions. Website sessions and the previous browser login do not automatically sign in this app.

Choose Jobs → Local to search by district or see all local listings. Choose Post a job to publish using the same account. The app also includes saved jobs, practice tests, news, StreamChat, résumé analysis and notice text extraction. Chosen files are sent to JK Stream only when you request analysis. Uploads are limited to 4 MB.

External HTTPS recruitment pages open inside the app with a visible hostname, Back and Close. Direct PDF notices up to 16 MB use the bundled PDF.js reader. Some publishers block embedded pages or require a separate download. Share and the file chooser use the phone’s system controls. No push alerts are configured.

## Development

Run npm ci with installation scripts enabled. The postinstall script bundles local PDF.js modules into reader.generated.js. Run npm test for feed, navigation and session checks. For an existing native Android or iOS project, regenerate native files after installing dependencies.

App.js contains navigation, feeds and quizzes. screens.js contains the account and tool screens. mobileApi.js uses the JSON endpoints on https://jkstream.vercel.app with HTTP-only session cookies and form tokens. The server source is on the main branch of https://github.com/Ak-407/jkstream_.

Bookmarks and the last feed cache stay on the device. The feeds refresh every five minutes while active. The practice questions in exams.json are a snapshot. Review time-sensitive items before release. This is a test build. Use your own private release key for store distribution.

## Employer checkout

Version 1.4.0 uses the native Razorpay SDK on Android and iOS. Build the APK or a development client for checkout. Expo Go does not include this native module. The server owns pricing and only confirms publication after a captured payment. Return to Post a local job to resume a draft or check a delayed payment. Keep all merchant secrets on the server.
