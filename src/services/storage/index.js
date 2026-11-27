const env = require('../../config/env');
const LocalStorageDriver = require('./local.storage');
const S3StorageDriver = require('./s3.storage');

let driverInstance = null;

function getStorageDriver() {
  if (driverInstance) return driverInstance;

  if (env.storageDriver === 's3') {
    driverInstance = new S3StorageDriver(env.s3);
  } else {
    driverInstance = new LocalStorageDriver(env.localStorageDir);
  }
  return driverInstance;
}

module.exports = {
  getStorageDriver,
  LocalStorageDriver,
  S3StorageDriver,
};
