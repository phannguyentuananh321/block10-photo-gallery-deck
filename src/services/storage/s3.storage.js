const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} = require('@aws-sdk/client-s3');

/**
 * SeaweedFS S3 Storage Driver (Primary Object Storage via S3 Gateway)
 */
class S3StorageDriver {
  constructor(config) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      credentials: {
        accessKeyId: config.accessKey,
        secretAccessKey: config.secretKey,
      },
      forcePathStyle: config.forcePathStyle,
    });
    this._bucketReady = false;
  }

  async ensureBucket() {
    if (this._bucketReady) return;
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      this._bucketReady = true;
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this._bucketReady = true;
      } catch (createErr) {
        // Bucket might already exist due to race condition
        if (createErr.name === 'BucketAlreadyOwnedByYou' || createErr.name === 'BucketAlreadyExists') {
          this._bucketReady = true;
        } else {
          throw createErr;
        }
      }
    }
  }

  async putObject(storageKey, buffer, contentType = 'image/webp') {
    await this.ensureBucket();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: buffer,
        ContentType: contentType,
      })
    );
    return storageKey;
  }

  async getObjectStream(storageKey) {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
    return res.Body;
  }

  async deleteObject(storageKey) {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        })
      );
    } catch (err) {
      if (err.name !== 'NoSuchKey' && err.$metadata?.httpStatusCode !== 404) {
        throw err;
      }
    }
  }

  async exists(storageKey) {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        })
      );
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = S3StorageDriver;
