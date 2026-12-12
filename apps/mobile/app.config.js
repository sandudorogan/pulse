// Adds google-services.json only when the file is present, so the app still
// builds on machines without it (the iPhone Mac). The file stays out of git.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const gs = path.join(__dirname, 'google-services.json');
  return {
    ...config,
    android: {
      ...config.android,
      ...(fs.existsSync(gs) ? { googleServicesFile: './google-services.json' } : {}),
    },
  };
};
