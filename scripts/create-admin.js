/**
 * Create the first (or another) admin user.
 * Usage: node scripts/create-admin.js <email> <password>
 */
require("dotenv").config();

const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { Admin } = require("../src/models/Admin");

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    console.error("Usage: node scripts/create-admin.js <email> <password>");
    process.exit(1);
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set");
    process.exit(1);
  }
  await mongoose.connect(uri);
  const normalized = String(email).trim().toLowerCase();
  const existing = await Admin.findOne({ email: normalized });
  if (existing) {
    console.error("An admin with this email already exists.");
    process.exit(1);
  }
  const passwordHash = await bcrypt.hash(String(password), 12);
  await Admin.create({ email: normalized, passwordHash });
  console.log("Admin created:", normalized);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
