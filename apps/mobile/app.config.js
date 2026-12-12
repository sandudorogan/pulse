// Adds google-services.json only when it is available, so the app still builds
// without it (the iPhone Mac). The file stays out of git.
// - Local builds: apps/mobile/google-services.json
// - EAS builds: the file environment variable GOOGLE_SERVICES_JSON (EAS builds
//   from the commit, so the gitignored file is not uploaded)
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const local = path.join(__dirname, 'google-services.json');
  const file = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? './google-services.json' : null);
  return {
    ...config,
    android: {
      ...config.android,
      ...(file ? { googleServicesFile: file } : {}),
    },
  };
};
