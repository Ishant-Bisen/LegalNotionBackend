const { after, before, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { Admin } = require("../src/models/Admin");

describe(
  "Auth API",
  { timeout: 600_000 },
  () => {
    let mongod;
    let app;

    before(async () => {
      process.env.JWT_SECRET = "test-jwt-secret-at-least-16-chars";
      if (process.env.TEST_MONGODB_URI) {
        process.env.MONGODB_URI = process.env.TEST_MONGODB_URI;
      } else {
        mongod = await MongoMemoryServer.create();
        process.env.MONGODB_URI = mongod.getUri();
      }
      delete require.cache[require.resolve("../src/app")];
      delete require.cache[require.resolve("../src/config/db")];
      delete require.cache[require.resolve("../src/config/authCookies")];
      const { connectDB } = require("../src/config/db");
      ({ app } = require("../src/app"));
      await connectDB();
      await mongoose.connection.db.dropDatabase().catch(() => {});
      await Admin.create({
        email: "admin@test.com",
        passwordHash: await bcrypt.hash("secretpass", 12),
      });
    });

    after(async () => {
      await mongoose.disconnect();
      if (mongod) await mongod.stop();
    });

    it("login sets cookie; me returns admin; logout clears session", async () => {
      const agent = request.agent(app);

      await agent
        .post("/api/auth/login")
        .send({ email: "admin@test.com", password: "wrong" })
        .expect(401);

      const login = await agent
        .post("/api/auth/login")
        .send({ email: "admin@test.com", password: "secretpass" })
        .expect(200);

      assert.equal(login.body.admin.email, "admin@test.com");
      assert.ok(login.headers["set-cookie"]?.some((c) => c.includes("ln_admin_token")));

      const me = await agent.get("/api/auth/me").expect(200);
      assert.equal(me.body.admin.email, "admin@test.com");

      await agent.post("/api/auth/logout").expect(200);

      await agent.get("/api/auth/me").expect(401);
    });
  }
);
