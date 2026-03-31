const { after, before, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

/**
 * Uses in-memory MongoDB (first run may download a server binary; keep network on).
 * Or set TEST_MONGODB_URI to a real instance (e.g. Atlas) — tests drop only that database name’s data via dropDatabase.
 */
describe(
  "Review API",
  { timeout: 600_000 },
  () => {
    let mongod;
    let app;

    before(async () => {
      if (process.env.TEST_MONGODB_URI) {
        process.env.MONGODB_URI = process.env.TEST_MONGODB_URI;
      } else {
        mongod = await MongoMemoryServer.create();
        process.env.MONGODB_URI = mongod.getUri();
      }
      delete require.cache[require.resolve("../src/app")];
      delete require.cache[require.resolve("../src/config/db")];
      const { connectDB } = require("../src/config/db");
      ({ app } = require("../src/app"));
      await connectDB();
      await mongoose.connection.db.dropDatabase().catch(() => {});
    });

    after(async () => {
      await mongoose.disconnect();
      if (mongod) await mongod.stop();
    });

    it("GET /api/reviews returns array", async () => {
      const res = await request(app).get("/api/reviews").expect(200);
      assert.ok(Array.isArray(res.body));
    });

    it("creates, reads, updates, deletes a review", async () => {
      const create = await request(app)
        .post("/api/reviews")
        .send({
          name: "Jane Doe",
          role: "Founder",
          serviceUsed: "Contract review",
          ratings: 5,
          state: "needs_action",
          content: "Great service.",
        })
        .expect(201);

      const id = create.body._id;
      assert.ok(id);

      const one = await request(app).get(`/api/reviews/${id}`).expect(200);
      assert.equal(one.body.name, "Jane Doe");
      assert.equal(one.body.state, "needs_action");

      const updated = await request(app)
        .patch(`/api/reviews/${id}`)
        .send({ state: "approved" })
        .expect(200);
      assert.equal(updated.body.state, "approved");

      const list = await request(app)
        .get("/api/reviews")
        .query({ state: "approved" })
        .expect(200);
      assert.ok(list.body.some((r) => String(r._id) === String(id)));

      await request(app).delete(`/api/reviews/${id}`).expect(204);
      await request(app).get(`/api/reviews/${id}`).expect(404);
    });

    it("reply: add, patch, delete", async () => {
      const { body: created } = await request(app)
        .post("/api/reviews")
        .send({
          name: "Alex",
          role: "PM",
          serviceUsed: "Consultation",
          ratings: 4,
        })
        .expect(201);

      const id = created._id;

      await request(app)
        .post(`/api/reviews/${id}/reply`)
        .send({ body: "Thanks for your feedback." })
        .expect(201);

      const withReply = await request(app).get(`/api/reviews/${id}`).expect(200);
      assert.equal(withReply.body.reply.body, "Thanks for your feedback.");

      const patched = await request(app)
        .patch(`/api/reviews/${id}/reply`)
        .send({ body: "Thank you — we appreciate it." })
        .expect(200);
      assert.equal(patched.body.reply.body, "Thank you — we appreciate it.");

      const cleared = await request(app).delete(`/api/reviews/${id}/reply`).expect(200);
      assert.equal(cleared.body.reply, undefined);

      await request(app).delete(`/api/reviews/${id}`).expect(204);
    });
  }
);
