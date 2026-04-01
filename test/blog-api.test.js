const { after, before, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { seedAdminAndAgent, TEST_JWT_SECRET } = require("./testAuth");

describe(
  "Blog API",
  { timeout: 600_000 },
  () => {
    let mongod;
    let app;
    let agent;

    before(async () => {
      process.env.JWT_SECRET = TEST_JWT_SECRET;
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
      agent = await seedAdminAndAgent(app);
    });

    after(async () => {
      await mongoose.disconnect();
      if (mongod) await mongod.stop();
    });

    it("GET /api/blogs returns array", async () => {
      const res = await request(app).get("/api/blogs").expect(200);
      assert.ok(Array.isArray(res.body));
    });

    it("creates, lists with filter, gets by id, patches, deletes", async () => {
      const create = await agent
        .post("/api/blogs")
        .send({
          title: "Test post",
          summary: "Short",
          content: "<p>Hello</p>",
          labels: ["Contract Law", "Updates"],
          coverImage: "data:image/png;base64,abc",
          timeToRead: 5,
          status: "published",
        })
        .expect(201);

      const id = create.body._id;
      assert.ok(id);

      const listed = await agent
        .get("/api/blogs")
        .query({ status: "published" })
        .expect(200);
      assert.ok(listed.body.some((b) => String(b._id) === String(id)));

      const one = await request(app).get(`/api/blogs/${id}`).expect(200);
      assert.equal(one.body.title, "Test post");
      assert.equal(one.body.labels.length, 2);

      const patched = await agent
        .patch(`/api/blogs/${id}`)
        .send({ title: "Updated title", status: "draft" })
        .expect(200);
      assert.equal(patched.body.title, "Updated title");
      assert.equal(patched.body.status, "draft");

      await agent.delete(`/api/blogs/${id}`).expect(204);
      await request(app).get(`/api/blogs/${id}`).expect(404);
    });
  }
);
