const fs = require("fs/promises");
const path = require("path");
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");

const backend = (process.env.STORAGE_BACKEND || "local").toLowerCase();
const isR2 = backend === "r2";

let s3 = null;
function getS3() {
  if (!isR2) return null;
  if (!s3) {
    const endpoint = process.env.R2_ENDPOINT;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    const bucket = process.env.R2_BUCKET;
    if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
      throw new Error("R2 storage is enabled but R2_ENDPOINT/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET are missing.");
    }
    s3 = new S3Client({
      region: "auto",
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  return s3;
}

function getBucket() {
  return process.env.R2_BUCKET;
}

async function putObject(key, body, contentType = "application/octet-stream") {
  if (isR2) {
    await getS3().send(
      new PutObjectCommand({
        Bucket: getBucket(),
        Key: key,
        Body: body,
        ContentType: contentType,
      })
    );
    return;
  }
  const abs = path.resolve(key);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, body);
}

async function deleteObject(key) {
  if (isR2) {
    await getS3().send(new DeleteObjectCommand({ Bucket: getBucket(), Key: key }));
    return;
  }
  await fs.unlink(path.resolve(key)).catch(() => {});
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function getObjectBuffer(key) {
  if (isR2) {
    const out = await getS3().send(new GetObjectCommand({ Bucket: getBucket(), Key: key }));
    if (!out || !out.Body) return null;
    return streamToBuffer(out.Body);
  }
  return fs.readFile(path.resolve(key)).catch(() => null);
}

function getPublicUrl(key) {
  if (!isR2) return null;
  const base = process.env.R2_PUBLIC_BASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/${encodeURIComponent(key)}`;
}

module.exports = { isR2, putObject, deleteObject, getObjectBuffer, getPublicUrl };
