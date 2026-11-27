const env = require('./config/env');
const { createApp } = require('./app');

const app = createApp();

app.listen(env.port, () => {
  console.log(`[Photo Gallery] Server running at ${env.appBaseUrl} (storage=${env.storageDriver})`);
});
