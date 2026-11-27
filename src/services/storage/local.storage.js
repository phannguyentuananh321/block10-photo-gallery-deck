const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');

/**
 * Local Filesystem Storage Driver (Fallback / Persistent local disk)
 * Đảm bảo file được giữ nguyên sau khi restart web server.
 */
class LocalStorageDriver {
  constructor(baseDir) {
    this.baseDir = path.resolve(baseDir);
    if (!fsSync.existsSync(this.baseDir)) {
      fsSync.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  _resolveSafePath(storageKey) {
    const normalized = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = path.resolve(this.baseDir, normalized);
    if (!fullPath.startsWith(this.baseDir)) {
      throw new Error('Invalid storage key');
    }
    return fullPath;
  }

  async putObject(storageKey, buffer, _contentType) {
    const targetPath = this._resolveSafePath(storageKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);
    return storageKey;
  }

  async getObjectStream(storageKey) {
    const targetPath = this._resolveSafePath(storageKey);
    await fs.access(targetPath);
    return fsSync.createReadStream(targetPath);
  }

  async deleteObject(storageKey) {
    const targetPath = this._resolveSafePath(storageKey);
    try {
      await fs.unlink(targetPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  async exists(storageKey) {
    const targetPath = this._resolveSafePath(storageKey);
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = LocalStorageDriver;
