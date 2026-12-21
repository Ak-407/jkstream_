// Compatibility for react-native-razorpay 3.0.0 with Expo 58 / React Native 0.88.
const fs = require('node:fs');
const path = require('node:path');
const base = path.join(
  path.dirname(require.resolve('react-native-razorpay/package.json')),
  'android',
);
function patch(file, before, after) {
  const name = path.join(base, file);
  const source = fs.readFileSync(name, 'utf8');
  if (source.includes(after)) return;
  if (!source.includes(before))
    throw Error('Review Razorpay compatibility for ' + file);
  fs.writeFileSync(name, source.replace(before, after));
}
patch(
  'build.gradle',
  'android {',
  "android {\n    namespace 'com.razorpay.rn'",
);
for (const arch of ['oldarch', 'newarch']) {
  patch(
    'src/' + arch + '/java/com/razorpay/rn/RazorpayModule.java',
    'Checkout.handleActivityResult(getCurrentActivity()',
    'Checkout.handleActivityResult(reactContext.getCurrentActivity()',
  );
}
