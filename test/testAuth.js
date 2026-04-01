const request = require("supertest");
const bcrypt = require("bcryptjs");
const { Admin } = require("../src/models/Admin");

const TEST_JWT_SECRET = "test-jwt-secret-at-least-16-chars";

/**
 * Ensures JWT secret is set, creates one admin, returns a supertest agent with session cookie.
 */
async function seedAdminAndAgent(app) {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  await Admin.create({
    email: "admin@test.com",
    passwordHash: await bcrypt.hash("secretpass", 12),
  });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ email: "admin@test.com", password: "secretpass" })
    .expect(200);
  return agent;
}

module.exports = { seedAdminAndAgent, TEST_JWT_SECRET };
