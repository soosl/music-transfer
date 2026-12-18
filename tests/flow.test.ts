import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { source } from "../backend/integrations/yandex/export.js";
import { read, save } from "../backend/storage/files.js";
import type { Collection } from "../shared/music.js";
test("Экспорт, обрыв после успешной вставки, resume и защита оценок", async (t) => {
  const old = process.cwd();
  process.chdir(mkdtempSync(tmpdir() + "/music-test-"));
  t.after(() => process.chdir(old));
  mkdirSync("data/cache", { recursive: true });
  process.env.GOOGLE_CLIENT_ID =
    process.env.GOOGLE_CLIENT_SECRET =
    process.env.YANDEX_TOKEN =
      "mock";
  save("google.json", { refresh: "mock" });
  const playlists: any[] = [],
    items: string[] = [],
    writes: string[] = [];
  let fail = true,
    firstRead = true,
    firstRating = true;
  let conflict = true;
  const ratings: Record<string, string> = {
    a: "like",
    b: "dislike",
    c: "none",
  };
  const tracks = [{ id: 1, albumId: 4, timestamp: "2025" }, { id: 2 }];
  t.mock.method(globalThis, "fetch", async (input: any, init: any) => {
    const u = new URL(input.url ?? input),
      path = u.pathname;
    if (u.host === "api.music.yandex.net") {
      const routes: Record<string, unknown> = {
        "/account/status": { account: { uid: 123 } },
        "/users/123/likes/tracks": { library: { tracks } },
        "/users/123/playlists/list": [{ kind: 4 }],
        "/users/123/playlists/4": {
          title: "Example",
          trackCount: 2,
          tracks: tracks.toReversed(),
        },
        "/users/123/likes/albums": [],
        "/users/123/likes/playlists": [{ playlist: { uid: 321, kind: 4 } }],
        "/users/321/playlists/4": { title: "Saved", trackCount: 2, tracks },
        "/users/123/likes/artists": [],
        "/tracks": tracks.map((x) => ({
          ...x,
          title: "Song " + x.id,
          artists: [{ name: "Artist" }],
        })),
      };
      return Response.json({ result: routes[path] });
    }
    if (path === "/token")
      return Response.json({ access_token: "test", expires_in: 3600 });
    if (path.endsWith("/channels"))
      return Response.json({
        items: [{ id: "mine", snippet: { title: "test" } }],
      });
    if (path.endsWith("/getRating"))
      return Response.json({
        items: Object.entries(ratings).map(([videoId, rating]) => ({
          videoId,
          rating,
        })),
      });
    if (path.endsWith("/playlistItems") && init.method === "GET" && firstRead) {
      firstRead = false;
      return Response.json(
        { error: { errors: [{ reason: "playlistNotFound" }] } },
        { status: 404 },
      );
    }
    if (init.method === "POST") {
      writes.push(path);
      if (path.endsWith("/rate")) {
        if (!firstRating) ratings[u.searchParams.get("id")!] = "like";
        firstRating = false;
        return new Response(null, { status: 204 });
      }
      const body = JSON.parse(init.body);
      if (path.endsWith("/playlists")) {
        playlists.push({ ...body, id: "new" });
        return Response.json({ id: "new" });
      }
      items.push(body.snippet.resourceId.videoId);
      if (fail) {
        fail = false;
        throw Error("lost");
      }
      if (conflict) {
        conflict = false;
        return Response.json(
          { error: { errors: [{ reason: "conflict" }] } },
          { status: 409 },
        );
      }
      return Response.json({});
    }
    return Response.json({
      items: path.endsWith("/playlists")
        ? playlists
        : items.map((videoId) => ({ snippet: { resourceId: { videoId } } })),
    });
  });
  await source(true);
  const { dir } = read("active.json", { dir: "" });
  const c = read<Collection | null>(dir + "collection.json", null)!;
  assert.deepEqual(
    c.lists[0].items.map((e) => e.id),
    ["2", "1"],
  );
  assert.equal(c.lists[1].key, "saved-321-4");
  assert.equal(c.likes[0].added, "2025");
  const { transfer } = await import("../backend/transfer/migrate.js");
  const p = {
    likes: ["a", "b", "c"],
    lists: [{ key: "backup", title: "backup", ids: ["a", "b", "c"] }],
  };
  const o = { likes: true, lists: false, limit: 3 };
  await assert.rejects(transfer(dir, p, o), /потерян/);
  await transfer(dir, p, o);
  await transfer(dir, p, o);
  assert.deepEqual(items, ["a", "b", "c"]);
  assert.deepEqual(ratings, { a: "like", b: "dislike", c: "like" });
  assert.equal(writes.length, 6);
  assert.equal(firstRead, false);
  assert.equal(conflict, false);
  const { migrate } = await import("../backend/transfer/migrate.js");
  await migrate(dir, p, o);
  assert.equal(writes.length, 6);
  assert.equal(playlists.length, 1);
});
